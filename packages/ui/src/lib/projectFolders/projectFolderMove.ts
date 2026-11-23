import React from 'react';
import type { ProjectEntry } from '@/lib/api/types';
import type { ProjectFolder } from '@/lib/projectFolders/tree';
import { isFilesystemRoot, normalizePath } from '@/lib/pathNormalization';
import { sessionEvents } from '@/lib/sessionEvents';
import { opencodeClient } from '@/lib/opencode/client';
import { createProjectIdFromPath } from '@/lib/projectId';
import { runtimeFetch } from '@/lib/runtime-fetch';
import { toast } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useDirectoryStore } from '@/stores/useDirectoryStore';
import { useProjectsStore } from '@/stores/useProjectsStore';

export type ProjectMovePlan = {
  project: ProjectEntry;
  sourceFolder: ProjectFolder | null;
  targetFolder: ProjectFolder;
  sourceTop: ProjectFolder | null;
  targetTop: ProjectFolder;
  beforePath: string;
  afterPath: string;
};

const joinProjectPath = (directory: string, name: string): string => (
  directory.endsWith('/') ? `${directory}${name}` : `${directory}/${name}`
);

const isAbsoluteProjectPath = (value: string): boolean => value.startsWith('/') || /^[A-Za-z]:\//.test(value);

const commonAncestorDirectory = (left: string, right: string): string | null => {
  if (!isAbsoluteProjectPath(left) || !isAbsoluteProjectPath(right)) return null;
  const leftSegments = left.split('/');
  const rightSegments = right.split('/');
  const shared: string[] = [];
  const limit = Math.min(leftSegments.length, rightSegments.length);
  for (let index = 0; index < limit; index += 1) {
    if (leftSegments[index] !== rightSegments[index]) break;
    shared.push(leftSegments[index]);
  }
  if (shared.length === 0) return null;
  const joined = shared.join('/');
  if (/^(?:\/\/\?\/[A-Za-z]:|[A-Za-z]:)$/.test(joined)) return `${joined}/`;
  if (joined) return joined;
  return left.startsWith('/') && right.startsWith('/') ? '/' : null;
};

const lastProjectPathSegment = (path: string): string => {
  const normalized = normalizePath(path);
  if (!normalized || isFilesystemRoot(normalized)) return '';
  const trimmed = normalized.endsWith('/') ? normalized.replace(/\/+$/u, '') : normalized;
  return trimmed.slice(trimmed.lastIndexOf('/') + 1);
};

export const getTopLevelFolder = (
  folders: readonly ProjectFolder[],
  folderId: string | null | undefined,
): ProjectFolder | null => {
  if (!folderId) return null;
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  let current = byId.get(folderId) ?? null;
  const seen = new Set<string>();
  while (current?.parentId && !seen.has(current.id)) {
    seen.add(current.id);
    current = byId.get(current.parentId) ?? null;
  }
  return current;
};

const folderDirectory = (folder: ProjectFolder | null): string | null => (
  folder ? normalizePath(folder.directory ?? null) : null
);

export const isCrossTopLevelMove = (
  folders: readonly ProjectFolder[],
  sourceFolderId: string | null | undefined,
  targetFolderId: string | null | undefined,
): boolean => {
  const sourceTop = getTopLevelFolder(folders, sourceFolderId);
  const targetTop = getTopLevelFolder(folders, targetFolderId);
  return Boolean(sourceTop && targetTop && sourceTop.id !== targetTop.id);
};

export const resolveProjectMovePlan = (
  projects: readonly ProjectEntry[],
  folders: readonly ProjectFolder[],
  projectId: string,
  targetFolderId: string | null,
): ProjectMovePlan | null => {
  const project = projects.find((entry) => entry.id === projectId);
  if (!project) return null;

  const targetFolder = targetFolderId
    ? folders.find((folder) => folder.id === targetFolderId) ?? null
    : null;
  if (!targetFolder) return null;

  const sourceFolder = project.folderId
    ? folders.find((folder) => folder.id === project.folderId) ?? null
    : null;
  const sourceTop = sourceFolder ? getTopLevelFolder(folders, sourceFolder.id) : null;

  const targetTop = getTopLevelFolder(folders, targetFolder.id);
  if (!targetTop) return null;

  const targetDirectory = folderDirectory(targetTop);
  if (!targetDirectory) return null;

  if (sourceTop && sourceFolder) {
    const sourceDirectory = folderDirectory(sourceTop);
    if (
      !isCrossTopLevelMove(folders, sourceFolder.id, targetFolder.id)
      || !sourceDirectory
      || sourceDirectory === targetDirectory
    ) {
      return null;
    }
  }

  const beforePath = normalizePath(project.path);
  if (!beforePath) return null;

  const projectName = lastProjectPathSegment(beforePath);
  if (!projectName) return null;

  const afterPath = joinProjectPath(targetDirectory, projectName);
  if (afterPath === beforePath) return null;

  return {
    project,
    sourceFolder,
    targetFolder,
    sourceTop,
    targetTop,
    beforePath,
    afterPath,
  };
};

