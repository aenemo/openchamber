import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDirectorySessionRelocator } from './directory-relocation.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const createRelocator = (options = {}) => createDirectorySessionRelocator({
  buildOpenCodeUrl: (targetPath, prefix) => `http://opencode.test${prefix}${targetPath}`,
  getOpenCodeAuthHeaders: () => ({ Authorization: 'Bearer test' }),
  directoryExists: async () => true,
  platform: 'linux',
  ...options,
});

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

const emptyResponse = () => new Response(null, { status: 204 });

describe('directory session relocation', () => {
  it('plans session moves across pages for every session inside the moved directory', async () => {
    const fetchMock = vi.fn(async (input) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe('/api/session');
      expect(url.searchParams.get('limit')).toBe('200');
      if (!url.searchParams.get('cursor')) {
        return jsonResponse({
          data: [
            { id: 'ses_root', location: { directory: '/repos/old/app' } },
            { id: 'ses_nested', time: { archived: 10 }, location: { directory: '/repos/old/app/packages/ui' } },
            { id: 'ses_sibling', location: { directory: '/repos/old/app-other' } },
            { id: 'ses_outside', location: { directory: '/repos/other/app' } },
          ],
          cursor: { next: 'page-2' },
        });
      }
      expect(url.searchParams.get('cursor')).toBe('page-2');
      return jsonResponse({
        data: [
          { id: 'ses_root', location: { directory: '/repos/old/app' } },
          { id: 'ses_deep', parentID: 'ses_root', location: { directory: '/repos/old/app/sub/dir' } },
        ],
        cursor: { next: null },
      });
    });
    globalThis.fetch = fetchMock;

    const planned = await createRelocator().plan({ oldPath: '/repos/old/app', newPath: '/repos/new/app' });

    expect(planned).toEqual([
      { id: 'ses_root', from: '/repos/old/app', to: '/repos/new/app' },
      { id: 'ses_nested', from: '/repos/old/app/packages/ui', to: '/repos/new/app/packages/ui' },
      { id: 'ses_deep', from: '/repos/old/app/sub/dir', to: '/repos/new/app/sub/dir' },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('compares Windows paths without case and keeps the relative path when planning', async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({
      data: [
        { id: 'ses_path_case', location: { directory: 'c:\\repos\\OLD\\App\\Sub' } },
        { id: 'ses_prefix', location: { directory: 'C:\\Repos\\Old\\App2' } },
      ],
      cursor: { next: null },
    }));

    const planned = await createRelocator({ platform: 'win32' })
      .plan({ oldPath: 'C:\\Repos\\Old\\App', newPath: 'C:\\Repos\\New\\App' });

    expect(planned).toEqual([
      { id: 'ses_path_case', from: 'c:\\repos\\OLD\\App\\Sub', to: 'C:\\Repos\\New\\App\\Sub' },
    ]);
  });

  it('moves planned sessions in order and stops at the first failure', async () => {
    const movedDirectories = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/session/ses_2/move') {
        return jsonResponse({ message: 'session is busy' }, 400);
      }
      movedDirectories.push([url.pathname, JSON.parse(init.body).directory]);
      return emptyResponse();
    });

    const result = await createRelocator().apply([
      { id: 'ses_1', from: '/repos/old/app/a', to: '/repos/new/app/a' },
      { id: 'ses_2', from: '/repos/old/app/b', to: '/repos/new/app/b' },
      { id: 'ses_3', from: '/repos/old/app/c', to: '/repos/new/app/c' },
    ]);

    expect(result.status).toBe('failed');
    expect(result.moved.map((entry) => entry.id)).toEqual(['ses_1']);
    expect(result.failed.id).toBe('ses_2');
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toContain('session is busy');
    expect(movedDirectories).toEqual([
      ['/api/session/ses_1/move', '/repos/new/app/a'],
    ]);
  });

  it('restores a session whose failed move had already landed at the new path', async () => {
    const calls = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/session/ses_2' && (!init || init.method === 'GET')) {
        calls.push(['get', url.pathname]);
        return jsonResponse({ data: { id: 'ses_2', location: { directory: '/repos/new/app/b' } } });
      }
      calls.push(['move', url.pathname, JSON.parse(init.body).directory]);
      return emptyResponse();
    });

    const result = await createRelocator().restore(
      [],
      { id: 'ses_2', from: '/repos/old/app/b', to: '/repos/new/app/b' },
    );

    expect(result).toEqual({ status: 'ok', failed: [] });
    expect(calls).toEqual([
      ['get', '/api/session/ses_2'],
      ['move', '/api/session/ses_2/move', '/repos/old/app/b'],
    ]);
  });

  it('leaves a session alone when its failed move never left the source directory', async () => {
    const calls = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input));
      calls.push([init?.method ?? 'GET', url.pathname]);
      if (url.pathname === '/api/session/ses_2') {
        return jsonResponse({ data: { id: 'ses_2', location: { directory: '/repos/old/app/b' } } });
      }
      return emptyResponse();
    });

    const result = await createRelocator().restore(
      [],
      { id: 'ses_2', from: '/repos/old/app/b', to: '/repos/new/app/b' },
    );

    expect(result).toEqual({ status: 'ok', failed: [] });
    expect(calls).toEqual([['GET', '/api/session/ses_2']]);
  });

  it('restores moved sessions in reverse and reports every session it could not restore', async () => {
    const restored = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input));
      const directory = JSON.parse(init.body).directory;
      restored.push([url.pathname, directory]);
      if (url.pathname === '/api/session/ses_1/move') {
        return jsonResponse({ message: 'restore refused' }, 400);
      }
      return emptyResponse();
    });

    const result = await createRelocator().restore([
      { id: 'ses_1', from: '/repos/old/app/a', to: '/repos/new/app/a' },
      { id: 'ses_2', from: '/repos/old/app/b', to: '/repos/new/app/b' },
      { id: 'ses_3', from: '/repos/old/app/c', to: '/repos/new/app/c' },
    ]);

    expect(result.status).toBe('failed');
    expect(result.failed.map((entry) => entry.id)).toEqual(['ses_1']);
    expect(result.error.message).toContain('restore refused');
    expect(restored).toEqual([
      ['/api/session/ses_3/move', '/repos/old/app/c'],
      ['/api/session/ses_2/move', '/repos/old/app/b'],
      ['/api/session/ses_1/move', '/repos/old/app/a'],
    ]);
  });

  it('skips a session whose nested directory no longer exists', async () => {
    const directoryExists = vi.fn(async (directory) => directory !== '/repos/old/app/gone');
    globalThis.fetch = vi.fn(async () => jsonResponse({
      data: [
        { id: 'ses_root', location: { directory: '/repos/old/app' } },
        { id: 'ses_live', location: { directory: '/repos/old/app/live' } },
        { id: 'ses_stale_a', location: { directory: '/repos/old/app/gone' } },
        { id: 'ses_stale_b', parentID: 'ses_root', location: { directory: '/repos/old/app/gone' } },
      ],
      cursor: { next: null },
    }));

    const planned = await createRelocator({ directoryExists })
      .plan({ oldPath: '/repos/old/app', newPath: '/repos/new/app' });

    expect(planned).toEqual([
      { id: 'ses_root', from: '/repos/old/app', to: '/repos/new/app' },
      { id: 'ses_live', from: '/repos/old/app/live', to: '/repos/new/app/live' },
    ]);
    expect(directoryExists.mock.calls.map(([directory]) => directory)).toEqual([
      '/repos/old/app/live',
      '/repos/old/app/gone',
    ]);
  });

  it('fails the plan when checking a nested session directory fails', async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({
      data: [{ id: 'ses_nested', location: { directory: '/repos/old/app/locked' } }],
      cursor: { next: null },
    }));
    const directoryExists = vi.fn(async () => {
      throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
    });

    const error = await createRelocator({ directoryExists })
      .plan({ oldPath: '/repos/old/app', newPath: '/repos/new/app' })
      .catch((failure) => failure);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain('Could not read project sessions:');
    expect(error.message).toContain('permission denied');
  });

  it('reports a list read failure without planning any session moves', async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({ message: 'listing unavailable' }, 400));

    const error = await createRelocator().plan({ oldPath: '/repos/old/app', newPath: '/repos/new/app' })
      .catch((failure) => failure);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain('Could not read project sessions:');
    expect(error.message).toContain('listing unavailable');
  });
});
