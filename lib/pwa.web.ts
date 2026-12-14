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

/** Colors the phone's system bars, and whatever shows behind the app, to match its theme. */
export function setBrowserThemeColor(color: string, dark: boolean): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  document.documentElement.style.backgroundColor = color;

  // An installed Android app takes its navigation bar color from the manifest, not the
  // tag above. Chrome re-reads the manifest now and then and updates the installed app.
  const manifest = document.querySelector('link[rel="manifest"]');
  const href = dark ? '/manifest-dark.json' : '/manifest.json';
  if (manifest && manifest.getAttribute('href') !== href) manifest.setAttribute('href', href);
}
