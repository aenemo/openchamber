import React from 'react';
import { Icon } from '@/components/icon/Icon';
import { useI18n } from '@/lib/i18n';
import type { ProjectCaptionMenuItem } from './projectCaptionMenuItemsModel';

export const ProjectCaptionMenuItemContent: React.FC<{ item: ProjectCaptionMenuItem }> = ({ item }) => {
  const { t } = useI18n();
  return <>
    {item.icon ? <Icon name={item.icon} className="me-1.5 h-4 w-4" /> : null}
    {t(item.labelKey)}
  </>;
};
