import React from 'react';
import { projectFolderPathNames } from '@/lib/projectFolders/tree';
import { useProjectsStore } from '@/stores/useProjectsStore';

export const useProjectFolderPath = (folderId: string | null | undefined): string | null => {
  const folders = useProjectsStore((state) => state.projectFolders);
  return React.useMemo(() => {
    if (!folderId) return null;
    const names = projectFolderPathNames(folders, folderId);
    return names.length > 0 ? names.join(' / ') : null;
  }, [folderId, folders]);
};
