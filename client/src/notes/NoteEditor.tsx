import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown as markdownLanguage } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as cmPlaceholder } from "@codemirror/view";
import { Editor } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "preact/hooks";
import { Hidden } from "./hiddenMark";
import { htmlToMarkdown, markdownToHtml } from "./markdown";
import { maskHidden } from "./maskHidden";

type Mode = "visual" | "markdown";
const MODE_KEY = "mybookmarks.noteEditorMode";

export interface NoteEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  /** Ctrl+Enter: save the whole form. */
  onSubmit?: () => void;
  label?: string;
}

/** The detailed-note editor: a Visual tab and a Markdown tab, like WordPress. Stored as Markdown. */
export default function NoteEditor({ value, onChange, onSubmit, label = "Detailed note" }: NoteEditorProps) {
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) as Mode | null) ?? "visual");
  const latest = useRef(value);
  const submit = useRef(onSubmit);
  submit.current = onSubmit;

  const choose = (next: Mode) => {
    localStorage.setItem(MODE_KEY, next);
    setMode(next);
  };

  const change = (md: string) => {
    latest.current = md;
    onChange(md);
  };

  return (
    <div class="note-editor">
      <div class="note-editor-head">
        <span class="note-editor-label">{label}</span>
        <div class="segmented" role="tablist" aria-label="Editor">
          <button type="button" role="tab" aria-selected={mode === "visual"} onClick={() => choose("visual")}>Visual</button>
          <button type="button" role="tab" aria-selected={mode === "markdown"} onClick={() => choose("markdown")}>Markdown</button>
        </div>
      </div>
      {mode === "visual" ? (
        <VisualEditor initial={latest.current} onChange={change} onSubmit={() => submit.current?.()} />
      ) : (
        <MarkdownEditor initial={latest.current} onChange={change} onSubmit={() => submit.current?.()} />
      )}
      <p class="small muted">Ctrl+Enter saves. Select text and click Hide (Ctrl+Shift+H) for passwords and other secrets.</p>
    </div>
  );
}

function VisualEditor({ initial, onChange, onSubmit }: { initial: string; onChange: (md: string) => void; onSubmit: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const instance = new Editor({
      element: host.current!,
      extensions: [
        StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
        TableKit.configure({ table: { resizable: false } }),
        Hidden,
      ],
      content: markdownToHtml(initial),
      editorProps: {
        handleKeyDown: (_view, event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            onSubmit();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: e }) => onChange(htmlToMarkdown(e.getHTML())),
      onSelectionUpdate: () => force((n) => n + 1),
      onTransaction: () => force((n) => n + 1),
    });
    setEditor(instance);
    return () => instance.destroy();
    // The editor is created once; later changes come from the editor itself.
  }, []);

  const button = (label: string, title: string, active: boolean, run: () => void) => (
    <button type="button" class={`tool${active ? " active" : ""}`} title={title} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {label}
    </button>
  );

  const chain = () => editor!.chain().focus();
  const setLink = () => {
    const previous = editor!.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link address", previous ?? "https://");
    if (url === null) {
      return;
    }
    if (url === "") {
      chain().extendMarkRange("link").unsetLink().run();
    } else {
      chain().extendMarkRange("link").setLink({ href: url }).run();
    }
  };

  return (
    <div class="visual-editor">
      {editor && (
        <div class="toolbar" role="toolbar" aria-label="Formatting">
          {button("B", "Bold (Ctrl+B)", editor.isActive("bold"), () => chain().toggleBold().run())}
          {button("I", "Italic (Ctrl+I)", editor.isActive("italic"), () => chain().toggleItalic().run())}
          {button("H", "Heading", editor.isActive("heading"), () => chain().toggleHeading({ level: 3 }).run())}
          {button("• List", "Bulleted list", editor.isActive("bulletList"), () => chain().toggleBulletList().run())}
          {button("1. List", "Numbered list", editor.isActive("orderedList"), () => chain().toggleOrderedList().run())}
          {button("Link", "Link", editor.isActive("link"), setLink)}
          {button("Code", "Code", editor.isActive("code"), () => chain().toggleCode().run())}
          {button("Table", "Insert a table", editor.isActive("table"), () =>
            editor.isActive("table") ? chain().deleteTable().run() : chain().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run(),
          )}
          {button("🔒 Hide", "Hide the selected text (Ctrl+Shift+H)", editor.isActive("hidden"), () => chain().toggleHidden().run())}
        </div>
      )}
      <div ref={host} class="visual-surface" />
    </div>
  );
}

function MarkdownEditor({ initial, onChange, onSubmit }: { initial: string; onChange: (md: string) => void; onSubmit: () => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          history(),
          keymap.of([{ key: "Mod-Enter", run: () => (onSubmit(), true) }, ...defaultKeymap, ...historyKeymap]),
          markdownLanguage(),
          maskHidden,
          EditorView.lineWrapping,
          cmPlaceholder("Write in Markdown. Wrap secrets in ||double bars||."),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChange(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    return () => view.destroy();
  }, []);

  return <div ref={host} class="markdown-surface" />;
}
