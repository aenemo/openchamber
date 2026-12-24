import { useEffect } from 'react';
import { runOnNextFrame } from '@/lib/timing/nextFrame';

export const useDroppableMeasurementRefresh = (
  revision: string | null,
  active: boolean,
  measure: () => void,
): void => {
  useEffect(() => {
    if (!active) return;
    return runOnNextFrame(measure);
  }, [active, measure, revision]);
};
