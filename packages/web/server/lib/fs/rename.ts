import { errorFields, hasBodyFields, isErrorObject, isOsPermissionError, isStringInput, resolveWorkspacePathFromContext, sendOsPermissionDenied } from './routes.js';
import { containedRenamePaths, isPathWithinRoot } from './workspace-target.js';
import { trackDirectoryRemoval } from './directory-removal-hold.js';
import { RenameBusyError, renameWithBusyRetry } from './rename-retry.js';
import type { DirectorySessionMove } from '../openchamber-sessions/directory-relocation.js';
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

const renameDirectoryWithReleaseRetry = async (
  dependencies: Pick<FsRouteDependencies, 'fsPromises' | 'releaseDirectoryLocations'>,
  from: string,
  to: string,
  releaseDirectory: string,
): Promise<void> => {
  await releaseDirectoryLocationsBestEffort(dependencies.releaseDirectoryLocations, releaseDirectory);
  try {
    await renameWithBusyRetry(dependencies.fsPromises.rename, from, to);
  } catch (error) {
    if (!dependencies.releaseDirectoryLocations || !(error instanceof RenameBusyError)) throw error;
    await releaseDirectoryLocationsBestEffort(dependencies.releaseDirectoryLocations, releaseDirectory);
    await renameWithBusyRetry(dependencies.fsPromises.rename, from, to);
  }
};

export const handleRenameRequest = async (
  req: Request,
  res: Response,
  dependencies: Pick<FsRouteDependencies, 'fsPromises' | 'path' | 'os' | 'normalizeDirectoryPath' | 'resolveProjectDirectory' | 'releaseDirectoryLocations' | 'directorySessionRelocation'> & { managedRoots: string[]; chatsRoots: string[] },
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

    const renamePaths = await containedRenamePaths(resolvedOld, resolvedNew, {
      fsPromises: dependencies.fsPromises,
      path: dependencies.path,
      os: dependencies.os,
    });
    if (!renamePaths) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const sourcePath = renamePaths.sourcePath;
    const destinationPath = renamePaths.destinationPath;

    if (
      resolvedOld.resolved !== resolvedNew.resolved
      && isPathWithinRoot(resolvedNew.resolved, resolvedOld.resolved, dependencies.path, dependencies.os)
    ) {
      return res.status(400).json({ error: 'Cannot move a folder into itself' });
    }

    const [sourceStats, destinationStats] = await Promise.all([
      dependencies.fsPromises.lstat(sourcePath),
      dependencies.fsPromises.lstat(destinationPath).catch((error) => {
        if (errorFields(error)?.code === 'ENOENT') return null;
        throw error;
      }),
    ]);
    if (destinationStats && (destinationStats.dev !== sourceStats.dev || destinationStats.ino !== sourceStats.ino)) {
      return res.status(409).json({ error: 'Destination path already exists', reason: 'already-exists' });
    }

    const isDirectoryMove = sourceStats.isDirectory();
    const relocation = isDirectoryMove ? dependencies.directorySessionRelocation : undefined;
    const settleHold = isDirectoryMove ? await trackDirectoryRemoval(sourcePath) : null;
    try {
      let plannedMoves: DirectorySessionMove[] = [];
      if (relocation) {
        try {
          plannedMoves = await relocation.plan({ oldPath: resolvedOld.resolved, newPath: resolvedNew.resolved });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return res.status(500).json({ error: message || 'Failed to read project sessions' });
        }
      }

      if (settleHold) {
        await renameDirectoryWithReleaseRetry(dependencies, sourcePath, destinationPath, resolvedOld.resolved);
      } else {
        await renameWithBusyRetry(dependencies.fsPromises.rename, sourcePath, destinationPath);
      }

      if (relocation && plannedMoves.length > 0) {
        const applied = await relocation.apply(plannedMoves);
        if (applied.status === 'failed') {
          const moveFailure = applied.error.message || 'Failed to move project sessions';
          try {
            await renameDirectoryWithReleaseRetry(dependencies, destinationPath, sourcePath, resolvedNew.resolved);
          } catch (folderRollbackError) {
            const rollbackMessage = folderRollbackError instanceof Error ? folderRollbackError.message : String(folderRollbackError);
            const message = `Failed to move project sessions (${moveFailure}) and could not restore the folder: ${rollbackMessage || 'rename failed'}`;
            console.error(message);
            return res.status(500).json({ error: message });
          }
          if (applied.moved.length > 0 || applied.failed) {
            const restored = await relocation.restore(applied.moved, applied.failed);
            if (restored.status === 'failed') {
              const message = `Failed to move project sessions (${moveFailure}); the folder was restored but ${restored.failed.length} session(s) could not be restored to it: ${restored.error.message || 'session restore failed'}`;
              console.error(message);
              return res.status(500).json({ error: message });
            }
          }
          return res.status(500).json({ error: `Failed to move project sessions: ${moveFailure}` });
        }
      }

      return res.json({ success: true, path: resolvedNew.resolved });
    } finally {
      settleHold?.();
    }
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
