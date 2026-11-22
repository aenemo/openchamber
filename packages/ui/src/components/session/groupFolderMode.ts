import { normalizePath } from '@/lib/pathNormalization';
import type { DirectoryRequestMode } from '@/lib/sessionEvents';

const WINDOWS_DRIVE_ROOT = /^[A-Za-z]:\/?$/u;
const UNC_SHARE_ROOT = /^\/\/[^/]+\/[^/]+\/?$/u;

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

type GroupFolderSubmitResolution =
  | { status: 'ready'; name: string; directory: string; createDirectory: boolean }
  | { status: 'invalid'; reason: 'name' | 'directory' };

export const resolveGroupFolderSubmit = (
  rawName: string,
  rawTargetPath: string,
  createDirectory: boolean,
): GroupFolderSubmitResolution => {
  const directory = normalizePath(rawTargetPath);
  if (!directory) return { status: 'invalid', reason: 'directory' };
  const name = rawName.trim().slice(0, 80);
  if (!name) return { status: 'invalid', reason: 'name' };
  return { status: 'ready', name, directory, createDirectory };
};