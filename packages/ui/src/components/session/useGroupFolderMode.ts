import React from 'react';
import { toast } from '@/components/ui';
import { runtimeFetch } from '@/lib/runtime-fetch';
import { useI18n } from '@/lib/i18n';
import { sessionEvents, type DirectoryRequest, type DirectoryRequestMode } from '@/lib/sessionEvents';
import { useProjectsStore } from '@/stores/useProjectsStore';
import { directoryRequestModeOf, resolveGroupFolderSubmit } from './groupFolderMode';

type DirectoryRequestState = {
  mode: DirectoryRequestMode;
  token: number;
};

let currentRequestState: DirectoryRequestState = { mode: 'add-project', token: 0 };
const requestStateListeners = new Set<() => void>();

const publishRequestState = (payload?: DirectoryRequest): void => {
  currentRequestState = {
    mode: directoryRequestModeOf(payload?.mode),
    token: currentRequestState.token + 1,
  };
  requestStateListeners.forEach((entry) => entry());
};

sessionEvents.onDirectoryRequest(publishRequestState);

const subscribeToRequestState = (listener: () => void): (() => void) => {
  requestStateListeners.add(listener);
  return () => {
    requestStateListeners.delete(listener);
  };
};

const readRequestState = (): DirectoryRequestState => currentRequestState;

const useDirectoryRequestState = (): DirectoryRequestState => (
  React.useSyncExternalStore(subscribeToRequestState, readRequestState, readRequestState)
);

export const useGroupFolderMode = (): boolean => useDirectoryRequestState().mode === 'group-folder';

type GroupFolderNameState = {
  name: string;
  editName: (value: string) => void;
};

export const useGroupFolderName = (defaultName: string): GroupFolderNameState => {
  const { token } = useDirectoryRequestState();
  const [editedName, setEditedName] = React.useState<{ token: number; value: string } | null>(null);
  const name = editedName && editedName.token === token ? editedName.value : defaultName;
  const editName = React.useCallback((value: string) => {
    setEditedName({ token: currentRequestState.token, value });
  }, []);
  return React.useMemo(() => ({ name, editName }), [editName, name]);
};

const createGroupFolderDirectory = async (directory: string): Promise<void> => {
  const response = await runtimeFetch('/api/fs/mkdir', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: directory }),
  });
  if (response.ok) return;
  const failure = await response.json().catch(() => null);
  throw new Error(typeof failure?.error === 'string' ? failure.error : 'Failed to create directory');
};

type GroupFolderSubmitOptions = {
  name: string;
  targetPath: string;
  createTarget: boolean;
  onClose: () => void;
};

export const useGroupFolderSubmit = ({ name, targetPath, createTarget, onClose }: GroupFolderSubmitOptions) => {
  const { t } = useI18n();
  const addProjectFolder = useProjectsStore((state) => state.addProjectFolder);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submit = React.useCallback(async (target: string) => {
    if (isSubmitting) return;
    const resolution = resolveGroupFolderSubmit(name, target, createTarget && target === targetPath);
    if (resolution.status !== 'ready') return;
    setIsSubmitting(true);
    try {
      if (resolution.createDirectory) await createGroupFolderDirectory(resolution.directory);
      const folder = addProjectFolder(resolution.name, null, resolution.directory);
      if (!folder) {
        toast.error(t('directoryExplorerDialog.toast.failedToAddProject'));
        return;
      }
      toast.success(t('sessions.sidebar.folders.groupFolderCreated'));
      onClose();
    } catch (error) {
      toast.error(t('directoryExplorerDialog.toast.failedToSelectDirectory'), {
        description: error instanceof Error ? error.message : t('directoryExplorerDialog.toast.unknownError'),
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [addProjectFolder, createTarget, isSubmitting, name, onClose, t, targetPath]);
  return { isSubmitting, submit };
};