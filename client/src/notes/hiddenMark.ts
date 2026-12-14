import { Mark, mergeAttributes } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    hidden: { toggleHidden: () => ReturnType };
  }
}

/** Hidden text in the Visual editor: shown blurred with a dashed border, stored as ||text||. */
export const Hidden = Mark.create({
  name: "hidden",
  excludes: "_",
  parseHTML: () => [{ tag: "span[data-hidden]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { "data-hidden": "", class: "hidden-edit" }), 0],
  addCommands() {
    return { toggleHidden: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addKeyboardShortcuts() {
    return { "Mod-Shift-h": () => this.editor.commands.toggleHidden() };
  },
});
