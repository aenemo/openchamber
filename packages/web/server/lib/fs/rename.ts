import { errorFields, hasBodyFields, isErrorObject, isOsPermissionError, isPathWithinRoot, isStringInput, resolveWorkspacePathFromContext, sendOsPermissionDenied } from './routes.js';
import { trackDirectoryRemoval } from './directory-removal-hold.js';
import { RenameBusyError, renameWithBusyRetry } from './rename-retry.js';
import type { FsRouteDependencies } from './routes.js';
import type { Request, Response } from '../shared/http-contracts.js';

const releaseDirectoryLocationsBestEffort = async (
  release: FsRouteDependencies['releaseDirectoryLocations'],
  directory: string,
): Promise<void> => {
  if (!release) return;
  try {
    await release(directory);
  } catch (error) {
    console.warn(`Failed to release OpenCode locations under ${directory} before moving it:`, error instanceof Error ? error.message : String(error));
  }
};

export const handleRenameRequest = async (
  req: Request,
  res: Response,
  dependencies: Pick<FsRouteDependencies, 'fsPromises' | 'path' | 'os' | 'normalizeDirectoryPath' | 'resolveProjectDirectory' | 'releaseDirectoryLocations'> & { managedRoots: string[]; chatsRoots: string[] },
): Promise<Response> => {
  const { oldPath, newPath } = hasBodyFields(req.body) ? req.body : {};
  if (!oldPath || !isStringInput(oldPath)) {
    return res.status(400).json({ error: 'oldPath is required' });
  }
  if (!newPath || !isStringInput(newPath)) {
    return res.status(400).json({ error: 'newPath is required' });
  }

  try {
    const resolvedOld = await resolveWorkspacePathFromContext({
      fsPromises: dependencies.fsPromises,
      req,
      targetPath: oldPath,
      resolveProjectDirectory: dependencies.resolveProjectDirectory,
      path: dependencies.path,
      os: dependencies.os,
      normalizeDirectoryPath: dependencies.normalizeDirectoryPath,
      managedRoots: dependencies.managedRoots,
      chatsRoots: dependencies.chatsRoots,
    });
    if (!resolvedOld.ok) {
      return res.status(400).json({ error: resolvedOld.error });
    }

    const resolvedNew = await resolveWorkspacePathFromContext({
      fsPromises: dependencies.fsPromises,
      req,
      targetPath: newPath,
      resolveProjectDirectory: dependencies.resolveProjectDirectory,
      path: dependencies.path,
      os: dependencies.os,
      normalizeDirectoryPath: dependencies.normalizeDirectoryPath,
      managedRoots: dependencies.managedRoots,
      chatsRoots: dependencies.chatsRoots,
    });
    if (!resolvedNew.ok) {
      return res.status(400).json({ error: resolvedNew.error });
    }

    if (resolvedOld.base !== resolvedNew.base) {
      return res.status(400).json({ error: 'Source and destination must share the same workspace root' });
    }

    if (
      resolvedOld.resolved !== resolvedNew.resolved
      && isPathWithinRoot(resolvedNew.resolved, resolvedOld.resolved, dependencies.path, dependencies.os)
    ) {
      return res.status(400).json({ error: 'Cannot move a folder into itself' });
    }

    const [sourceStats, destinationStats] = await Promise.all([
      dependencies.fsPromises.lstat(resolvedOld.resolved),
      dependencies.fsPromises.lstat(resolvedNew.resolved).catch((error) => {
        if (errorFields(error)?.code === 'ENOENT') return null;
        throw error;
      }),
    ]);
    if (destinationStats && (destinationStats.dev !== sourceStats.dev || destinationStats.ino !== sourceStats.ino)) {
      return res.status(409).json({ error: 'Destination path already exists', reason: 'already-exists' });
    }

    const isDirectoryMove = sourceStats.isDirectory();
    const settleHold = isDirectoryMove ? await trackDirectoryRemoval(resolvedOld.resolved) : null;
    try {
      if (settleHold) await releaseDirectoryLocationsBestEffort(dependencies.releaseDirectoryLocations, resolvedOld.resolved);
      try {
        await renameWithBusyRetry(dependencies.fsPromises.rename, resolvedOld.resolved, resolvedNew.resolved);
      } catch (error) {
        if (settleHold && dependencies.releaseDirectoryLocations && error instanceof RenameBusyError) {
          await releaseDirectoryLocationsBestEffort(dependencies.releaseDirectoryLocations, resolvedOld.resolved);
          await renameWithBusyRetry(dependencies.fsPromises.rename, resolvedOld.resolved, resolvedNew.resolved);
        } else {
          throw error;
        }
      }
    } finally {
      settleHold?.();
    }
    return res.json({ success: true, path: resolvedNew.resolved });
  } catch (error) {
    if (error instanceof RenameBusyError) return res.status(409).json({ error: 'Path is in use', reason: 'busy' });
    if (isErrorObject(error) && error.code === 'ENOENT') {
      return res.status(404).json({ error: 'Source path not found', reason: 'not-found' });
    }
    if (isOsPermissionError(error)) {
      return sendOsPermissionDenied(res, 'Access denied');
    }
    console.error('Failed to rename path:', error);
    return res.status(500).json({ error: (error && errorFields(error)?.message) || 'Failed to rename path' });
  }
};
