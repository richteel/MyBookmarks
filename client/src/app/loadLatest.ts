/** How long to wait for a newer version to download, then to take over, before reloading anyway. */
const INSTALL_WAIT_MS = 15000;
const TAKEOVER_WAIT_MS = 3000;

function waitFor(condition: () => boolean, target: EventTarget, event: string, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (condition()) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      target.removeEventListener(event, check);
      resolve();
    };
    const check = () => condition() && done();
    const timer = setTimeout(done, ms);
    target.addEventListener(event, check);
  });
}

/**
 * Loads the version the server has now: downloads it if the service worker hasn't yet, lets it take
 * over, and reloads the page. Without a service worker it's just a reload.
 */
export async function loadLatestVersion(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (registration) {
    await registration.update().catch(() => undefined);
    const installing = registration.installing;
    if (installing) {
      await waitFor(() => installing.state !== "installing", installing, "statechange", INSTALL_WAIT_MS);
    }
    const waiting = registration.waiting;
    if (waiting) {
      const controllerChanged = waitFor(() => false, navigator.serviceWorker, "controllerchange", TAKEOVER_WAIT_MS);
      waiting.postMessage({ type: "SKIP_WAITING" });
      await controllerChanged;
    }
  }
  window.location.reload();
}
