import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/lib/i18n';
import { normalizePath } from '@/lib/pathNormalization';
import { useProjectsStore } from '@/stores/useProjectsStore';

type TopLevelFolderCreateDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export const TopLevelFolderCreateDialog: React.FC<TopLevelFolderCreateDialogProps> = ({ open, onOpenChange }) => {
  const { t } = useI18n();
  const addProjectFolder = useProjectsStore((state) => state.addProjectFolder);
  const nameId = React.useId();
  const directoryId = React.useId();
  const directoryErrorId = React.useId();
  const [name, setName] = React.useState('');
  const [directory, setDirectory] = React.useState('');
  const [showValidation, setShowValidation] = React.useState(false);
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setName('');
      setDirectory('');
      setShowValidation(false);
    }
    onOpenChange(next);
  };

  const trimmedName = name.trim().slice(0, 80);
  const normalizedDirectory = normalizePath(directory);
  const directoryMissing = showValidation && !normalizedDirectory;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setShowValidation(true);
    if (!trimmedName || !normalizedDirectory) return;
    const folder = addProjectFolder(trimmedName, null, normalizedDirectory);
    if (!folder) return;
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="max-w-sm gap-5">
        <DialogHeader>
          <DialogTitle>{t('sessions.sidebar.folders.newTopLevelFolderTitle')}</DialogTitle>
          <DialogDescription>{t('sessions.sidebar.folders.newTopLevelFolderDirectoryHint')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={submit}>
          <div className="space-y-1.5">
            <label htmlFor={nameId} className="typography-ui-label text-foreground">
              {t('sessions.sidebar.folders.newTopLevelFolderNameLabel')}
            </label>
            <Input
              id={nameId}
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={directoryId} className="typography-ui-label text-foreground">
              {t('sessions.sidebar.folders.newTopLevelFolderDirectoryLabel')}
            </label>
            <Input
              id={directoryId}
              value={directory}
              placeholder={t('sessions.sidebar.folders.newTopLevelFolderDirectoryPlaceholder')}
              aria-invalid={directoryMissing || undefined}
              aria-describedby={directoryMissing ? directoryErrorId : undefined}
              onChange={(event) => setDirectory(event.target.value)}
            />
            {directoryMissing ? (
              <p id={directoryErrorId} className="typography-micro text-destructive">
                {t('sessions.sidebar.folders.newTopLevelFolderDirectoryRequired')}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="inline-flex h-8 items-center justify-center rounded-md border border-border px-3 typography-ui-label text-foreground hover:bg-interactive-hover/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('sessions.sidebar.folders.newTopLevelFolderCancel')}
            </button>
            <button
              type="submit"
              className="inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 typography-ui-label text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              {t('sessions.sidebar.folders.newTopLevelFolderCreate')}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
