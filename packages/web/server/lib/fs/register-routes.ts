import { registerFsRoutes, type FsRouteDependencies } from './routes.js';
import { createWorktreeInstanceDisposer } from '../git/routes.js';

type OpenCodeLocationDependencies = Parameters<typeof createWorktreeInstanceDisposer>[0];

export const registerFsRoutesWithMoveRelease = (
  app: Parameters<typeof registerFsRoutes>[0],
  dependencies: Omit<FsRouteDependencies, 'releaseDirectoryLocations'>,
  openCode: OpenCodeLocationDependencies,
): void => {
  registerFsRoutes(app, {
    ...dependencies,
    releaseDirectoryLocations: createWorktreeInstanceDisposer(openCode),
  });
};
