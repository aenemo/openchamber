import React from 'react';
import type { ProjectEntry } from '@/lib/api/types';
import { sessionEvents } from '@/lib/sessionEvents';
import { useProjectsStore } from '@/stores/useProjectsStore';

type DirectoryExplorerFolderTargetState = {
  folderId: string | null;
  initialDirectory: string | null;
};

export type DirectoryExplorerFolderTarget = DirectoryExplorerFolderTargetState & {
  addProject: (path: string) => Promise<ProjectEntry | null>;
  addProjects: (paths: string[]) => Promise<ProjectEntry[]>;
};

const emptyTarget: DirectoryExplorerFolderTargetState = { folderId: null, initialDirectory: null };

const parseTargetValue = (value: string | null | undefined): string | null => value?.trim() || null;

const fileProjectsIntoFolder = (added: readonly ProjectEntry[], folderId: string | null): void => {
  if (!folderId || added.length === 0) return;
  for (const project of added) {
    const store = useProjectsStore.getState();
    const current = store.projects.find((entry) => entry.id === project.id);
    if (current && (current.folderId ?? null) !== folderId) {
      store.moveProjectToFolder(project.id, folderId);
    }
  }
};

export const useDirectoryExplorerFolderTarget = (open: boolean): DirectoryExplorerFolderTarget => {
  const [target, setTarget] = React.useState<DirectoryExplorerFolderTargetState>(emptyTarget);
  const addProjectInStore = useProjectsStore((state) => state.addProject);
  const addProjectsInStore = useProjectsStore((state) => state.addProjects);
  const folderId = target.folderId;

  React.useEffect(() => sessionEvents.onDirectoryRequest((payload) => {
    setTarget({
      folderId: parseTargetValue(payload?.folderId),
      initialDirectory: parseTargetValue(payload?.initialDirectory),
    });
  }), []);

  React.useEffect(() => {
    if (open) return;
    setTarget(emptyTarget);
  }, [open]);

  const addProject = React.useCallback(async (path: string) => {
    const project = await addProjectInStore(path, folderId ? { folderId } : undefined);
    if (project) fileProjectsIntoFolder([project], folderId);
    return project;
  }, [addProjectInStore, folderId]);

  const addProjects = React.useCallback(async (paths: string[]) => {
    const added = await addProjectsInStore(paths, folderId ? { folderId } : undefined);
    fileProjectsIntoFolder(added, folderId);
    return added;
  }, [addProjectsInStore, folderId]);

  return React.useMemo(() => ({
    folderId,
    initialDirectory: target.initialDirectory,
    addProject,
    addProjects,
  }), [addProject, addProjects, folderId, target.initialDirectory]);
};
