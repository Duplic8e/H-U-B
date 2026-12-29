/** How long the vault stays open while another app is in front, and while nothing is touched. */
export const AWAY_MS = 2 * 60_000;
export const IDLE_MS = 10 * 60_000;

/** Locks the vault when the phone is put down, and covers the screen while the app is in the background so no
 *  document shows in the app switcher. Times are compared on return too, because iPhones stop timers of apps in
 *  the background. */
export function autoLock(lock: () => void): () => void {
  let touched = Date.now();
  let left: number | null = null;
  const touch = () => { touched = Date.now(); };
  const check = () => {
    const now = Date.now();
    if (now - touched >= IDLE_MS || (left !== null && now - left >= AWAY_MS)) { touched = now; lock(); }
  };
  const onVisibility = () => {
    const hidden = document.visibilityState === 'hidden';
    if (hidden) left ??= Date.now();
    else { check(); left = null; }
    document.documentElement.classList.toggle('covered', hidden);
  };
  const timer = setInterval(check, 10_000);
  const events = ['pointerdown', 'keydown', 'touchmove', 'wheel'] as const;
  events.forEach((e) => window.addEventListener(e, touch, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    clearInterval(timer);
    events.forEach((e) => window.removeEventListener(e, touch, { capture: true }));
    document.removeEventListener('visibilitychange', onVisibility);
    document.documentElement.classList.remove('covered');
  };
}
