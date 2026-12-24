import { errorFields, registerFsRoutes, type FsRouteDependencies } from './routes.js';
import { createWorktreeInstanceDisposer } from '../git/routes.js';
import { createDirectorySessionRelocator } from '../openchamber-sessions/directory-relocation.js';

type OpenCodeLocationDependencies = Parameters<typeof createWorktreeInstanceDisposer>[0];

export const registerFsRoutesWithMoveRelease = (
  app: Parameters<typeof registerFsRoutes>[0],
  dependencies: Omit<FsRouteDependencies, 'releaseDirectoryLocations' | 'directorySessionRelocation'>,
  openCode: OpenCodeLocationDependencies,
): void => {
  registerFsRoutes(app, {
    ...dependencies,
    releaseDirectoryLocations: createWorktreeInstanceDisposer(openCode),
    directorySessionRelocation: createDirectorySessionRelocator({
      ...openCode,
      directoryExists: async (directory) => {
        try {
          return (await dependencies.fsPromises.stat(directory)).isDirectory();
        } catch (error) {
          const code = errorFields(error)?.code;
          if (code === 'ENOENT' || code === 'ENOTDIR') return false;
          throw error;
        }
      },
    }),
  });
};
