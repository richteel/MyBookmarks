import { useState } from "preact/hooks";
import { NoteView } from "../notes/NoteView";
import type { Placement } from "../vault/model";
import { useDrag, zoneFor } from "./dnd";
import { recordVisit, type Library } from "./library";

export interface CardActions {
  edit: (placement: Placement) => void;
  move: (placement: Placement) => void;
  remove: (placement: Placement) => void;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The plain letter shown when there's no favicon yet (Fetch page details gets the real icon). */
export function Monogram({ text }: { text: string }) {
  return (
    <span class="monogram" aria-hidden="true">
      {(text.match(/[a-z0-9]/i)?.[0] ?? "•").toUpperCase()}
    </span>
  );
}

export function Card({ placement, library, editing, actions, highlighted }: { placement: Placement; library: Library; editing: boolean; actions: CardActions; highlighted?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const drag = useDrag();
  const link = library.linkOf(placement);
  const title = placement.data.title || link?.data.fetchedTitle || (link ? hostOf(link.data.url) : "Untitled");
  const others = library.otherPlacements(placement);
  const target = drag.target;
  const dropClass = target?.targetId === placement.id && drag.dragging?.id !== placement.id ? ` drop-${target.zone}` : "";
  const canEdit = library.vault.canEdit(placement.collectionId);

  const open = (event: MouseEvent) => {
    if (editing) {
      event.preventDefault();
      actions.edit(placement);
      return;
    }
    if (link) {
      void recordVisit(library, link);
    }
  };

  return (
    <article
      id={`item-${placement.id}`}
      class={`bm-card${editing ? " editing" : ""}${dropClass}${drag.dragging?.id === placement.id ? " is-dragging" : ""}${highlighted ? " highlighted" : ""}`}
      draggable={editing && canEdit}
      onDragStart={(e) => {
        e.dataTransfer?.setData("text/plain", link?.data.url ?? title);
        e.dataTransfer!.effectAllowed = "move";
        drag.start(placement);
      }}
      onDragOver={(e) => {
        if (!drag.dragging) {
          return;
        }
        // Folders are shown after a folder's bookmarks, so a folder dropped on a card goes to the end of that list.
        drag.over(
          e,
          drag.dragging.type === "folder"
            ? { collectionId: placement.collectionId, parentId: placement.data.parentId, targetId: null, zone: "inside" }
            : { collectionId: placement.collectionId, parentId: placement.data.parentId, targetId: placement.id, zone: zoneFor(e, e.currentTarget, false) },
        );
      }}
      onDrop={drag.drop}
      onDragEnd={drag.end}
    >
      <div class="bm-main">
        {link?.data.favicon ? <img class="favicon" src={link.data.favicon} alt="" width={20} height={20} /> : <Monogram text={title} />}
        <div class="bm-text">
          {link ? (
            <>
              <a class="bm-title" href={link.data.url} target="_blank" rel="noopener noreferrer" onClick={open} title={`${title}\n${link.data.url}`}>
                {title}
              </a>
              <span class="bm-host">{hostOf(link.data.url)}</span>
            </>
          ) : (
            <span class="bm-title heading">{title}</span>
          )}
          {placement.data.shortNote && <p class="bm-short">{placement.data.shortNote}</p>}
          <div class="bm-meta">
            {placement.data.sensitive && <span class="pill sensitive" title="Marked sensitive">🔒 sensitive</span>}
            {others.length > 0 && (
              <span class="pill" title={`Also in: ${others.map((o) => library.pathOf(o.data.parentId)).join(", ")}`}>
                {others.length + 1} places
              </span>
            )}
            {placement.data.tags.map((t) => (
              <span key={t} class="pill tag">#{t}</span>
            ))}
            {link?.data.health === "dead" && <span class="pill warn" title="The site said this page doesn't exist (or its web address no longer exists) the last time it was checked.">broken link?</span>}
            {placement.data.note && (
              <button type="button" class="link-button more" aria-expanded={expanded} title={expanded ? "Hide the note" : "Show the note"} onClick={() => setExpanded(!expanded)}>
                {expanded ? "▾" : "▸"} Note
              </button>
            )}
          </div>
        </div>
        {link?.data.thumbnail && !editing && <img class="thumb" src={link.data.thumbnail} alt="" loading="lazy" />}
        {editing && canEdit && (
          <div class="bm-tools">
            <span class="drag-handle" title="Drag to move" aria-hidden="true">⠿</span>
            <button type="button" class="ghost icon" title="Edit" aria-label={`Edit ${title}`} onClick={() => actions.edit(placement)}>✎</button>
            <button type="button" class="ghost icon" title="Move to…" aria-label={`Move ${title}`} onClick={() => actions.move(placement)}>⇄</button>
            <button type="button" class="ghost icon" title="Delete" aria-label={`Delete ${title}`} onClick={() => actions.remove(placement)}>🗑</button>
          </div>
        )}
      </div>
      {expanded && placement.data.note && <NoteView markdown={placement.data.note} class="bm-note" />}
    </article>
  );
}
