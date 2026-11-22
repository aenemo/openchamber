import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { resolveDesktopVariant } from '../desktop-variant.mjs';
import {
  PRODUCTION_DATA_DIR,
  RELEASE_IDENTITY_BUILD_OPT_IN,
  assertReleaseIdentityBuildAllowed,
  inspectSourceTree,
} from './package.mjs';

const RELEASE = resolveDesktopVariant('');
const TEST_VARIANT = resolveDesktopVariant('test');

const gitStub = ({
  branch = 'main',
  status = '',
  gitDir = '.git',
  commonDir = '.git',
} = {}) => (args) => {
  if (args[0] === 'symbolic-ref') return branch;
  if (args[0] === 'status') return status;
  if (args[0] === 'rev-parse' && args[1] === '--git-dir') return gitDir;
  if (args[0] === 'rev-parse' && args[1] === '--git-common-dir') return commonDir;
  return null;
};

const captureLog = () => {
  const warnings = [];
  return { warnings, log: { warn: (message) => warnings.push(String(message)) } };
};

test('a clean checkout on main builds release identity with no new friction', () => {
  for (const branch of ['main', 'master']) {
    const { warnings, log } = captureLog();
    const result = assertReleaseIdentityBuildAllowed({
      variant: RELEASE,
      env: {},
      git: gitStub({ branch }),
      log,
    });
    assert.equal(result.allowed, true);
    assert.equal(result.optedIn, false);
    assert.deepEqual(warnings, []);
  }
});

test('a feature branch refuses release identity and names the production data dir', () => {
  const { warnings, log } = captureLog();
  assert.throws(
    () => assertReleaseIdentityBuildAllowed({ variant: RELEASE, env: {}, git: gitStub({ branch: 'client-folders' }), log }),
    /OPENCHAMBER_DESKTOP_VARIANT=test/,
  );
  assert.ok(warnings.some((warning) => warning.includes('branch is "client-folders"')));
  assert.ok(warnings.some((warning) => warning.includes(PRODUCTION_DATA_DIR)));
});

test('a dirty working tree refuses release identity', () => {
  const { warnings, log } = captureLog();
  assert.throws(
    () => assertReleaseIdentityBuildAllowed({ variant: RELEASE, env: {}, git: gitStub({ status: ' M packages/electron/entry.mjs' }), log }),
    /OPENCHAMBER_DESKTOP_VARIANT=test/,
  );
  assert.ok(warnings.some((warning) => warning.includes('uncommitted changes')));
  assert.ok(warnings.some((warning) => warning.includes(PRODUCTION_DATA_DIR)));
});

test('a linked worktree refuses release identity even on a clean main branch', () => {
  const { warnings, log } = captureLog();
  const git = gitStub({ gitDir: '.git/worktrees/client-folders', commonDir: '.git' });
  assert.equal(inspectSourceTree({ git }).isDevTree, true);
  assert.throws(
    () => assertReleaseIdentityBuildAllowed({ variant: RELEASE, env: {}, git, log }),
    /OPENCHAMBER_DESKTOP_VARIANT=test/,
  );
  assert.ok(warnings.some((warning) => warning.includes('linked git worktree')));
  assert.ok(warnings.some((warning) => warning.includes(PRODUCTION_DATA_DIR)));
});

test('the explicit opt-in warns loudly and then allows the build', () => {
  const { warnings, log } = captureLog();
  const result = assertReleaseIdentityBuildAllowed({
    variant: RELEASE,
    env: { [RELEASE_IDENTITY_BUILD_OPT_IN]: '1' },
    git: gitStub({ branch: 'client-folders', status: '?? new-file.mjs' }),
    log,
  });
  assert.equal(result.allowed, true);
  assert.equal(result.optedIn, true);
  assert.ok(warnings.some((warning) => warning.includes(PRODUCTION_DATA_DIR)));
  assert.ok(warnings.some((warning) => warning.includes(`${RELEASE_IDENTITY_BUILD_OPT_IN}=1`)));
});

