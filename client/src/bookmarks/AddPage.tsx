import { useEffect, useMemo, useState } from "preact/hooks";
import { useVault } from "../app/VaultContext";
import { VaultGate } from "../app/VaultGate";
import { addPlacement, Library } from "./library";
import { glimpseFromParams } from "./metadata";
import { PlacementDialog } from "./PlacementDialog";

const LAST_TAB = "mybookmarks.captureTab";

/**
 * Where the bookmarklet and the browser extension send you: /add#url=…&title=…
 * The part after # never reaches the server or its logs.
 */
export function AddPage() {
  return (
    <VaultGate>
      <Capture />
    </VaultGate>
  );
}

function Capture() {
  const vault = useVault();
  const library = useMemo(() => new Library(vault), [vault, vault.version]);
  const params = useMemo(() => new URLSearchParams(location.hash.slice(1)), []);
  const url = params.get("url") ?? "";
  const title = params.get("title") ?? "";
  // Summary and pictures the extension read from the page. Dropped from the address bar once read.
  const glimpse = useMemo(() => glimpseFromParams(params), [params]);
  useEffect(() => {
    if (glimpse) {
      history.replaceState(null, "", `${location.pathname}#${new URLSearchParams({ url, title })}`);
    }
  }, [glimpse, url, title]);
  const editable = library.tabs.filter((t) => vault.canEdit(t.id));
  const [tabId, setTabId] = useState(() => {
    const last = localStorage.getItem(LAST_TAB);
    return editable.find((t) => t.id === last)?.id ?? editable[0]?.id ?? "";
  });
  const [open, setOpen] = useState(true);
  const [saved, setSaved] = useState(false);

  if (editable.length === 0) {
    return <p class="card">Create a tab first, then try again. <a href="/">Open your bookmarks</a></p>;
  }
  if (saved) {
    return (
      <section class="card narrow stack">
        <h1>Saved</h1>
        <p>You can close this window.</p>
        <div class="actions">
          <button type="button" class="primary" onClick={() => window.close()}>Close</button>
          <a class="button" href="/">Open your bookmarks</a>
        </div>
      </section>
    );
  }

  return (
    <section class="card narrow stack">
      <h1>Save a bookmark</h1>
      <p class="clip small muted mono">{url || "No address was passed in."}</p>
      {glimpse && (
        <div class="glimpse small">
          {glimpse.image && <img src={glimpse.image} alt="" class="glimpse-image" />}
          <p class="muted">
            {glimpse.description ?? "The page's icon"} <span class="glimpse-note">(read from the page, saved with the bookmark)</span>
          </p>
        </div>
      )}
      <label>
        Tab
        <select
          value={tabId}
          onChange={(e) => {
            setTabId(e.currentTarget.value);
            setOpen(true);
          }}
        >
          {editable.map((t) => (
            <option key={t.id} value={t.id}>{t.data.title}</option>
          ))}
        </select>
      </label>
      <div class="actions">
        <button type="button" class="primary" onClick={() => setOpen(true)}>Continue</button>
      </div>
      {open && tabId && (
        <PlacementDialog
          key={tabId}
          library={library}
          collectionId={tabId}
          parentId={tabId}
          initial={{ url, title }}
          onClose={() => setOpen(false)}
          onSave={async ({ input, parentId }) => {
            const id = await addPlacement(library, tabId, parentId, input);
            localStorage.setItem(LAST_TAB, tabId);
            await vault.sync();
            setSaved(true);
            // Details read from the page beat asking the server, which never sees the address then.
            void import("./metadata")
              .then(async (m) => {
                if (!(glimpse && (await m.applyGlimpse(vault, tabId, id, glimpse)))) {
                  await m.fetchDetailsFor(vault, tabId, id);
                }
              })
              .catch(() => undefined);
          }}
        />
      )}
    </section>
  );
}

/** The bookmarklet: drag it to the bookmarks bar; it opens /add with the current page. */
export function bookmarkletHref(origin = location.origin): string {
  const code = `(function(){window.open('${origin}/add#url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'mybookmarks','width=760,height=820')})()`;
  return `javascript:${code}`;
}
