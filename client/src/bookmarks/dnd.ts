import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Node } from "./library";

export type Zone = "before" | "after" | "inside";

export interface DropTarget {
  collectionId: string;
  parentId: string;
  /** The item dropped next to (before/after), or null to drop at the end of parentId. */
  targetId: string | null;
  zone: Zone;
}

export interface DragContextValue {
  dragging: Node | null;
  target: DropTarget | null;
  start: (node: Node) => void;
  over: (event: DragEvent, target: DropTarget) => void;
  drop: (event: DragEvent) => void;
  end: () => void;
}

export const DragContext = createContext<DragContextValue | null>(null);

export function useDrag(): DragContextValue {
  return useContext(DragContext)!;
}

/** before/after on cards; on folder headers the middle half means "inside". */
export function zoneFor(event: DragEvent, element: HTMLElement, allowInside: boolean): Zone {
  const rect = element.getBoundingClientRect();
  const horizontal = element.dataset.layout === "row";
  const ratio = horizontal ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
  if (allowInside) {
    return ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside";
  }
  return ratio < 0.5 ? "before" : "after";
}

/** Scrolls the page while dragging near the top or bottom edge. */
export function autoScroll(event: DragEvent): void {
  const edge = 70;
  if (event.clientY < edge) {
    window.scrollBy(0, -Math.ceil((edge - event.clientY) / 4));
  } else if (event.clientY > window.innerHeight - edge) {
    window.scrollBy(0, Math.ceil((event.clientY - (window.innerHeight - edge)) / 4));
  }
}
