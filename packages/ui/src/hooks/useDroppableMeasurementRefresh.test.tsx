import { describe, expect, mock, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHookTestDom } from '@/components/session/sidebar/test-utils/testDom';
import { useDroppableMeasurementRefresh } from './useDroppableMeasurementRefresh';

type RefreshHarnessProps = {
  revision: string | null;
  active: boolean;
  measure: () => void;
};

function RefreshHarness({ revision, active, measure }: RefreshHarnessProps) {
  useDroppableMeasurementRefresh(revision, active, measure);
  return null;
}

describe('useDroppableMeasurementRefresh', () => {
  test('measures droppable rects on the next frame after a fold moves the rows while dragging', async () => {
    const dom = installHookTestDom();
    const measure = mock(() => undefined);
    const originalRequest = globalThis.requestAnimationFrame;
    const originalCancel = globalThis.cancelAnimationFrame;
    const frames = new Map<number, FrameRequestCallback>();
    let nextFrame = 1;
    globalThis.requestAnimationFrame = (callback) => {
      const id = nextFrame++;
      frames.set(id, callback);
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
    const root = createRoot(dom.container);
    let mounted = true;
    const render = async (revision: string | null, active: boolean) => {
      await act(async () => root.render(<RefreshHarness revision={revision} active={active} measure={measure} />));
    };
    const flushFrames = async () => {
      const callbacks = [...frames.values()];
      frames.clear();
      await act(async () => {
        for (const callback of callbacks) callback(0);
      });
    };

    try {
      await render(null, false);
      expect(frames.size).toBe(0);
      expect(measure).not.toHaveBeenCalled();

      await render(null, true);
      expect(frames.size).toBe(1);
      await flushFrames();
      expect(measure).toHaveBeenCalledTimes(1);

      await render('project', true);
      expect(frames.size).toBe(1);
      await flushFrames();
      expect(measure).toHaveBeenCalledTimes(2);

      await render('project', true);
      expect(frames.size).toBe(0);
      expect(measure).toHaveBeenCalledTimes(2);

      await render('section', true);
      expect(frames.size).toBe(1);
      await act(async () => root.unmount());
      mounted = false;
      expect(frames.size).toBe(0);
    } finally {
      if (mounted) await act(async () => root.unmount());
      globalThis.requestAnimationFrame = originalRequest;
      globalThis.cancelAnimationFrame = originalCancel;
      dom.restore();
    }
  });
});
