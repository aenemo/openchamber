import path from 'node:path';
import { OpenCode } from '@opencode/client';
import type { SessionListInput } from '@opencode/client';

const SESSION_PAGE_SIZE = 200;
const SESSION_RELOCATION_TIMEOUT_MS = 15_000;

export interface DirectorySessionRelocationDependencies {
  buildOpenCodeUrl: (path: string, prefix: string) => string;
  getOpenCodeAuthHeaders: () => Record<string, string>;
  directoryExists: (directory: string) => Promise<boolean>;
  platform?: NodeJS.Platform;
}

export type DirectorySessionMove = {
  id: string;
  from: string;
  to: string;
};

export type DirectorySessionApplyResult =
  | { status: 'ok'; moved: DirectorySessionMove[] }
  | { status: 'failed'; moved: DirectorySessionMove[]; failed: DirectorySessionMove | null; error: Error };

export type DirectorySessionRestoreResult =
  | { status: 'ok'; failed: [] }
  | { status: 'failed'; failed: DirectorySessionMove[]; error: Error };

export interface DirectorySessionRelocation {
  plan: (move: { oldPath: string; newPath: string }) => Promise<DirectorySessionMove[]>;
  apply: (moves: readonly DirectorySessionMove[]) => Promise<DirectorySessionApplyResult>;
  restore: (moves: readonly DirectorySessionMove[], uncertain?: DirectorySessionMove | null) => Promise<DirectorySessionRestoreResult>;
}

const pathForPlatform = (platform: NodeJS.Platform) => (platform === 'win32' ? path.win32 : path.posix);

const withoutTrailingSeparator = (value: string, pathApi: typeof path): string => {
  const root = pathApi.parse(value).root;
  return value.length > root.length ? value.replace(/[\\/]+$/, '') : value;
};

const relativeInsideRoot = (root: string, directory: string, platform: NodeJS.Platform): string | null => {
  const pathApi = pathForPlatform(platform);
  const normalizedRoot = withoutTrailingSeparator(pathApi.resolve(root), pathApi);
  const normalizedDirectory = pathApi.resolve(directory);
  const rootKey = platform === 'win32' ? normalizedRoot.toLowerCase() : normalizedRoot;
  const directoryKey = platform === 'win32' ? normalizedDirectory.toLowerCase() : normalizedDirectory;
  if (directoryKey === rootKey) return '';
  const prefix = rootKey.endsWith(pathApi.sep) ? rootKey : `${rootKey}${pathApi.sep}`;
  if (!directoryKey.startsWith(prefix)) return null;
  const prefixLength = rootKey.endsWith(pathApi.sep) ? rootKey.length : rootKey.length + 1;
  return normalizedDirectory.slice(prefixLength);
};

const samePath = (left: string, right: string, platform: NodeJS.Platform): boolean => {
  const pathApi = pathForPlatform(platform);
  const leftResolved = pathApi.resolve(left);
  const rightResolved = pathApi.resolve(right);
  return platform === 'win32'
    ? leftResolved.toLowerCase() === rightResolved.toLowerCase()
    : leftResolved === rightResolved;
};

const asError = (cause: unknown): Error => (cause instanceof Error ? cause : new Error(String(cause)));

