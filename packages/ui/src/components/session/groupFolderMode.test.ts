import { describe, expect, test } from 'bun:test';
import { defaultGroupFolderName, directoryRequestModeOf, resolveGroupFolderSubmit } from './groupFolderMode';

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

describe('resolveGroupFolderSubmit', () => {
  test('returns the trimmed name, normalized directory, and creation flag', () => {
    expect(resolveGroupFolderSubmit('  Client A  ', '/Users/me/clients/client-a/', true)).toEqual({
      status: 'ready',
      name: 'Client A',
      directory: '/Users/me/clients/client-a',
      createDirectory: true,
    });
  });

  test('caps the name at eighty characters', () => {
    const longName = 'x'.repeat(120);
    const resolution = resolveGroupFolderSubmit(longName, '/Users/me/client-a', false);
    expect(resolution.status).toBe('ready');
    if (resolution.status !== 'ready') return;
    expect(resolution.name.length).toBe(80);
    expect(resolution.createDirectory).toBe(false);
  });

  test('rejects a whitespace-only name', () => {
    expect(resolveGroupFolderSubmit('   ', '/Users/me/client-a', false)).toEqual({ status: 'invalid', reason: 'name' });
  });

  test('rejects an empty directory', () => {
    expect(resolveGroupFolderSubmit('Client A', '   ', false)).toEqual({ status: 'invalid', reason: 'directory' });
  });
});