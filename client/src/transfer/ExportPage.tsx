import { useMemo, useState } from "preact/hooks";
import { downloadText } from "../app/Responsibility";
import { passphraseHint, Responsibility } from "../app/Responsibility";
import { useVault } from "../app/VaultContext";
import { VaultGate } from "../app/VaultGate";
import { Library } from "../bookmarks/library";
import { encryptWithPassphrase } from "../vault/crypto";
import { fromUtf8, utf8 } from "../vault/encoding";
import { countSensitive, exportTree, toBrowserHtml, withoutSensitive } from "./exporter";

export function ExportPage() {
  return (
    <VaultGate>
      <Exporter />
    </VaultGate>
  );
}

const stamp = () => new Date().toISOString().slice(0, 10);

function Exporter() {
  const vault = useVault();
  const library = useMemo(() => new Library(vault), [vault, vault.version]);
  const file = useMemo(() => exportTree(library), [library]);
  const sensitive = countSensitive(file);
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const hint = passphraseHint(passphrase);

  const encrypted = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    const data = await encryptWithPassphrase(passphrase, utf8(JSON.stringify(file)));
    downloadText(`MyBookmarks ${stamp()}.mybookmarks`, fromUtf8(data));
    setBusy(false);
    setPassphrase("");
    setConfirm("");
    setDone("Encrypted export saved. Keep its passphrase with your other passwords.");
  };

  const plain = (kind: "json" | "html") => {
    const content = includeSensitive ? file : withoutSensitive(file);
    if (kind === "json") {
      downloadText(`MyBookmarks ${stamp()} (NOT encrypted).json`, JSON.stringify(content, null, 2));
    } else {
      downloadText(`MyBookmarks ${stamp()} (browser).html`, toBrowserHtml(content, includeSensitive));
    }
    setDone("Plain export saved. Anyone who opens that file can read it.");
  };

  return (
    <div class="stack-lg">
      <h1>Export</h1>
      <p class="muted">
        {library.tabs.length} tabs, {library.placements.size} bookmarks{sensitive ? `, ${sensitive} marked sensitive` : ""}.
      </p>
      {done && <p class="notice success">{done}</p>}

      <section class="card stack">
        <h2>Encrypted export (recommended)</h2>
        <p>
          A <code>.mybookmarks</code> file locked with a passphrase you choose now. It can be different from your account passphrase.
          Import it here on any account.
        </p>
        <Responsibility compact />
        <form class="stack" onSubmit={encrypted}>
          <label>
            Export passphrase
            <input type="password" autoComplete="new-password" value={passphrase} onInput={(e) => setPassphrase(e.currentTarget.value)} />
          </label>
          <p class="small muted">{hint.text}</p>
          <label>
            Type it again
            <input type="password" autoComplete="new-password" value={confirm} onInput={(e) => setConfirm(e.currentTarget.value)} />
          </label>
          <div class="actions">
            <button type="submit" class="primary" disabled={busy || !hint.ok || passphrase !== confirm}>{busy ? "Encrypting…" : "Download encrypted export"}</button>
          </div>
        </form>
      </section>

      <section class="card stack">
        <h2>Plain export</h2>
        <div class="notice warning">
          <p>
            <strong>A plain export is not encrypted.</strong> Anyone who gets the file can read everything in it.
            {sensitive > 0
              ? ` ${sensitive} bookmark${sensitive === 1 ? " is" : "s are"} marked sensitive and ${includeSensitive ? "will be included, with hidden text readable" : "will be left out"}.`
              : " Nothing is marked sensitive, but notes that contain passwords and aren't marked will be readable."}
          </p>
        </div>
        {sensitive > 0 && (
          <label class="check">
            <input type="checkbox" checked={includeSensitive} onChange={(e) => setIncludeSensitive(e.currentTarget.checked)} />
            Include the {sensitive} sensitive bookmark{sensitive === 1 ? "" : "s"}
          </label>
        )}
        <div class="actions">
          <button type="button" onClick={() => plain("json")}>Download JSON</button>
          <button type="button" onClick={() => plain("html")}>Download browser bookmarks (HTML)</button>
        </div>
      </section>
    </div>
  );
}
