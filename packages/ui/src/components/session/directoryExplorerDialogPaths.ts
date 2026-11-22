import type { KeyboardEvent } from 'react';
import { opencodeClient } from '@/lib/opencode/client';
import { runtimeFetch } from '@/lib/runtime-fetch';
import { trimTrailingSeparators } from './directoryExplorerStart';

export const normalizeSeparators = (value: string): string => value.replace(/\\/g, '/');

export const hasTrailingPathSeparator = (value: string): boolean => value.endsWith('/');

export const ensureBrowseDirectoryPath = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed || hasTrailingPathSeparator(trimmed)) return trimmed;
  return `${trimmed}/`;
};

const getLastPathSeparatorIndex = (value: string): number => value.lastIndexOf('/');

export const getBrowseDirectoryPath = (value: string): string => {
  if (hasTrailingPathSeparator(value)) return value;
  const lastSeparator = getLastPathSeparatorIndex(value);
  if (lastSeparator < 0) return value;
  return value.slice(0, lastSeparator + 1);
};

export const getBrowseLeafPathSegment = (value: string): string => {
  const lastSeparator = getLastPathSeparatorIndex(value);
  return value.slice(lastSeparator + 1);
};

export const lastPathSegment = (value: string): string => {
  const trimmed = trimTrailingSeparators(value);
  return trimmed.slice(getLastPathSeparatorIndex(trimmed) + 1) || trimmed;
};

export const appendBrowsePathSegment = (currentPath: string, segment: string): string => (
  `${getBrowseDirectoryPath(currentPath)}${segment}/`
);

export const normalizeDirectoryPath = (path: string | null | undefined): string | null => {
  if (!path) return null;
  const normalized = trimTrailingSeparators(normalizeSeparators(path.trim()));
  if (!normalized) return null;
  return normalized.toLowerCase();
};

export const displayPathToAbsolutePath = (value: string, homeDirectory: string): string => {
  const trimmed = value.trim();
  if (trimmed === '~') return homeDirectory;
  if (trimmed.startsWith('~/')) {
    const rest = trimmed.slice(1);
    return rest.startsWith('//') ? rest.slice(1) : `${homeDirectory}${rest}`;
  }
  return trimmed;
};

export const cloneDirectoryName = (remoteUrl: string): string => {
  const withoutQuery = remoteUrl.trim().split(/[?#]/, 1)[0] ?? '';
  const name = withoutQuery.match(/([^/:]+?)(?:\.git)?\/?$/)?.[1]?.trim() ?? '';
  return name === '.' || name === '..' ? '' : name;
};

export const isPrimaryModifierPressed = (event: KeyboardEvent<HTMLInputElement>): boolean => {
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
};

export const focusPathInput = (input: HTMLInputElement | null): void => {
  if (!input) return;
  input.focus({ preventScroll: true });
  const valueLength = input.value.length;
  input.setSelectionRange(valueLength, valueLength);
  input.scrollLeft = input.scrollWidth;
};

export const resolveFreshFilesystemHome = async (): Promise<string | null> => {
  const response = await runtimeFetch('/api/fs/home', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  }).catch(() => null);
  if (response?.ok) {
    const data = await response.json().catch(() => null);
    if (data && typeof data.home === 'string' && data.home.trim().length > 0) {
      return normalizeSeparators(data.home.trim());
    }
  }

  return opencodeClient.getFilesystemHome().catch(() => null);
};