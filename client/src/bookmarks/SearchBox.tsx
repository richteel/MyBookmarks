import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Placement } from "../vault/model";
import type { Library } from "./library";
import { searchLibrary, type SearchHit } from "./search";

/** The search box (Ctrl+K). Searches every tab as you type; Enter or click jumps to the item. */
export function SearchBox({ library, onPick }: { library: Library; onPick: (placement: Placement) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<"relevance" | "lastVisited" | "mostVisited">("relevance");
  const hits: SearchHit[] = useMemo(() => (query.trim() ? searchLibrary(library, query, order) : []), [library, query, order]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (hit: SearchHit | undefined) => {
    if (!hit) {
      return;
    }
    setOpen(false);
    setQuery("");
    onPick(hit.placement);
  };

  return (
    <div class="search" onFocusOut={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <input
        ref={input}
        type="search"
        placeholder="Search or describe what you're looking for (Ctrl+K)"
        aria-label="Search bookmarks"
        value={query}
        onInput={(e) => {
          setQuery(e.currentTarget.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive(Math.min(active + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive(Math.max(active - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(hits[active]);
          } else if (e.key === "Escape") {
            setQuery("");
            setOpen(false);
          }
        }}
      />
      {open && query.trim() && (
        <div class="search-results" role="listbox">
          <div class="search-order small">
            Rank by{" "}
            {(["relevance", "lastVisited", "mostVisited"] as const).map((o) => (
              <button type="button" key={o} class={`link-button${order === o ? " active" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setOrder(o)}>
                {o === "relevance" ? "Relevance" : o === "lastVisited" ? "Last visited" : "Most visited"}
              </button>
            ))}
          </div>
          {hits.length === 0 && <p class="muted small pad">No matches.</p>}
          {hits.slice(0, 30).map((hit, i) => (
            <button type="button" key={hit.placement.id} role="option" aria-selected={i === active} class={`search-hit${i === active ? " active" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(hit)}>
              <span class="hit-title">{hit.title}</span>
              <span class="hit-path small muted">{hit.path}{hit.snippet ? ` · ${hit.snippet}` : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
