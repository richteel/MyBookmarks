import { useEffect, useMemo, useRef } from "preact/hooks";
import { markdownToHtml } from "./markdown";

const REVEAL_MS = 30_000;

/**
 * Shows a note. Hidden text is replaced by •••••• with buttons to reveal it for 30 seconds or to
 * copy it without showing it. The secret itself isn't put in the page until it's revealed.
 */
export function NoteView({ markdown, class: className = "" }: { markdown: string; class?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const { html, secrets } = useMemo(() => {
    const doc = new DOMParser().parseFromString(markdownToHtml(markdown), "text/html");
    const found: string[] = [];
    doc.querySelectorAll("span[data-hidden]").forEach((span) => {
      const index = found.push(span.textContent ?? "") - 1;
      const wrap = doc.createElement("span");
      wrap.className = "secret";
      wrap.innerHTML =
        `<span class="secret-text" data-secret="${index}">••••••</span>` +
        `<button type="button" class="secret-button" data-reveal="${index}" title="Show for 30 seconds" aria-label="Show hidden text">👁</button>` +
        `<button type="button" class="secret-button" data-copy="${index}" title="Copy without showing" aria-label="Copy hidden text">📋</button>`;
      span.replaceWith(wrap);
    });
    return { html: doc.body.innerHTML, secrets: found };
  }, [markdown]);

  useEffect(() => {
    const element = host.current;
    if (!element) {
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const onClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement).closest("button");
      if (!target) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const reveal = target.dataset.reveal;
      const copy = target.dataset.copy;
      if (reveal !== undefined) {
        const text = element.querySelector<HTMLElement>(`[data-secret="${reveal}"]`);
        if (!text) {
          return;
        }
        if (text.dataset.shown) {
          text.textContent = "••••••";
          delete text.dataset.shown;
          return;
        }
        text.textContent = secrets[Number(reveal)] ?? "";
        text.dataset.shown = "1";
        timers.push(
          setTimeout(() => {
            text.textContent = "••••••";
            delete text.dataset.shown;
          }, REVEAL_MS),
        );
      } else if (copy !== undefined) {
        void navigator.clipboard.writeText(secrets[Number(copy)] ?? "").then(() => {
          target.textContent = "✓";
          timers.push(setTimeout(() => (target.textContent = "📋"), 1500));
        });
      }
    };
    element.addEventListener("click", onClick);
    return () => {
      element.removeEventListener("click", onClick);
      timers.forEach(clearTimeout);
    };
  }, [secrets]);

  return <div ref={host} class={`note-view ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
