import { expect, test } from 'bun:test';
import os from 'node:os';
import path from 'node:path';

import { applyDevDataDirDefault } from './desktop-dev-data-dir.mjs';

const productionDataDir = path.join(os.homedir(), '.config', 'openchamber');
const devDataDir = path.join(os.homedir(), '.config', 'openchamber-dev');

test('a packaged binary started with the dev flag uses the dev data dir, not production settings', async () => {
  // isDev is true for a packaged binary when OPENCHAMBER_ELECTRON_DEV=1; the old default was gated on !app.isPackaged and left this case on production settings.
  const env = {};
  const applied = await applyDevDataDirDefault({
    env,
    isDev: true,
    probeShellEnvironment: async () => ({}),
  });

  expect(applied).toBe(true);
  expect(env.OPENCHAMBER_DATA_DIR).toBe(devDataDir);
  expect(env.OPENCHAMBER_DATA_DIR).not.toBe(productionDataDir);
});

test('an explicit OPENCHAMBER_DATA_DIR still wins over the dev default', async () => {
  const explicit = path.join(os.tmpdir(), 'custom-data');
  const env = { OPENCHAMBER_DATA_DIR: explicit };
  await applyDevDataDirDefault({
    env,
    isDev: true,
    probeShellEnvironment: async () => ({ OPENCHAMBER_DATA_DIR: '/from/shell' }),
  });
  expect(env.OPENCHAMBER_DATA_DIR).toBe(explicit);
});

test('a data dir found in the shell environment still wins over the dev default', async () => {
  const env = {};
  await applyDevDataDirDefault({
    env,
    isDev: true,
    probeShellEnvironment: async () => ({ OPENCHAMBER_DATA_DIR: '/from/shell' }),
  });
  expect(env.OPENCHAMBER_DATA_DIR).toBe('/from/shell');
});

test('a normal packaged launch is left alone', async () => {
  let probed = false;
  const env = {};
  const applied = await applyDevDataDirDefault({
    env,
    isDev: false,
    probeShellEnvironment: async () => {
      probed = true;
      return {};
    },
  });
  expect(applied).toBe(false);
  expect(probed).toBe(false);
  expect(env.OPENCHAMBER_DATA_DIR).toBeUndefined();
});