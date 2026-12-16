/** The version of the app loaded in this window: VITE_APP_VERSION from the Docker build, else "dev". */
export const APP_VERSION: string = (import.meta.env.VITE_APP_VERSION as string | undefined) || "dev";

/** True when this isn't a release build, so its version can't be compared. */
export const isDevBuild = (version: string): boolean => version === "dev" || version.endsWith("-dev");

/** Compares versions like 1.2.3 and 1.2.3-beta.1 (a release beats its pre-releases). Same rules as the server. */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (text: string) => {
    const dash = text.indexOf("-");
    const numbers = (dash < 0 ? text : text.slice(0, dash)).split(".").map((n) => Number.parseInt(n, 10) || 0);
    return { numbers, pre: dash < 0 ? "" : text.slice(dash + 1) };
  };
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.numbers.length, b.numbers.length); i++) {
    const diff = (a.numbers[i] ?? 0) - (b.numbers[i] ?? 0);
    if (diff !== 0) {
      return diff > 0;
    }
  }
  if (a.pre === b.pre) {
    return false;
  }
  if (!a.pre || !b.pre) {
    return !a.pre;
  }
  return a.pre.localeCompare(b.pre, undefined, { numeric: true }) > 0;
}

export interface VersionSummary {
  /** The version loaded in this window. */
  loaded: string;
  /** The version the server runs, when this window has an older (or different) one. Offer to load it. */
  serverHasOther: string | null;
  /** True when the server's version is also the newest release. */
  serverIsLatest: boolean;
  /** A release newer than the server's, which needs the server updated. */
  newerRelease: string | null;
  /** This window, the server and GitHub all agree. */
  upToDate: boolean;
}

/** What the Admin page says about versions: the loaded one first, then what's newer. */
export function summarizeVersions(loaded: string, server: string, latest: string | null): VersionSummary {
  const differs = !isDevBuild(loaded) && loaded !== server;
  const newerRelease = latest && isNewer(latest, server) ? latest : null;
  const serverIsLatest = !!latest && !newerRelease;
  return {
    loaded: isDevBuild(loaded) ? server : loaded,
    serverHasOther: differs ? server : null,
    serverIsLatest,
    newerRelease,
    upToDate: !differs && serverIsLatest,
  };
}
