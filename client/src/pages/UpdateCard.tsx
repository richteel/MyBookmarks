import { useEffect, useState } from "preact/hooks";
import { request } from "../api";

interface UpdateStatus {
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  publishedAt: string | null;
  checkedAt: string | null;
  problem: string | null;
}

/** Shows the running version and whether a newer release is on GitHub. */
export function UpdateCard() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      {status && (
        <>
          <p>
            Running version <strong>{status.current}</strong>.{" "}
            {status.updateAvailable ? (
              <>
                Version <strong>{status.latest}</strong> is available
                {status.publishedAt && <> (released {new Date(status.publishedAt).toLocaleDateString()})</>}.{" "}
                {status.releaseUrl && (
                  <a href={status.releaseUrl} target="_blank" rel="noopener noreferrer">What's new</a>
                )}
              </>
            ) : status.latest ? (
              <>This is the latest release.</>
            ) : null}
          </p>
          {status.updateAvailable && (
            <p class="small muted">
              To update, set the image tag to <code>{status.latest}</code> in the rack's Ansible variables and run the playbook. Back up first.
            </p>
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
