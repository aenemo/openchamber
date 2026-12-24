import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type DirectoryRemoval = { root: string; settled: Promise<void> };

const removalsInProgress = new Set<DirectoryRemoval>();

const toDirectoryKey = (directory: string): string => {
  const trimmed = directory.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return path.resolve(os.homedir());
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.resolve(path.join(os.homedir(), trimmed.slice(2)));
  }
  return path.resolve(trimmed);
};

const canonicalPathOfExistingAncestor = async (value: string): Promise<string> => {
  const absolutePath = path.resolve(value);
  for (let current = absolutePath; ; current = path.dirname(current)) {
    const realPath = await fsp.realpath(current).catch(() => null);
    if (realPath !== null || path.dirname(current) === current) {
      const normalized = path.normalize(path.join(realPath ?? current, path.relative(current, absolutePath)));
      return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
    }
  }
};

const isInsideOrSameDirectory = (root: string, target: string): boolean => {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

export const trackDirectoryRemoval = async (directory: string): Promise<() => void> => {
  const key = toDirectoryKey(directory);
  if (!key) return () => {};
  const root = await canonicalPathOfExistingAncestor(key);
  let settle: (() => void) | undefined;
  const removal: DirectoryRemoval = {
    root,
    settled: new Promise<void>((resolve) => { settle = resolve; }),
  };
  removalsInProgress.add(removal);
  return () => {
    removalsInProgress.delete(removal);
    settle?.();
  };
};

export const waitForDirectoryRemoval = async (directory: string): Promise<void> => {
  if (removalsInProgress.size === 0) return;
  const key = toDirectoryKey(directory);
  if (!key) return;
  const target = await canonicalPathOfExistingAncestor(key);
  const pending = [...removalsInProgress]
    .filter((removal) => isInsideOrSameDirectory(removal.root, target))
    .map((removal) => removal.settled);
  await Promise.all(pending);
};
