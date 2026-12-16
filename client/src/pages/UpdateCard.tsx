import { useEffect, useState } from "preact/hooks";
import { request } from "../api";
import { loadLatestVersion } from "../app/loadLatest";
import { APP_VERSION, summarizeVersions } from "../version";

interface UpdateStatus {
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  publishedAt: string | null;
  checkedAt: string | null;
  problem: string | null;
}

/** Shows the version loaded in this window, and whether the server or GitHub has a newer one. */
export function UpdateCard() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Compared with the version loaded in this window, which can be older than the server's
  // until the page loads the new one.
  const summary = status ? summarizeVersions(APP_VERSION, status.current, status.latest) : null;
  const load = () => {
    setLoading(true);
    void loadLatestVersion();
  };

  const check = async (refresh: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await request<UpdateStatus>("GET", `/api/admin/update${refresh ? "?refresh=true" : ""}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void check(false);
  }, []);

  return (
    <section class="card stack">
      <h2>Updates</h2>
      {status && summary && (
        <>
          <p>
            Running version <strong>{summary.loaded}</strong>.{" "}
            {summary.upToDate && <>This is the latest release.</>}
            {summary.serverHasOther &&
              (summary.serverIsLatest ? (
                <>The latest version is <strong>{summary.serverHasOther}</strong>.</>
              ) : (
                <>The server has version <strong>{summary.serverHasOther}</strong>.</>
              ))}
          </p>
          {summary.serverHasOther && (
            <div class="actions">
              <button type="button" class="primary" disabled={loading} onClick={load}>
                {loading ? "Loading…" : `Load version ${summary.serverHasOther}`}
              </button>
              <span class="small muted">Finish anything you're editing first: the page reloads.</span>
            </div>
          )}
          {summary.newerRelease && (
            <>
              <p>
                Version <strong>{summary.newerRelease}</strong> is available
                {status.publishedAt && <> (released {new Date(status.publishedAt).toLocaleDateString()})</>}, but the server is on{" "}
                <strong>{status.current}</strong>.{" "}
                {status.releaseUrl && (
                  <a href={status.releaseUrl} target="_blank" rel="noopener noreferrer">What's new</a>
                )}
              </p>
              <p class="small muted">
                To update the server, install the new image (on the rack, run the MyBookmarks playbook). Back up first.
              </p>
            </>
          )}
          {status.problem && <p class="small muted">{status.problem}</p>}
          {status.checkedAt && <p class="small muted">Checked {new Date(status.checkedAt).toLocaleString()}.</p>}
        </>
      )}
      {error && <p class="notice error">{error}</p>}
      <div class="actions">
        <button type="button" disabled={busy} onClick={() => void check(true)}>{busy ? "Checking…" : "Check now"}</button>
      </div>
    </section>
  );
}
