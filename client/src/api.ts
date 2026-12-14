export interface VersionInfo {
  version: string;
}

/** Reads the running server's version. Returns null when the server can't be reached. */
export async function fetchServerVersion(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetchImpl("/api/version");
    if (!response.ok) {
      return null;
    }
    const info = (await response.json()) as VersionInfo;
    return info.version;
  } catch {
    return null;
  }
}
