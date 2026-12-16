import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

/**
 * A "⋯" drop-down built on <details>. It closes when an item is chosen (before the item's action runs,
 * so a print or a dialog never shows it still open), on a click or tap anywhere outside, and on Escape.
 */
export function Menu({ label, children }: { label: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (menu?.open && !(event.target instanceof Node && menu.contains(event.target))) {
        menu.open = false;
      }
    };
    const escape = (event: KeyboardEvent) => {
      const menu = ref.current;
      if (event.key === "Escape" && menu?.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <details class="menu" ref={ref}>
      <summary class="button" aria-label={label}>⋯</summary>
      <div
        class="menu-list"
        onClickCapture={(e) => {
          if ((e.target as HTMLElement).closest("button, a") && ref.current) {
            ref.current.open = false;
          }
        }}
      >
        {children}
      </div>
    </details>
  );
}
