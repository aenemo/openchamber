import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE_VARIANT, resolveDesktopVariant } from '../desktop-variant.mjs';
import { canaryBuildConfig } from './canary-build-config.mjs';
import { desktopVariantBuildConfig } from './desktop-variant-build-config.mjs';
import { localMacSigningArgs } from './local-mac-signing.mjs';
import { resolveTargetArchitecture } from './target-architecture.mjs';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const RELEASE_IDENTITY_BUILD_OPT_IN = 'OPENCHAMBER_ALLOW_RELEASE_IDENTITY_BUILD';
export const PRODUCTION_DATA_DIR = `~/.config/${RELEASE_VARIANT.dataDirName}`;
const MAIN_BRANCHES = new Set(['main', 'master']);
const GIT_TIMEOUT_MS = 10_000;

const runGit = (args, cwd) => {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: GIT_TIMEOUT_MS,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) return null;
  return result.stdout.trim();
};

const samePath = (left, right) => {
  const first = path.resolve(left);
  const second = path.resolve(right);
  return process.platform === 'win32'
    ? first.toLowerCase() === second.toLowerCase()
    : first === second;
};

export const inspectSourceTree = ({ cwd = packageDir, git = runGit } = {}) => {
  const branch = git(['symbolic-ref', '--quiet', '--short', 'HEAD'], cwd);
  const status = git(['status', '--porcelain'], cwd);
  const gitDir = git(['rev-parse', '--git-dir'], cwd);
  const commonDir = git(['rev-parse', '--git-common-dir'], cwd);

  const reasons = [];
  if (branch && !MAIN_BRANCHES.has(branch)) {
    reasons.push(`the current branch is "${branch}", not main or master`);
  }
  if (status) reasons.push('the working tree has uncommitted changes');
  if (gitDir && commonDir && !samePath(path.resolve(cwd, gitDir), path.resolve(cwd, commonDir))) {
    reasons.push('the checkout is a linked git worktree');
  }
  return { isDevTree: reasons.length > 0, reasons, branch: branch || null };
};

export const assertReleaseIdentityBuildAllowed = ({
  variant,
  env = process.env,
  cwd = packageDir,
  git = runGit,
  log = console,
}) => {
  if (variant.variant) return { allowed: true, optedIn: false, reasons: [] };
  const tree = inspectSourceTree({ cwd, git });
  if (!tree.isDevTree) return { allowed: true, optedIn: false, reasons: [] };

  log.warn([
    '[electron] WARNING: this build uses the release identity (OpenChamber) from a dev source tree:',
    ...tree.reasons.map((reason) => `[electron]   - ${reason}`),
    `[electron] WARNING: the packaged app reads and writes the production settings in ${PRODUCTION_DATA_DIR}.`,
  ].join('\n'));

  if (String(env.CI ?? '').trim() === 'true') {
    log.warn('[electron] continuing because CI is set; release-identity CI builds are unchanged.');
    return { allowed: true, optedIn: false, ci: true, reasons: tree.reasons };
  }

  if (String(env[RELEASE_IDENTITY_BUILD_OPT_IN] ?? '').trim() === '1') {
    log.warn(`[electron] continuing because ${RELEASE_IDENTITY_BUILD_OPT_IN}=1 is set.`);
    return { allowed: true, optedIn: true, reasons: tree.reasons };
  }

  throw new Error(
    `refusing to package the release identity from a dev source tree. Set OPENCHAMBER_DESKTOP_VARIANT=test (or another variant) so the app keeps its own app, profile and data directory, or set ${RELEASE_IDENTITY_BUILD_OPT_IN}=1 to build release identity on purpose.`,
  );
};

const build = () => {
  const env = { ...process.env };
  const builderArgs = process.argv.slice(2);

  const writeBuilderConfig = (fileName, config) => {
    const configPath = path.join(packageDir, '.cache', fileName);
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
    builderArgs.unshift('--config', configPath);
  };

  const variant = resolveDesktopVariant(env.OPENCHAMBER_DESKTOP_VARIANT);
  try {
    assertReleaseIdentityBuildAllowed({ variant, env });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  if (variant.variant && env.OPENCHAMBER_DESKTOP_CHANNEL === 'canary') {
    throw new Error('OPENCHAMBER_DESKTOP_VARIANT cannot be combined with a Canary channel build.');
  }

  if (env.OPENCHAMBER_DESKTOP_CHANNEL === 'canary') {
    const releaseConfig = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')).build;
    writeBuilderConfig('canary-builder-config.json', canaryBuildConfig(releaseConfig));
    console.log('[electron] building Canary: the release app with the Canary icons');
  }

  if (variant.variant) {
    const releaseConfig = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')).build;
    writeBuilderConfig(`variant-${variant.variant}-builder-config.json`, desktopVariantBuildConfig(releaseConfig, variant.variant));
    console.log(`[electron] building ${variant.appName}: separate app id, profile and data directory`);
  }
  const targetArchitecture = resolveTargetArchitecture({ environment: env, builderArgs });

  if (process.platform === 'darwin') {
    builderArgs.push(...localMacSigningArgs(env, builderArgs));
  }

  if (process.platform === 'win32' && !env.CSC_LINK && !env.WINDOWS_CSC_LINK) {
    env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
    console.log('[electron] Windows code signing disabled; building unsigned installer.');
  }

  const bunBinaryCandidates = [
    process.env.npm_execpath,
    process.env.BUN_INSTALL ? path.join(process.env.BUN_INSTALL, 'bin', process.platform === 'win32' ? 'bun.exe' : 'bun') : null,
    process.platform === 'win32' ? 'bun.exe' : 'bun',
  ].filter(Boolean);

  const bunBinary = bunBinaryCandidates.find((candidate) => {
    if (path.basename(candidate).toLowerCase().startsWith('bun')) {
      return candidate === 'bun' || candidate === 'bun.exe' || fs.existsSync(candidate);
    }
    return false;
  }) || (process.platform === 'win32' ? 'bun.exe' : 'bun');

  if (process.platform === 'linux' && !builderArgs.some((argument) => (
    argument === '--x64' || argument === '--arm64' || argument === '--arch' || argument.startsWith('--arch=')
  ))) {
    builderArgs.push(`--${targetArchitecture.electronBuilder}`);
  }

  const child = spawn(bunBinary, ['x', 'electron-builder', ...builderArgs], {
    env,
    stdio: 'inherit',
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });

  child.on('error', (error) => {
    console.error('[electron] failed to start electron-builder:', error);
    process.exit(1);
  });
};

const realPath = (value) => {
  try {
    return fs.realpathSync(value);
  } catch {
    return path.resolve(value);
  }
};

const invokedDirectly = () => {
  if (!process.argv[1]) return false;
  const invoked = realPath(process.argv[1]);
  const self = realPath(fileURLToPath(import.meta.url));
  return process.platform === 'win32'
    ? invoked.toLowerCase() === self.toLowerCase()
    : invoked === self;
};

if (invokedDirectly()) {
  build();
}
