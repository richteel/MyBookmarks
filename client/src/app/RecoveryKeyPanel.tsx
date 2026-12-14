import { useState } from "preact/hooks";
import { downloadText, recoverySheet } from "./Responsibility";

/** Shows a new recovery key and requires it to be saved (download or print) before continuing. */
export function RecoveryKeyPanel({ account, recoveryKey, onDone, doneLabel }: { account: string; recoveryKey: string; onDone: () => void; doneLabel: string }) {
  const [saved, setSaved] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const download = () => {
    downloadText("MyBookmarks recovery sheet.txt", recoverySheet(account, recoveryKey));
    setSaved(true);
  };
  const print = () => {
    window.print();
    setSaved(true);
  };

  return (
    <div class="stack-lg">
      <div class="recovery-sheet print-only-target">
        <p class="muted small">Recovery key for {account}</p>
        <p class="recovery-key mono">{recoveryKey}</p>
        <p class="small">
          Use it on the unlock screen if you forget your passphrase. Anyone with this key and your sign-in can read your bookmarks.
        </p>
      </div>
      <div class="actions no-print">
        <button type="button" onClick={download}>Download recovery sheet</button>
        <button type="button" onClick={print}>Print</button>
      </div>
      <label class="check no-print">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.currentTarget.checked)} />
        I understand my data cannot be recovered without my passphrase or recovery key, and keeping them safe is my responsibility.
      </label>
      {!saved && <p class="muted small no-print">Download or print the recovery sheet to continue.</p>}
      <div class="actions no-print">
        <button type="button" class="primary" disabled={!saved || !agreed} onClick={onDone}>{doneLabel}</button>
      </div>
    </div>
  );
}
