import React from 'react';
import type { IconName } from '@/components/icon/icons';
import type { I18nKey } from '@/lib/i18n';
import { isVSCodeRuntime } from '@/lib/desktop';

export const PROJECT_CAPTION_NEW_FOLDER_ITEM_KEY = 'new-folder';

export type ProjectCaptionMenuItem = {
  key: 'add-project' | typeof PROJECT_CAPTION_NEW_FOLDER_ITEM_KEY;
  labelKey: I18nKey;
  icon?: IconName;
  onSelect: () => void;
  separatorBefore?: boolean;
};

type ProjectCaptionMenuItemsOptions = {
  onAddProject: () => void;
  onNewFolder?: () => void;
  canCreateFolder?: boolean;
};

export const canCreateProjectFolder = (): boolean => !isVSCodeRuntime();

export const useProjectCaptionMenuItems = ({
  onAddProject,
  onNewFolder,
  canCreateFolder,
}: ProjectCaptionMenuItemsOptions): ProjectCaptionMenuItem[] => {
  const folderCreationEnabled = onNewFolder !== undefined && (canCreateFolder ?? canCreateProjectFolder());
  return React.useMemo<ProjectCaptionMenuItem[]>(() => {
    const items: ProjectCaptionMenuItem[] = [
      {
        key: 'add-project',
        labelKey: 'sessions.sidebar.header.actions.addProject',
        onSelect: onAddProject,
      },
    ];
    if (folderCreationEnabled && onNewFolder) {
      items.push({
        key: PROJECT_CAPTION_NEW_FOLDER_ITEM_KEY,
        labelKey: 'sessions.sidebar.folders.newFolderEllipsis',
        icon: 'folder-add',
        onSelect: onNewFolder,
        separatorBefore: true,
      });
    }
    return items;
  }, [folderCreationEnabled, onAddProject, onNewFolder]);
};

export const hasProjectCaptionNewFolderItem = (items: ProjectCaptionMenuItem[]): boolean =>
  items.some((item) => item.key === PROJECT_CAPTION_NEW_FOLDER_ITEM_KEY);
