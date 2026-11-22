import type { ProjectEntry } from '@/lib/api/types';
import type { ProjectFolder } from '@/lib/projectFolders/tree';

export const resolveProjectFolderId = (
  folderId: string | null | undefined,
  folders: readonly ProjectFolder[],
): string | null => (
  folderId && folders.some((folder) => folder.id === folderId) ? folderId : null
);

export const assignProjectFolderId = (
  entry: ProjectEntry,
  folderId: string | null | undefined,
): ProjectEntry => {
  if (folderId) entry.folderId = folderId;
  return entry;
};
