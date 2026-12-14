import { useEffect, useState } from "preact/hooks";
import { fetchServerVersion } from "./api";

export function App() {
  const [serverVersion, setServerVersion] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    void fetchServerVersion().then(setServerVersion);
  }, []);

  return (
    <main class="placeholder">
      <h1>MyBookmarks</h1>
      <p>Your bookmarks, synced and encrypted. Coming soon.</p>
      <p class="status">
        {serverVersion === undefined && "Checking the server…"}
        {serverVersion === null && "Server offline"}
        {serverVersion && `Server version ${serverVersion}`}
      </p>
    </main>
  );
}
