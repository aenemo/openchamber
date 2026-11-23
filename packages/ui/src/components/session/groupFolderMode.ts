import { normalizePath } from '@/lib/pathNormalization';
import type { DirectoryRequestMode } from '@/lib/sessionEvents';

const WINDOWS_DRIVE_ROOT = /^[A-Za-z]:\/?$/u;
const UNC_SHARE_ROOT = /^\/\/[^/]+\/[^/]+\/?$/u;

type GroupFolderConflict = 'name' | 'directory';

type GroupFolderFolderEntry = {
  name: string;
  parentId?: string | null;
  directory?: string | null;
};

type GroupFolderProjectEntry = {
  label?: string | null;
  path: string;
  folderId?: string | null;
};

export const directoryRequestModeOf = (mode?: string | null): DirectoryRequestMode => (
  mode === 'group-folder' ? 'group-folder' : 'add-project'
);

export const defaultGroupFolderName = (targetPath: string): string => {
  const normalized = targetPath.trim().replace(/\\/g, '/').replace(/\/+$/u, '');
  if (!normalized || normalized === '/' || WINDOWS_DRIVE_ROOT.test(normalized) || UNC_SHARE_ROOT.test(normalized)) {
    return '';
  }
  return normalized.slice(normalized.lastIndexOf('/') + 1);
};

const normalizedName = (value: string): string => value.trim().toLowerCase();

const isTopLevelFolder = (folder: GroupFolderFolderEntry): boolean => (folder.parentId ?? null) === null;

const projectGroupFolderName = (project: GroupFolderProjectEntry): string => (
  project.label?.trim() || defaultGroupFolderName(project.path)
);

export const groupFolderDirectoryConflict = (
  directory: string,
  folders: readonly GroupFolderFolderEntry[],
): boolean => {
  const key = normalizePath(directory)?.toLowerCase();
  if (!key) return false;
  return folders.some((folder) => (
    isTopLevelFolder(folder) && normalizePath(folder.directory)?.toLowerCase() === key
  ));
};

export const groupFolderNameConflict = (
  name: string,
  folders: readonly GroupFolderFolderEntry[],
  projects: readonly GroupFolderProjectEntry[],
): boolean => {
  const key = normalizedName(name);
  if (!key) return false;
  return folders.some((folder) => isTopLevelFolder(folder) && normalizedName(folder.name) === key)
    || projects.some((project) => (
      (project.folderId ?? null) === null && normalizedName(projectGroupFolderName(project)) === key
    ));
};

export const groupFolderConflictOf = (
  targetPath: string,
  folders: readonly GroupFolderFolderEntry[],
  projects: readonly GroupFolderProjectEntry[],
): GroupFolderConflict | null => {
  const directory = normalizePath(targetPath);
  const name = defaultGroupFolderName(targetPath);
  if (!directory || !name) return null;
  if (groupFolderDirectoryConflict(directory, folders)) return 'directory';
  if (groupFolderNameConflict(name, folders, projects)) return 'name';
  return null;
};

type GroupFolderSubmitResolution =
  | { status: 'ready'; name: string; directory: string }
  | { status: 'invalid'; reason: 'name' | 'directory' }
  | { status: 'conflict'; reason: GroupFolderConflict };

export const resolveGroupFolderSubmit = (
  rawTargetPath: string,
  folders: readonly GroupFolderFolderEntry[] = [],
  projects: readonly GroupFolderProjectEntry[] = [],
): GroupFolderSubmitResolution => {
  const directory = normalizePath(rawTargetPath);
  if (!directory) return { status: 'invalid', reason: 'directory' };
  const name = defaultGroupFolderName(rawTargetPath);
  if (!name) return { status: 'invalid', reason: 'name' };
  const conflict = groupFolderConflictOf(rawTargetPath, folders, projects);
  if (conflict) return { status: 'conflict', reason: conflict };
  return { status: 'ready', name, directory };
};