import { describe, expect, test } from 'bun:test';
import type { ProjectEntry } from '@/lib/api/types';
import { resolveProjectMovePlan } from './projectFolderMove';
import type { ProjectFolder } from './tree';

const folder = (id: string, name: string, parentId: string | null, directory?: string | null): ProjectFolder => ({
  id,
  name,
  parentId,
  directory: directory ?? null,
  createdAt: 1,
  updatedAt: 1,
});

const project = (id: string, path: string, folderId?: string | null): ProjectEntry => ({
  id,
  path,
  folderId: folderId ?? null,
});

describe('resolveProjectMovePlan', () => {
  test('produces a filesystem plan for an unfiled project moving into a folder under a top level with a directory', () => {
    const folders = [
      folder('t1', 'Top', null, '/repos/clients'),
      folder('c1', 'Child', 't1'),
    ];
    const projects = [project('p1', '/tmp/inbox/acme')];

    const plan = resolveProjectMovePlan(projects, folders, 'p1', 'c1');

    expect(plan).not.toBeNull();
    expect(plan?.afterPath).toBe('/repos/clients/acme');
    expect(plan?.beforePath).toBe('/tmp/inbox/acme');
    expect(plan?.sourceFolder).toBeNull();
    expect(plan?.sourceTop).toBeNull();
    expect(plan?.targetTop.id).toBe('t1');
  });

  test('returns null for a group-to-ungrouped move', () => {
    const folders = [
      folder('t1', 'Top', null, '/repos/clients'),
      folder('c1', 'Child', 't1'),
    ];
    const projects = [project('p1', '/repos/clients/acme', 'c1')];

    expect(resolveProjectMovePlan(projects, folders, 'p1', null)).toBeNull();
  });

  test('returns null for a move within the same top-level folder', () => {
    const folders = [
      folder('t1', 'Top', null, '/repos/clients'),
      folder('c1', 'Child', 't1'),
      folder('c2', 'Other child', 't1'),
    ];
    const projects = [project('p1', '/repos/clients/acme', 'c1')];

    expect(resolveProjectMovePlan(projects, folders, 'p1', 'c2')).toBeNull();
  });

  test('produces a filesystem plan for folder-to-folder moves across top-level directories', () => {
    const folders = [
      folder('t1', 'Top A', null, '/repos/a'),
      folder('c1', 'Child A', 't1'),
      folder('t2', 'Top B', null, '/repos/b'),
      folder('c2', 'Child B', 't2'),
    ];
    const projects = [project('p1', '/repos/a/acme', 'c1')];

    const plan = resolveProjectMovePlan(projects, folders, 'p1', 'c2');

    expect(plan).not.toBeNull();
    expect(plan?.beforePath).toBe('/repos/a/acme');
    expect(plan?.afterPath).toBe('/repos/b/acme');
    expect(plan?.sourceTop?.id).toBe('t1');
    expect(plan?.targetTop.id).toBe('t2');
  });

  test('returns null when an unfiled project targets a top level without a directory', () => {
    const folders = [folder('t1', 'Top', null)];
    const projects = [project('p1', '/tmp/inbox/acme')];

    expect(resolveProjectMovePlan(projects, folders, 'p1', 't1')).toBeNull();
  });

  test('returns null for folder-to-folder moves when neither top has a directory', () => {
    const folders = [
      folder('t1', 'Top A', null),
      folder('c1', 'Child A', 't1'),
      folder('t2', 'Top B', null),
      folder('c2', 'Child B', 't2'),
    ];
    const projects = [project('p1', '/tmp/acme', 'c1')];

    expect(resolveProjectMovePlan(projects, folders, 'p1', 'c2')).toBeNull();
  });

  test('resolves a nested target through its top-level directory', () => {
    const folders = [
      folder('t1', 'Top', null, '/repos/clients'),
      folder('m1', 'Mid', 't1'),
      folder('l1', 'Leaf', 'm1'),
    ];
    const projects = [project('p1', '/tmp/inbox/acme')];

    const plan = resolveProjectMovePlan(projects, folders, 'p1', 'l1');

    expect(plan).not.toBeNull();
    expect(plan?.targetTop.id).toBe('t1');
    expect(plan?.afterPath).toBe('/repos/clients/acme');
  });
});
