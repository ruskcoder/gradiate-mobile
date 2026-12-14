/** Lets the web app be installed and open offline. Needs HTTPS (or localhost). */
export function registerServiceWorker(): void {
  // Not in development: it would serve saved bundles instead of fresh ones.
  if (__DEV__ || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((e) => {
      console.warn('Service worker registration failed', e);
    });
  });
}

/** Colors the phone's status bar to match the app's current theme. */
export function setBrowserThemeColor(color: string): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
}