export const requestAddProjectToFolder = (
  folders: readonly ProjectFolder[],
  folderId: string,
): boolean => {
  if (!folders.some((folder) => folder.id === folderId)) return false;
  const top = getTopLevelFolder(folders, folderId);
  sessionEvents.requestDirectoryDialog({
    folderId,
    initialDirectory: folderDirectory(top),
  });
  return true;
};

export type ProjectMoveConfirmation = {
  plan: ProjectMovePlan | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export const useProjectMoveWithConfirm = () => {
  const { t } = useI18n();
  const [plan, setPlan] = React.useState<ProjectMovePlan | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const moveProject = React.useCallback((projectId: string, targetFolderId: string | null) => {
    const store = useProjectsStore.getState();
    const nextPlan = resolveProjectMovePlan(store.projects, store.projectFolders, projectId, targetFolderId);
    if (!nextPlan) {
      store.moveProjectToFolder(projectId, targetFolderId);
      return;
    }
    setError(null);
    setPlan(nextPlan);
  }, []);

  const cancelMove = React.useCallback(() => {
    if (busy) return;
    setPlan(null);
    setError(null);
  }, [busy]);

  const confirmMove = React.useCallback(async () => {
    if (!plan || busy) return;
    const newId = createProjectIdFromPath(plan.afterPath);
    if (!newId) {
      const message = t('sessions.sidebar.projectFolders.moveConfirmFailed');
      setError(message);
      toast.error(message);
      return;
    }
    const destinationTaken = useProjectsStore.getState().projects.some((entry) => (
      entry.id !== plan.project.id && (entry.id === newId || entry.path === plan.afterPath)
    ));
    if (destinationTaken) {
      const message = t('sessions.sidebar.projectFolders.moveConfirmFailed');
      setError(message);
      toast.error(message);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const moveRoot = commonAncestorDirectory(plan.beforePath, plan.afterPath);
      const response = await runtimeFetch('/api/fs/rename', {
        method: 'POST',
        headers: moveRoot
          ? { 'Content-Type': 'application/json', 'x-opencode-directory': moveRoot }
          : { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPath: plan.beforePath, newPath: plan.afterPath }),
      });
      if (!response.ok) {
        const payload: { error?: string; reason?: string } | null = await response.json().catch(() => null);
        const busy = payload?.reason === 'busy';
        const message = busy
          ? t('sessions.sidebar.projectFolders.moveConfirmBusy')
          : payload?.error || t('sessions.sidebar.projectFolders.moveConfirmFailed');
        setError(message);
        toast.error(t('sessions.sidebar.projectFolders.moveConfirmFailed'), {
          description: busy ? t('sessions.sidebar.projectFolders.moveConfirmBusy') : payload?.error,
        });
        return;
      }

      const store = useProjectsStore.getState();
      const nextProjects = store.projects.map((entry) => (
        entry.id === plan.project.id
          ? { ...entry, id: newId, path: plan.afterPath, folderId: plan.targetFolder.id }
          : entry
      ));
      const activeProjectId = store.activeProjectId === plan.project.id ? newId : store.activeProjectId;
      const manualProjectOrder = store.manualProjectOrder.map((id) => (id === plan.project.id ? newId : id));

      store.restoreProjectTree({
        projects: nextProjects,
        projectFolders: store.projectFolders,
        activeProjectId,
        manualProjectOrder,
      });

      if (activeProjectId === newId) {
        opencodeClient.setDirectory(plan.afterPath);
        useDirectoryStore.getState().setDirectory(plan.afterPath, { showOverlay: false });
      }

      toast.success(t('sessions.sidebar.projectFolders.moveConfirmSuccess'));
      setPlan(null);
    } catch (moveError) {
      const message = moveError instanceof Error && moveError.message
        ? moveError.message
        : t('sessions.sidebar.projectFolders.moveConfirmFailed');
      setError(message);
      toast.error(t('sessions.sidebar.projectFolders.moveConfirmFailed'), {
        description: moveError instanceof Error ? moveError.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }, [busy, plan, t]);

  return {
    moveProject,
    confirmation: {
      plan,
      busy,
      error,
      onConfirm: () => void confirmMove(),
      onCancel: cancelMove,
    },
  };
};