export const createDirectorySessionRelocator = ({
  buildOpenCodeUrl,
  getOpenCodeAuthHeaders,
  directoryExists,
  platform = process.platform,
}: DirectorySessionRelocationDependencies): DirectorySessionRelocation => {
  const makeClient = () => OpenCode.make({
    baseUrl: buildOpenCodeUrl('/', '').replace(/\/$/, ''),
    headers: getOpenCodeAuthHeaders(),
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(SESSION_RELOCATION_TIMEOUT_MS) }),
  });

  const plan = async ({ oldPath, newPath }: { oldPath: string; newPath: string }): Promise<DirectorySessionMove[]> => {
    const client = makeClient();
    const pathApi = pathForPlatform(platform);
    const root = pathApi.resolve(oldPath);
    const destinationRoot = pathApi.resolve(newPath);
    const planned: DirectorySessionMove[] = [];
    const plannedIds = new Set<string>();
    const seenCursors = new Set<string>();
    const existsCache = new Map<string, Promise<boolean>>();
    let cursor: string | undefined;

    try {
      for (;;) {
        const listInput: SessionListInput = cursor
          ? { limit: SESSION_PAGE_SIZE, cursor }
          : { limit: SESSION_PAGE_SIZE };
        const page = await client.session.list(listInput);
        const sessions = Array.isArray(page?.data) ? page.data : [];
        for (const session of sessions) {
          if (!session?.id || plannedIds.has(session.id)) continue;
          const directory = session.location?.directory;
          if (!directory) continue;
          const relative = relativeInsideRoot(root, directory, platform);
          if (relative === null) continue;
          if (relative !== '') {
            let exists = existsCache.get(directory);
            if (!exists) {
              exists = directoryExists(directory);
              existsCache.set(directory, exists);
            }
            if (!(await exists)) continue;
          }
          const target = relative ? pathApi.join(destinationRoot, relative) : destinationRoot;
          if (samePath(directory, target, platform)) continue;
          plannedIds.add(session.id);
          planned.push({ id: session.id, from: directory, to: target });
        }
        const next = page?.cursor?.next ?? null;
        if (!next) break;
        if (sessions.length === 0 || seenCursors.has(next)) {
          throw new Error('Session list pagination did not complete');
        }
        seenCursors.add(next);
        cursor = next;
      }
    } catch (error) {
      throw new Error(`Could not read project sessions: ${asError(error).message}`, { cause: error });
    }

    return planned;
  };

  const apply = async (moves: readonly DirectorySessionMove[]): Promise<DirectorySessionApplyResult> => {
    const moved: DirectorySessionMove[] = [];
    let client: ReturnType<typeof makeClient>;
    try {
      client = makeClient();
    } catch (error) {
      return { status: 'failed', moved, failed: null, error: asError(error) };
    }
    for (const entry of moves) {
      try {
        await client.session.move({ sessionID: entry.id, directory: entry.to });
        moved.push(entry);
      } catch (error) {
        return { status: 'failed', moved, failed: entry, error: asError(error) };
      }
    }
    return { status: 'ok', moved };
  };

  const restore = async (
    moves: readonly DirectorySessionMove[],
    uncertain: DirectorySessionMove | null = null,
  ): Promise<DirectorySessionRestoreResult> => {
    const allEntries = uncertain && !moves.some((entry) => entry.id === uncertain.id)
      ? [...moves, uncertain]
      : [...moves];
    let client: ReturnType<typeof makeClient>;
    try {
      client = makeClient();
    } catch (error) {
      return { status: 'failed', failed: allEntries, error: asError(error) };
    }
    const failed: DirectorySessionMove[] = [];
    let error: Error | null = null;
    for (const entry of [...moves].reverse()) {
      try {
        await client.session.move({ sessionID: entry.id, directory: entry.from });
      } catch (rollbackError) {
        failed.push(entry);
        if (error === null) error = asError(rollbackError);
      }
    }
    if (uncertain && !moves.some((entry) => entry.id === uncertain.id)) {
      try {
        const current = await client.session.get({ sessionID: uncertain.id });
        const currentDirectory = current?.location?.directory;
        if (currentDirectory && samePath(currentDirectory, uncertain.to, platform)) {
          await client.session.move({ sessionID: uncertain.id, directory: uncertain.from });
        }
      } catch (uncertainError) {
        failed.push(uncertain);
        if (error === null) error = asError(uncertainError);
      }
    }
    return failed.length > 0
      ? { status: 'failed', failed, error: error ?? new Error('Failed to restore sessions') }
      : { status: 'ok', failed: [] };
  };

  return { plan, apply, restore };
};
