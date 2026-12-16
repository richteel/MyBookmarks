import type { FunctionComponent } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { NoteEditorProps } from "../notes/NoteEditor";
import { hasHiddenText, type Placement, type Tab } from "../vault/model";
import { Dialog } from "./Dialog";
import { existingPlaces, type Library, type PlacementInput } from "./library";

export interface PlacementDialogResult {
  input: PlacementInput;
  parentId: string;
  urlScope: "all" | "one";
  /** The tab it goes in (only differs from the dialog's collectionId when `tabs` was given). */
  collectionId: string;
  /** Set when "New tab…" was chosen: create this tab and save at its top level. */
  newTabName?: string;
}

const NEW_TAB = "new";

let editorModule: Promise<FunctionComponent<NoteEditorProps>> | null = null;
/** The notes editor is large, so it loads the first time it's needed. */
function loadNoteEditor() {
  editorModule ??= import("../notes/NoteEditor").then((m) => m.default);
  return editorModule;
}

export function LazyNoteEditor(props: NoteEditorProps) {
  const [Editor, setEditor] = useState<FunctionComponent<NoteEditorProps> | null>(null);
  useEffect(() => {
    void loadNoteEditor().then((c) => setEditor(() => c));
  }, []);
  return Editor ? <Editor {...props} /> : <p class="muted small">Loading editor…</p>;
}

