import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";

class Dots extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-hidden-mask";
    span.textContent = "||••••••||";
    span.title = "Hidden text. Put the cursor here to edit it.";
    return span;
  }
}

const PATTERN = /\|\|[^|\n](?:[^\n]*?[^|\n])?\|\|/g;

function build(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const selection = view.state.selection.main;
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to);
    for (const match of text.matchAll(PATTERN)) {
      const start = from + match.index;
      const end = start + match[0].length;
      // Only show the text while the cursor is inside it.
      if (selection.from <= end && selection.to >= start) {
        continue;
      }
      builder.add(start, end, Decoration.replace({ widget: new Dots() }));
    }
  }
  return builder.finish();
}

/** Masks ||hidden text|| in the Markdown tab unless the cursor is in it. */
export const maskHidden = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);
