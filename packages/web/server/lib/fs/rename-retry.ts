const RENAME_BUSY_ERROR_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);
const RENAME_BUSY_RETRY_DELAYS_MS = [100, 200, 400, 800];

const isRenameBusyError = (error: unknown): error is { code: string } => {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  const code = error.code;
  return typeof code === 'string' && RENAME_BUSY_ERROR_CODES.has(code);
};

const waitForRenameRetry = (delayMs: number) => new Promise<void>((resolve) => {
  setTimeout(resolve, delayMs);
});

export class RenameBusyError extends Error {
  constructor() {
    super('Path is in use');
    this.name = 'RenameBusyError';
  }
}

export const renameWithBusyRetry = async (
  rename: (oldPath: string, newPath: string) => Promise<void>,
  oldPath: string,
  newPath: string,
): Promise<void> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(oldPath, newPath);
      return;
    } catch (error) {
      if (!isRenameBusyError(error)) throw error;
      const delay = RENAME_BUSY_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) throw new RenameBusyError();
      await waitForRenameRetry(delay);
    }
  }
};
