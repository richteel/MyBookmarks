import { useMemo, useState } from "preact/hooks";
import { useVault } from "../app/VaultContext";
import { VaultGate } from "../app/VaultGate";
import { Library } from "../bookmarks/library";
import { decryptWithPassphrase, WrongKeyError } from "../vault/crypto";
import { fromUtf8 } from "../vault/encoding";
import { parseAny } from "./parsers";
import { applyImport, planImport, type ImportPlan, type ImportResult, type PlanEntry } from "./plan";
import type { Tree } from "./tree";

export function ImportPage() {
  return (
    <VaultGate>
      <Importer />
    </VaultGate>
  );
}

interface Loaded {
  name: string;
  modified: number;
  tree?: Tree;
  encrypted?: Uint8Array;
  error?: string;
}

function isEncrypted(text: string): boolean {
  return /^\s*\{\s*"format"\s*:\s*"mybookmarks-export"/.test(text);
}

function Importer() {
  const vault = useVault();
  const library = useMemo(() => new Library(vault), [vault, vault.version]);
  const [files, setFiles] = useState<Loaded[]>([]);
  const [passphrase, setPassphrase] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (list: FileList | null) => {
    setResult(null);
    setPlan(null);
    setError(null);
    const loaded: Loaded[] = [];
    for (const file of Array.from(list ?? [])) {
      const text = await file.text();
      try {
        if (isEncrypted(text)) {
          loaded.push({ name: file.name, modified: file.lastModified, encrypted: new TextEncoder().encode(text) });
        } else {
          loaded.push({ name: file.name, modified: file.lastModified, tree: parseAny(text, file.name) });
        }
      } catch (e) {
        loaded.push({ name: file.name, modified: file.lastModified, error: e instanceof Error ? e.message : String(e) });
      }
    }
    // Oldest first, so the newest file's notes win.
    loaded.sort((a, b) => a.modified - b.modified);
    setFiles(loaded);
  };

  const preview = async () => {
    setBusy(true);
    setError(null);
    try {
      const trees: Tree[] = [];
      for (const file of files) {
        if (file.tree) {
          trees.push(file.tree);
        } else if (file.encrypted) {
          const plain = await decryptWithPassphrase(passphrase, file.encrypted);
          trees.push(parseAny(fromUtf8(plain), file.name));
        }
      }
      const next = planImport(library, trees);
      setPlan(next);
      setChosen(new Set(next.entries.filter((e) => e.status !== "same").map((e) => e.key)));
    } catch (e) {
      setError(e instanceof WrongKeyError ? "That export passphrase isn't correct." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!plan) {
      return;
    }
    setBusy(true);
    try {
      setResult(await applyImport(vault, library, plan, chosen));
      setPlan(null);
      setFiles([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const needsPassphrase = files.some((f) => f.encrypted);
  const usable = files.filter((f) => f.tree || f.encrypted);

  return (
    <div class="stack-lg">
      <h1>Import</h1>
      <section class="card stack">
        <p>
          Choose one or more files: exports from the old bookmarks app (<code>bookmarks *.json</code>), a MyBookmarks export, or a
          browser's bookmarks file (HTML). You'll see what will change before anything is saved, and importing the same file twice
          adds nothing.
        </p>
        <input type="file" multiple accept=".json,.html,.htm,.mybookmarks" onChange={(e) => void pick(e.currentTarget.files)} aria-label="Files to import" />
        {files.length > 0 && (
          <ul class="small">
            {files.map((f) => (
              <li key={f.name}>
                {f.name} {f.error ? <span class="warn-text">: {f.error}</span> : f.encrypted ? <span class="muted">(encrypted)</span> : <span class="muted">({f.tree!.tabs.length} tabs)</span>}
              </li>
            ))}
          </ul>
        )}
        {needsPassphrase && (
          <label>
            Export passphrase
            <input type="password" value={passphrase} onInput={(e) => setPassphrase(e.currentTarget.value)} autoComplete="off" />
          </label>
        )}
        {error && <p class="notice error">{error}</p>}
        <div class="actions">
          <button type="button" class="primary" disabled={busy || usable.length === 0 || (needsPassphrase && !passphrase)} onClick={() => void preview()}>
            {busy && !plan ? "Reading…" : "Preview"}
          </button>
        </div>
      </section>

      {result && (
        <p class="notice success">
          Imported: {result.added} new bookmark{result.added === 1 ? "" : "s"}, {result.updated} updated, {result.folders} new folder{result.folders === 1 ? "" : "s"}, {result.tabs} new tab{result.tabs === 1 ? "" : "s"}.{" "}
          <a href="/">Open your bookmarks</a>
        </p>
      )}

      {plan && <Preview plan={plan} chosen={chosen} setChosen={setChosen} busy={busy} onImport={() => void run()} />}
    </div>
  );
}

function Preview({ plan, chosen, setChosen, busy, onImport }: { plan: ImportPlan; chosen: Set<string>; setChosen: (s: Set<string>) => void; busy: boolean; onImport: () => void }) {
  const groups: [string, PlanEntry[]][] = [
    ["New", plan.entries.filter((e) => e.status === "new")],
    ["Changed notes", plan.entries.filter((e) => e.status === "changed")],
  ];
  const same = plan.entries.filter((e) => e.status === "same").length;
  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(chosen);
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
    setChosen(next);
  };
  const count = [...chosen].filter((k) => plan.entries.find((e) => e.key === k)?.status !== "same").length;

  return (
    <section class="card stack">
      <h2>Preview</h2>
      <p class="muted">
        {groups[0]![1].length} new, {groups[1]![1].length} with changed notes, {same} already here (skipped). Untick anything you don't want.
      </p>
      {groups.map(([label, entries]) =>
        entries.length === 0 ? null : (
          <details key={label} open={entries.length < 200}>
            <summary>
              <strong>{label}</strong> ({entries.length}){" "}
              <button type="button" class="link-button" onClick={(e) => (e.preventDefault(), toggle(entries.map((x) => x.key), true))}>all</button>{" "}
              <button type="button" class="link-button" onClick={(e) => (e.preventDefault(), toggle(entries.map((x) => x.key), false))}>none</button>
            </summary>
            <table class="table import-table">
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.key}>
                    <td>
                      <input type="checkbox" checked={chosen.has(entry.key)} onChange={(e) => toggle([entry.key], e.currentTarget.checked)} aria-label={`Import ${entry.bookmark.title}`} />
                    </td>
                    <td>
                      <div>
                        <strong>{entry.bookmark.title || entry.bookmark.url}</strong>
                        {entry.bookmark.sensitive && <span class="pill sensitive"> 🔒 sensitive</span>}
                      </div>
                      <div class="small muted">{entry.path.join(" › ")}</div>
                      {entry.bookmark.url && <div class="small muted mono clip">{entry.bookmark.url}</div>}
                      {(entry.bookmark.shortNote || entry.bookmark.note) && (
                        <details class="small">
                          <summary>Note{entry.status === "changed" ? " (new version)" : ""}</summary>
                          {entry.bookmark.shortNote && <p>{entry.bookmark.shortNote}</p>}
                          {entry.bookmark.note && <pre class="note-preview">{entry.bookmark.note.replace(/\|\|[^\n]*?\|\|/g, "||••••••||")}</pre>}
                          {entry.status === "changed" && entry.existing && (
                            <>
                              <p class="muted">Currently:</p>
                              <pre class="note-preview">{[entry.existing.data.shortNote, entry.existing.data.note].filter(Boolean).join("\n").replace(/\|\|[^\n]*?\|\|/g, "||••••••||")}</pre>
                            </>
                          )}
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ),
      )}
      <div class="actions">
        <button type="button" class="primary" disabled={busy || count === 0} onClick={onImport}>
          {busy ? "Importing…" : `Import ${count} item${count === 1 ? "" : "s"}`}
        </button>
      </div>
    </section>
  );
}
