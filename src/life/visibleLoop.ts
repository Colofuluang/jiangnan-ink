/** Own the single scene frame subscription; hidden time never becomes simulation time. */
export function createVisibleLoop(update: (dt: number) => void): () => void {
  let rafId = 0;
  let disposed = false;
  const isHidden = (): boolean => document.visibilityState === 'hidden';
  let lastTimestamp = window.performance.now();
  const frame = (now: number): void => {
    rafId = 0;
    if (disposed || isHidden()) return;
    const dt = Math.min(0.05, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    update(dt);
    if (!disposed && !rafId && !isHidden()) {
      rafId = window.requestAnimationFrame(frame);
    }
  };
  const visibilityChanged = (): void => {
    if (disposed) return;
    if (isHidden()) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId) {
      lastTimestamp = window.performance.now();
      rafId = window.requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', visibilityChanged);
  visibilityChanged();
  return () => {
    disposed = true;
    window.cancelAnimationFrame(rafId);
    rafId = 0;
    document.removeEventListener('visibilitychange', visibilityChanged);
  };
}
