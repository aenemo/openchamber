import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/icon/Icon';
import { useI18n } from '@/lib/i18n';
import { formatDirectoryName } from '@/lib/utils';
import type { ProjectMovePlan } from '@/lib/projectFolders/projectFolderMove';
import { useDirectoryStore } from '@/stores/useDirectoryStore';

type ProjectMoveConfirmDialogProps = {
  plan: ProjectMovePlan | null;
  open: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

const MovePathRow: React.FC<{ label: string; path: string; emphasized?: boolean }> = ({ label, path, emphasized = false }) => (
  <div className="oc-tile rounded-lg p-3">
    <div className="typography-micro text-muted-foreground">{label}</div>
    <div
      dir="ltr"
      className={emphasized ? 'mt-1 break-all font-mono typography-meta text-foreground' : 'mt-1 break-all font-mono typography-meta text-muted-foreground'}
    >
      {path}
    </div>
  </div>
);

export const ProjectMoveConfirmDialog: React.FC<ProjectMoveConfirmDialogProps> = ({
  plan,
  open,
  busy,
  error,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  const homeDirectory = useDirectoryStore((state) => state.homeDirectory);

  if (!plan) return null;
  const projectName = plan.project.label?.trim() || formatDirectoryName(plan.project.path, homeDirectory);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
      <DialogContent className="max-w-md gap-4" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t('sessions.sidebar.projectFolders.moveConfirmTitle')}</DialogTitle>
          <DialogDescription>
            {t('sessions.sidebar.projectFolders.moveConfirmDescription', {
              projectName,
              sourceFolderName: plan.sourceFolder?.name ?? t('sessions.sidebar.projectFolders.deleteMoveToRoot'),
              targetFolderName: plan.targetFolder.name,
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <MovePathRow label={t('sessions.sidebar.projectFolders.moveConfirmBefore')} path={plan.beforePath} />
          <div className="flex justify-center py-0.5 text-muted-foreground">
            <Icon name="arrow-down" className="size-4" />
          </div>
          <MovePathRow label={t('sessions.sidebar.projectFolders.moveConfirmAfter')} path={plan.afterPath} emphasized />
        </div>
        {error ? (
          <p role="alert" className="typography-meta text-status-error">{error}</p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {t('sessions.sidebar.projectFolders.moveConfirmCancel')}
          </Button>
          <Button onClick={onConfirm} disabled={busy}>
            {busy
              ? t('sessions.sidebar.projectFolders.moveConfirmMoving')
              : t('sessions.sidebar.projectFolders.moveConfirmConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};