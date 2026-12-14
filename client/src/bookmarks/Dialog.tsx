import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

/** A modal dialog. Esc or the × closes it; focus stays inside while it's open. */
export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) {
      dialog.showModal?.();
    }
    const cancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener("cancel", cancel);
    return () => dialog.removeEventListener("cancel", cancel);
  }, [onClose]);
  return (
    <dialog ref={ref} class={`dialog${wide ? " wide" : ""}`} aria-label={title}>
      <header class="dialog-head">
        <h2>{title}</h2>
        <button type="button" class="ghost icon" onClick={onClose} aria-label="Close">×</button>
      </header>
      <div class="dialog-body">{children}</div>
    </dialog>
  );
}
