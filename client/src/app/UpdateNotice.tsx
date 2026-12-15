import { useRegisterSW } from "virtual:pwa-register/preact";
import { onServerVersionChange } from "../serverVersion";

/** How often an open window looks for a newer version on its own. */
const CHECK_EVERY_MS = 15 * 60 * 1000;
/** Focus and visibility checks closer together than this are skipped. */
const MIN_GAP_MS = 60 * 1000;
/** How long Reload waits for the new version to take over before reloading the page itself. */
const RELOAD_FALLBACK_MS = 3000;

/**
 * Registers the service worker and offers a reload when a newer version has been downloaded.
 * The new version waits until the user chooses, so an open page never switches code underneath
 * itself (for example while a note is being edited).
 */
export function UpdateNotice() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) {
        return;
      }
      // An installed app can stay open for days, so look for updates often, not only on load:
      // when the server reports a new version, when the window comes back into view or gets focus,
      // and every 15 minutes.
      let last = Date.now();
      const check = (force = false) => {
        if (!force && Date.now() - last < MIN_GAP_MS) {
          return;
        }
        if (navigator.onLine && registration.installing == null) {
          last = Date.now();
          void registration.update().catch(() => undefined);
        }
      };
      setInterval(() => check(true), CHECK_EVERY_MS);
      onServerVersionChange(() => check(true));
      window.addEventListener("focus", () => check());
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          check();
        }
      });
    },
  });

  const reload = () => {
    void updateServiceWorker();
    // The page reloads once the new version takes control. A page no worker controls (for example
    // after Shift+Reload) never sees that, so reload anyway if nothing happened.
    setTimeout(() => window.location.reload(), RELOAD_FALLBACK_MS);
  };

  if (!needRefresh) {
    return null;
  }
  return (
    <div class="update-bar no-print" role="status">
      <span>A new version of MyBookmarks is ready. Finish what you're editing, then reload to use it.</span>
      <button type="button" class="primary" onClick={reload}>Reload</button>
      <button type="button" class="link-button" onClick={() => setNeedRefresh(false)}>Later</button>
    </div>
  );
}
