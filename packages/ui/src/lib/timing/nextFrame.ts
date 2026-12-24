export const runOnNextFrame = (callback: () => void): (() => void) => {
  const frame = requestAnimationFrame(callback);
  return () => cancelAnimationFrame(frame);
};
