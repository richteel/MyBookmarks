/**
 * Notices when the server was updated while this page is open. Every API response carries the server's
 * version; the first one seen is remembered, and a different one later means a new version was installed.
 * The app syncs every few minutes, so an open window hears about an update soon after it happens.
 */
let seen: string | null = null;
const listeners = new Set<() => void>();

export function noteServerVersion(version: string | null): void {
  if (!version) {
    return;
  }
  if (seen === null) {
    seen = version;
    return;
  }
  if (version !== seen) {
    seen = version;
    for (const listener of listeners) {
      listener();
    }
  }
}

/** Calls `listener` each time the server reports a different version. Returns a function that stops it. */
export function onServerVersionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** For tests: forget the version seen so far. */
export function resetServerVersion(): void {
  seen = null;
}
