import { useMemo, useState } from "preact/hooks";
import { useVault } from "../app/VaultContext";
import { VaultGate } from "../app/VaultGate";
import type { Placement } from "../vault/model";
import { Library, titleOf, trashNode } from "./library";

export function DuplicatesPage() {
  return (
    <VaultGate>
      <Duplicates />
    </VaultGate>
  );
}

interface Group {
  url: string;
  placements: Placement[];
}

/** Bookmarks of the same page (ignoring http/https, www., trailing slash and tracking parameters). */
export function findDuplicates(library: Library): Group[] {
  const groups: Group[] = [];
  for (const [url, placements] of library.byUrl) {
    if (placements.length > 1) {
      groups.push({ url, placements });
    }
  }
  return groups.sort((a, b) => b.placements.length - a.placements.length || a.url.localeCompare(b.url));
}

const same = (a: Placement, b: Placement) =>
  a.data.parentId === b.data.parentId && a.data.note.trim() === b.data.note.trim() && a.data.shortNote.trim() === b.data.shortNote.trim();

function Duplicates() {
  const vault = useVault();
  const library = useMemo(() => new Library(vault), [vault, vault.version]);
  const groups = useMemo(() => findDuplicates(library), [library]);
  const [message, setMessage] = useState<string | null>(null);

  // Exact copies: same folder, same notes. Safe to remove all but one.
  const exactExtras = groups.flatMap((g) => g.placements.filter((p, i) => g.placements.slice(0, i).some((q) => same(p, q))));

  const removeExact = async () => {
    for (const p of exactExtras) {
      await trashNode(library, p);
    }
    setMessage(`Moved ${exactExtras.length} exact cop${exactExtras.length === 1 ? "y" : "ies"} to the trash.`);
  };

  return (
    <div class="stack-lg">
      <h1>Duplicates</h1>
      <p class="muted">
        Pages saved more than once, matching http and https, with or without <code>www.</code>, a trailing slash or tracking
        parameters. Keeping a page in several folders is fine: they share visits and page details. Deleted items go to the trash.
      </p>
      {message && <p class="notice success">{message}</p>}
      {exactExtras.length > 0 && (
        <div class="notice">
          {exactExtras.length} exact cop{exactExtras.length === 1 ? "y is" : "ies are"} in the same folder with the same notes.{" "}
          <button type="button" class="link-button inline" onClick={() => void removeExact()}>Remove the extra copies</button>
        </div>
      )}
      {groups.length === 0 ? (
        <p class="card">No duplicates found.</p>
      ) : (
        groups.map((group) => (
          <section class="card stack" key={group.url}>
            <h2 class="clip">{titleOf(group.placements[0]!, library)}</h2>
            <p class="small muted mono clip">{library.linkOf(group.placements[0]!)?.data.url}</p>
            <table class="table">
              <tbody>
                {group.placements.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div>{library.pathOf(p.data.parentId)}</div>
                      <div class="small muted">
                        {p.data.title !== titleOf(group.placements[0]!, library) && <>Title: {p.data.title} · </>}
                        {p.data.shortNote || (p.data.note ? "Has a detailed note" : "No notes")}
                        {library.linkOf(p)?.data.url !== library.linkOf(group.placements[0]!)?.data.url && <> · {library.linkOf(p)?.data.url}</>}
                      </div>
                    </td>
                    <td class="actions-cell">
                      <button type="button" disabled={!vault.canEdit(p.collectionId)} onClick={() => void trashNode(library, p).then(() => setMessage(`Deleted the copy in ${library.pathOf(p.data.parentId)}.`))}>
                        Delete this one
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}
    </div>
  );
}