test('CI keeps its existing release-identity behavior while still warning about the hazard', () => {
  const { warnings, log } = captureLog();
  const result = assertReleaseIdentityBuildAllowed({
    variant: RELEASE,
    env: { CI: 'true' },
    git: gitStub({ branch: 'feature', status: ' M packages/electron/entry.mjs' }),
    log,
  });
  assert.equal(result.allowed, true);
  assert.equal(result.ci, true);
  assert.ok(warnings.some((warning) => warning.includes(PRODUCTION_DATA_DIR)));
});

test('a CI value other than true does not skip the guard', () => {
  assert.throws(
    () => assertReleaseIdentityBuildAllowed({
      variant: RELEASE,
      env: { CI: 'false' },
      git: gitStub({ branch: 'client-folders' }),
      log: { warn: () => {} },
    }),
    /OPENCHAMBER_DESKTOP_VARIANT=test/,
  );
});

test('an opt-in value other than 1 does not count', () => {
  assert.throws(
    () => assertReleaseIdentityBuildAllowed({
      variant: RELEASE,
      env: { [RELEASE_IDENTITY_BUILD_OPT_IN]: 'true' },
      git: gitStub({ branch: 'client-folders' }),
      log: { warn: () => {} },
    }),
    /OPENCHAMBER_DESKTOP_VARIANT=test/,
  );
});

test('a variant build never inspects the source tree', () => {
  const result = assertReleaseIdentityBuildAllowed({
    variant: TEST_VARIANT,
    env: {},
    git: () => { throw new Error('git must not run for a variant build'); },
    log: { warn: () => { throw new Error('no warning expected for a variant build'); } },
  });
  assert.equal(result.allowed, true);
});

test('a source tree without git fails open instead of blocking the build', () => {
  const gitUnavailable = () => null;
  assert.equal(inspectSourceTree({ git: gitUnavailable }).isDevTree, false);

  const { warnings, log } = captureLog();
  const result = assertReleaseIdentityBuildAllowed({ variant: RELEASE, env: {}, git: gitUnavailable, log });
  assert.equal(result.allowed, true);
  assert.deepEqual(warnings, []);
});

test('a real repository blocks the past mistake: a dirty linked worktree on a feature branch', (t) => {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch {
    t.skip('git is not available');
    return;
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-release-identity-'));
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  const run = (args) => execFileSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();

  try {
    run(['init', '--quiet']);
    run(['config', 'user.email', 'release-identity-test@example.com']);
    run(['config', 'user.name', 'Release Identity Test']);
    run(['config', 'commit.gpgsign', 'false']);
    run(['checkout', '--quiet', '-b', 'main']);
    fs.writeFileSync(path.join(repo, 'tracked.txt'), 'clean\n');
    run(['add', 'tracked.txt']);
    run(['commit', '--quiet', '-m', 'initial']);

    assert.equal(inspectSourceTree({ cwd: repo }).isDevTree, false);

    fs.appendFileSync(path.join(repo, 'tracked.txt'), 'dirty\n');
    const dirty = inspectSourceTree({ cwd: repo });
    assert.equal(dirty.isDevTree, true);
    assert.match(dirty.reasons.join('\n'), /uncommitted changes/);
    run(['checkout', '--quiet', '--', 'tracked.txt']);
    assert.equal(inspectSourceTree({ cwd: repo }).isDevTree, false);

    run(['checkout', '--quiet', '-b', 'feature']);
    const feature = inspectSourceTree({ cwd: repo });
    assert.equal(feature.isDevTree, true);
    assert.match(feature.reasons.join('\n'), /branch is "feature"/);
    run(['checkout', '--quiet', 'main']);

    const linked = path.join(root, 'linked');
    run(['worktree', 'add', '--quiet', '--detach', linked, 'HEAD']);
    try {
      const linkedTree = inspectSourceTree({ cwd: linked });
      assert.equal(linkedTree.isDevTree, true);
      assert.match(linkedTree.reasons.join('\n'), /linked git worktree/);
      assert.throws(
        () => assertReleaseIdentityBuildAllowed({ variant: RELEASE, env: {}, cwd: linked, log: { warn: () => {} } }),
        /OPENCHAMBER_DESKTOP_VARIANT=test/,
      );
    } finally {
      run(['worktree', 'remove', '--force', linked]);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});