/** Add or edit a bookmark. Enter saves in single-line fields; Ctrl+Enter saves from the note. */
export function PlacementDialog({
  library,
  collectionId,
  placement,
  initial,
  parentId: initialParent,
  onSave,
  onClose,
  onOpenExisting,
  tabs,
}: {
  library: Library;
  collectionId: string;
  placement?: Placement;
  initial?: Partial<PlacementInput>;
  parentId: string;
  onSave: (result: PlacementDialogResult) => Promise<void>;
  onClose: () => void;
  onOpenExisting?: (placement: Placement) => void;
  /** For a new bookmark: let it go in any of these tabs, or a new one ("Save in"). */
  tabs?: Tab[];
}) {
  const link = placement ? library.linkOf(placement) : undefined;
  const [url, setUrl] = useState(link?.data.url ?? initial?.url ?? "");
  const [title, setTitle] = useState(placement?.data.title ?? initial?.title ?? "");
  const [shortNote, setShortNote] = useState(placement?.data.shortNote ?? initial?.shortNote ?? "");
  const [note, setNote] = useState(placement?.data.note ?? initial?.note ?? "");
  const [tags, setTags] = useState((placement?.data.tags ?? initial?.tags ?? []).join(", "));
  const [sensitive, setSensitive] = useState(placement?.data.sensitive ?? initial?.sensitive ?? false);
  const [parentId, setParentId] = useState(placement?.data.parentId ?? initialParent);
  const [tabId, setTabId] = useState(tabs && tabs.length === 0 ? NEW_TAB : collectionId);
  const [newTabName, setNewTabName] = useState("");
  const [urlScope, setUrlScope] = useState<"all" | "one">("one");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hidden = hasHiddenText(note);

  const elsewhere = useMemo(() => existingPlaces(library, url, placement?.id), [library, url, placement?.id]);
  const urlChanged = !!link && url.trim() !== link.data.url;
  const sharingLink = placement ? library.otherPlacements(placement).filter((p) => p.collectionId === placement.collectionId) : [];
  const folders = useMemo(() => library.folderTree(collectionId), [library, collectionId]);
  const places = useMemo(() => tabs?.map((t) => ({ tab: t, folders: library.folderTree(t.id) })) ?? [], [library, tabs]);

  const save = async () => {
    if (!url.trim() && !title.trim()) {
      setError("Enter a web address or a title.");
      return;
    }
    if (tabId === NEW_TAB && !newTabName.trim()) {
      setError("Name the new tab.");
      return;
    }
    if (url.trim() && !/^[a-z][a-z0-9+.-]*:/i.test(url.trim())) {
      setUrl(`https://${url.trim()}`);
    }
    setBusy(true);
    try {
      await onSave({
        input: {
          url: url.trim() && !/^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? `https://${url.trim()}` : url.trim(),
          title,
          shortNote,
          note,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          sensitive: sensitive || hidden,
        },
        parentId: tabId === NEW_TAB ? "" : parentId,
        urlScope,
        collectionId: tabId === NEW_TAB ? "" : tabId,
        newTabName: tabId === NEW_TAB ? newTabName.trim() : undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog title={placement ? "Edit bookmark" : "Add bookmark"} onClose={onClose} wide>
      <form
        class="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          Web address
          <input type="text" inputMode="url" value={url} onInput={(e) => setUrl(e.currentTarget.value)} placeholder="https://…" autoFocus={!placement} />
        </label>
        {elsewhere.length > 0 && (
          <div class="notice small">
            Already saved in {elsewhere.map((p) => p.path).join(" and ")}.{" "}
            {onOpenExisting && elsewhere[0] && (
              <button type="button" class="link-button inline" onClick={() => onOpenExisting(elsewhere[0]!.placement)}>Open the existing one</button>
            )}
            {!placement && " Saving adds it here too; both share visits and page details."}
          </div>
        )}
        {urlChanged && sharingLink.length > 0 && (
          <fieldset class="choices compact">
            <legend class="small">This link is also in {sharingLink.length} other place{sharingLink.length > 1 ? "s" : ""}: {sharingLink.map((p) => library.pathOf(p.data.parentId)).join(", ")}.</legend>
            <label class="check"><input type="radio" name="scope" checked={urlScope === "all"} onChange={() => setUrlScope("all")} /> Change all</label>
            <label class="check"><input type="radio" name="scope" checked={urlScope === "one"} onChange={() => setUrlScope("one")} /> Only this one</label>
          </fieldset>
        )}
        <label>
          Title
          <input type="text" value={title} onInput={(e) => setTitle(e.currentTarget.value)} placeholder={link?.data.fetchedTitle ?? ""} autoFocus={!!placement} />
        </label>
        {tabs && (
          <label>
            Save in
            <select
              value={tabId === NEW_TAB ? NEW_TAB : `${tabId}|${parentId}`}
              onChange={(e) => {
                const value = e.currentTarget.value;
                if (value === NEW_TAB) {
                  setTabId(NEW_TAB);
                } else {
                  const [tab, parent] = value.split("|") as [string, string];
                  setTabId(tab);
                  setParentId(parent);
                }
              }}
            >
              {places.map(({ tab, folders: tabFolders }) => (
                <optgroup key={tab.id} label={tab.data.title}>
                  <option value={`${tab.id}|${tab.id}`}>{tab.data.title} (top level)</option>
                  {tabFolders.map(({ folder, depth }) => (
                    <option key={folder.id} value={`${tab.id}|${folder.id}`}>{"  ".repeat(depth + 1)}{folder.data.title}</option>
                  ))}
                </optgroup>
              ))}
              <option value={NEW_TAB}>＋ New tab…</option>
            </select>
          </label>
        )}
        {tabs && tabId === NEW_TAB && (
          <label>
            New tab name
            <input type="text" value={newTabName} onInput={(e) => setNewTabName(e.currentTarget.value)} autoFocus />
          </label>
        )}
        <label>
          Short note
          <input type="text" value={shortNote} onInput={(e) => setShortNote(e.currentTarget.value)} placeholder="One line, shown under the title" />
        </label>
        <LazyNoteEditor value={note} onChange={setNote} onSubmit={() => void save()} />
        <div class="inline-form">
          <label class="grow">
            Tags
            <input type="text" value={tags} onInput={(e) => setTags(e.currentTarget.value)} placeholder="Comma separated" />
          </label>
          {!tabs && (
            <label>
              Folder
              <select value={parentId} onChange={(e) => setParentId(e.currentTarget.value)}>
                <option value={collectionId}>{library.tab(collectionId)?.data.title ?? "Tab"} (top level)</option>
                {folders.map(({ folder, depth }) => (
                  <option key={folder.id} value={folder.id}>{"  ".repeat(depth + 1)}{folder.data.title}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label class="check">
          <input type="checkbox" checked={sensitive || hidden} disabled={hidden} onChange={(e) => setSensitive(e.currentTarget.checked)} />
          Sensitive {hidden ? "(it has hidden text)" : ""}: never sent for page details, left out of smart search, masked when printing, and counted in sharing warnings.
        </label>
        {error && <p class="notice error">{error}</p>}
        <div class="actions">
          <button type="submit" class="primary" disabled={busy}>{placement ? "Save" : "Add"}</button>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}
