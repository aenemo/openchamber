import { configureOpenChamberDataDir } from './desktop-data-dir.mjs';

const DEV_DATA_DIR_NAME = 'openchamber-dev';

export const applyDevDataDirDefault = async ({ env, isDev, probeShellEnvironment }) => {
  if (!isDev || env.OPENCHAMBER_DATA_DIR?.trim()) return false;
  const shellEnv = await probeShellEnvironment();
  if (shellEnv?.OPENCHAMBER_DATA_DIR?.trim()) {
    env.OPENCHAMBER_DATA_DIR = shellEnv.OPENCHAMBER_DATA_DIR;
  }
  configureOpenChamberDataDir(env, DEV_DATA_DIR_NAME);
  return true;
};