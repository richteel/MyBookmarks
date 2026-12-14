import DOMPurify from "dompurify";
import { Marked, type TokenizerAndRendererExtension } from "marked";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";

/**
 * Notes are stored as Markdown. Hidden text (passwords and the like) is wrapped in ||double bars||
 * and becomes <span data-hidden> in HTML. These helpers convert both ways.
 */

const hidden: TokenizerAndRendererExtension = {
  name: "hidden",
  level: "inline",
  start: (src: string) => src.indexOf("||"),
  tokenizer(src: string) {
    const match = /^\|\|([^|\n](?:[^\n]*?[^|\n])?)\|\|/.exec(src);
    return match ? { type: "hidden", raw: match[0], text: match[1] } : undefined;
  },
  renderer(token) {
    return `<span data-hidden="">${escapeHtml(String(token.text))}</span>`;
  },
};

const marked = new Marked({ gfm: true, breaks: true, extensions: [hidden] });

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

let hooked = false;
function purify(html: string): string {
  if (!hooked) {
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A") {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
    });
    hooked = true;
  }
  return DOMPurify.sanitize(html, { ADD_ATTR: ["data-hidden", "target"], FORBID_TAGS: ["style", "img", "form", "input"] });
}

/** Markdown to safe HTML. Hidden text stays inside <span data-hidden>. */
export function markdownToHtml(markdown: string): string {
  return purify(marked.parse(markdown, { async: false }));
}

const turndown = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
turndown.use(gfm);
turndown.addRule("hidden", {
  filter: (node) =>
    node.nodeName === "SPAN" &&
    ((node as HTMLElement).hasAttribute("data-hidden") ||
      // The old app hid passwords with a hidden span.
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test((node as HTMLElement).getAttribute("style") ?? "") ||
      /\bhidden\b/i.test((node as HTMLElement).className)),
  replacement: (content) => (content.trim() ? `||${content.trim()}||` : ""),
});
turndown.addRule("emptyParagraph", {
  filter: (node) => node.nodeName === "P" && node.textContent?.trim() === "" && !node.querySelector("br,img"),
  replacement: () => "",
});

/** HTML (from the Visual editor or an old note) to Markdown. */
export function htmlToMarkdown(html: string): string {
  return turndown.turndown(html).replace(/\n{3,}/g, "\n\n").trim();
}

/** True when a string looks like HTML rather than plain text or Markdown. */
export function looksLikeHtml(text: string): boolean {
  return /<\/?(p|div|span|br|a|b|strong|i|em|ul|ol|li|table|tr|td|h[1-6]|pre|code)\b[^>]*>/i.test(text);
}

/** Plain text of a note, for search and previews. Hidden text is left out. */
export function noteToPlainText(markdown: string): string {
  return markdown
    .replace(/\|\|[^\n]*?\|\|/g, " ")
    .replace(/[#>*_`~|[\]()-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
