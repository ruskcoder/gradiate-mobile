import { router } from 'expo-router';

/**
 * Makes the browser's back button (or back gesture) behave like the app's own.
 *
 * Left alone, the router answers browser back by resetting to a saved snapshot of
 * its state. That remounts the screen underneath (reloading its data) and doesn't
 * count as a "pop", so nothing slides back. Here we undo the browser's step and
 * then either leave the focused text field or do a real `router.back()`, which
 * moves the browser history itself.
 */
export function installBrowserBack(): void {
  if (typeof window === 'undefined') return;
  const w = window as Window & { __browserBackInstalled?: boolean };
  // Fast refresh re-runs this module; patching history twice would break it.
  if (w.__browserBackInstalled) return;
  w.__browserBackInstalled = true;

  const { history } = window;
  // The router tags every entry with an id. Remembering each one's position is how
  // we tell back from forward.
  const positions = new Map<string, number>();
  let position = 0;
  let afterUndo: (() => void) | null = null;
  // Set while a `history.go` made by the router itself is in flight.
  let routerMoving = false;
  let routerMovingTimer: ReturnType<typeof setTimeout> | undefined;

  const pushState = history.pushState.bind(history);
  const replaceState = history.replaceState.bind(history);
  const go = history.go.bind(history);

  history.pushState = (state, title, url) => {
    pushState(state, title, url);
    position += 1;
    if (state?.id) positions.set(state.id, position);
  };
  history.replaceState = (state, title, url) => {
    replaceState(state, title, url);
    if (state?.id) positions.set(state.id, position);
  };
  history.go = (delta) => {
    routerMoving = true;
    // `popstate` never fires if there was nowhere to go.
    clearTimeout(routerMovingTimer);
    routerMovingTimer = setTimeout(() => (routerMoving = false), 300);
    go(delta);
  };

  // Installed before the router mounts, so this listener runs before the router's.
  window.addEventListener('popstate', (event) => {
    const target = positions.get(event.state?.id);

    const onUndone = afterUndo;
    afterUndo = null;
    if (onUndone && target === position) {
      event.stopImmediatePropagation();
      onUndone();
      return;
    }

    const isUserBack = !routerMoving && target === position - 1;
    routerMoving = false;

    if (isUserBack) {
      const field = focusedTextField();
      if (field || router.canGoBack()) {
        event.stopImmediatePropagation();
        afterUndo = () => (field ? field.blur() : router.back());
        go(1);
        return;
      }
    }

    // Anything else (forward, a jump of several pages, an entry from before a
    // reload) is the router's to handle.
    if (target === undefined) positions.clear();
    position = target ?? 0;
  });
}

function focusedTextField(): HTMLElement | null {
  const el = document.activeElement;
  return el instanceof HTMLElement &&
    el.matches('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]')
    ? el
    : null;
}
