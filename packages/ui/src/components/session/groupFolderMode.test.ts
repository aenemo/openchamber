import { describe, expect, test } from 'bun:test';
import {
  defaultGroupFolderName,
  directoryRequestModeOf,
  groupFolderConflictOf,
  groupFolderDirectoryConflict,
  groupFolderNameConflict,
  resolveGroupFolderSubmit,
} from './groupFolderMode';

describe('directoryRequestModeOf', () => {
  test('recognizes the group-folder mode and defaults everything else to add-project', () => {
    expect(directoryRequestModeOf('group-folder')).toBe('group-folder');
    expect(directoryRequestModeOf('add-project')).toBe('add-project');
    expect(directoryRequestModeOf(undefined)).toBe('add-project');
    expect(directoryRequestModeOf(null)).toBe('add-project');
    expect(directoryRequestModeOf('other')).toBe('add-project');
  });
});

describe('defaultGroupFolderName', () => {
  test('takes the last segment of a directory path', () => {
    expect(defaultGroupFolderName('/Users/me/projects/client-a')).toBe('client-a');
    expect(defaultGroupFolderName('/Users/me/projects/client-a/')).toBe('client-a');
    expect(defaultGroupFolderName('C:/work/client-b')).toBe('client-b');
    expect(defaultGroupFolderName('C:\\work\\client-b\\')).toBe('client-b');
  });

  test('leaves filesystem roots without a name', () => {
    expect(defaultGroupFolderName('')).toBe('');
    expect(defaultGroupFolderName('   ')).toBe('');
    expect(defaultGroupFolderName('/')).toBe('');
    expect(defaultGroupFolderName('C:')).toBe('');
    expect(defaultGroupFolderName('C:/')).toBe('');
    expect(defaultGroupFolderName('//server/share')).toBe('');
  });

  test('keeps a share name out of a deeper UNC path', () => {
    expect(defaultGroupFolderName('//server/share/client-c')).toBe('client-c');
  });
});

const topLevelFolder = {
  name: 'Clients',
  parentId: null,
  directory: '/Users/me/Clients/',
};

const nestedFolder = {
  name: 'Infra',
  parentId: 'clients',
  directory: '/Users/me/infra',
};

const unfiledProject = { label: 'Acme', path: '/work/acme', folderId: null };
const leafNamedProject = { path: 'C:\\work\\Beta\\', folderId: null };
const folderedProject = { label: 'Hidden', path: '/work/hidden', folderId: 'clients' };

describe('groupFolderDirectoryConflict', () => {
  test('matches only top-level folders by normalized directory', () => {
    expect(groupFolderDirectoryConflict('/Users/me/clients', [topLevelFolder])).toBe(true);
    expect(groupFolderDirectoryConflict('/Users/me/clients/other', [topLevelFolder])).toBe(false);
    expect(groupFolderDirectoryConflict('/Users/me/infra', [nestedFolder])).toBe(false);
    expect(groupFolderDirectoryConflict('/Users/me/infra', [topLevelFolder])).toBe(false);
    expect(groupFolderDirectoryConflict('C:\\Users\\me\\CLIENTS\\', [{
      name: 'Windows client',
      parentId: null,
      directory: 'C:/Users/me/clients',
    }])).toBe(true);
  });
});

describe('groupFolderNameConflict', () => {
  test('matches top-level folder names case-insensitively after trimming', () => {
    expect(groupFolderNameConflict('  clients  ', [topLevelFolder], [])).toBe(true);
    expect(groupFolderNameConflict('CLIENTS', [topLevelFolder], [])).toBe(true);
    expect(groupFolderNameConflict('Infra', [nestedFolder], [])).toBe(false);
  });

  test('matches an unfiled project label or its last path segment', () => {
    expect(groupFolderNameConflict('acme', [], [unfiledProject])).toBe(true);
    expect(groupFolderNameConflict('Beta', [], [leafNamedProject])).toBe(true);
    expect(groupFolderNameConflict('Hidden', [], [folderedProject])).toBe(false);
  });

  test('ignores blank names', () => {
    expect(groupFolderNameConflict('   ', [topLevelFolder], [unfiledProject])).toBe(false);
  });
});

describe('groupFolderConflictOf', () => {
  test('reports a directory clash before a name clash', () => {
    expect(groupFolderConflictOf('/Users/me/clients', [topLevelFolder], [unfiledProject])).toBe('directory');
  });

  test('reports a name clash from a folder or an unfiled project', () => {
    expect(groupFolderConflictOf('/Users/me/elsewhere/clients', [topLevelFolder], [])).toBe('name');
    expect(groupFolderConflictOf('/Users/me/acme', [], [unfiledProject])).toBe('name');
    expect(groupFolderConflictOf('/Users/me/new-client', [topLevelFolder], [unfiledProject])).toBe(null);
  });

  test('leaves roots without a name to the invalid path check', () => {
    expect(groupFolderConflictOf('/', [topLevelFolder], [unfiledProject])).toBe(null);
  });
});

describe('resolveGroupFolderSubmit', () => {
  test('derives the name from the target leaf and normalizes the directory', () => {
    expect(resolveGroupFolderSubmit('/Users/me/clients/client-a/')).toEqual({
      status: 'ready',
      name: 'client-a',
      directory: '/Users/me/clients/client-a',
    });
  });

  test('rejects a target without a usable leaf name', () => {
    expect(resolveGroupFolderSubmit('/')).toEqual({ status: 'invalid', reason: 'name' });
    expect(resolveGroupFolderSubmit('C:/')).toEqual({ status: 'invalid', reason: 'name' });
  });

  test('rejects an empty directory', () => {
    expect(resolveGroupFolderSubmit('   ')).toEqual({ status: 'invalid', reason: 'directory' });
  });

  test('reports name and directory conflicts', () => {
    expect(resolveGroupFolderSubmit('/Users/me/clients', [topLevelFolder], [])).toEqual({
      status: 'conflict',
      reason: 'directory',
    });
    expect(resolveGroupFolderSubmit('/Users/me/acme', [], [unfiledProject])).toEqual({
      status: 'conflict',
      reason: 'name',
    });
  });
});