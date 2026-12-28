import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { type Editor } from "@tiptap/react";
import {
  Type,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Bold,
  Italic,
  Quote,
  Code,
  Minus,
} from "lucide-react";

interface SlashCommandItem {
  id: string;
  title: string;
  hint: string;
  group: "Blocks" | "Style";
  keywords: string[];
  icon: React.ComponentType<{ className?: string }>;
  action: (editor: Editor) => void;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "paragraph",
    title: "Text",
    hint: "",
    group: "Blocks",
    keywords: ["p", "text", "paragraph", "normal"],
    icon: Type,
    action: (editor) => editor.chain().focus().setParagraph().run(),
  },
  {
    id: "h1",
    title: "Heading 1",
    hint: "#",
    group: "Blocks",
    keywords: ["h1", "heading", "title", "big"],
    icon: Heading1,
    action: (editor) =>
      editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: "h2",
    title: "Heading 2",
    hint: "##",
    group: "Blocks",
    keywords: ["h2", "heading", "subtitle"],
    icon: Heading2,
    action: (editor) =>
      editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: "h3",
    title: "Heading 3",
    hint: "###",
    group: "Blocks",
    keywords: ["h3", "heading", "subheading"],
    icon: Heading3,
    action: (editor) =>
      editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: "bullet-list",
    title: "Bullet list",
    hint: "-",
    group: "Blocks",
    keywords: ["ul", "bullet", "list", "points"],
    icon: List,
    action: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: "ordered-list",
    title: "Numbered list",
    hint: "1.",
    group: "Blocks",
    keywords: ["ol", "number", "ordered", "list"],
    icon: ListOrdered,
    action: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "quote",
    title: "Quote",
    hint: ">",
    group: "Blocks",
    keywords: ["q", "quote", "blockquote"],
    icon: Quote,
    action: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "code-block",
    title: "Code block",
    hint: "```",
    group: "Blocks",
    keywords: ["code", "pre", "snippet"],
    icon: Code,
    action: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: "divider",
    title: "Divider",
    hint: "---",
    group: "Blocks",
    keywords: ["hr", "divider", "line", "rule"],
    icon: Minus,
    action: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
  {
    id: "bold",
    title: "Bold",
    hint: "**text**",
    group: "Style",
    keywords: ["b", "bold", "strong"],
    icon: Bold,
    action: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    id: "italic",
    title: "Italic",
    hint: "*text*",
    group: "Style",
    keywords: ["i", "italic", "em"],
    icon: Italic,
    action: (editor) => editor.chain().focus().toggleItalic().run(),
  },
];

interface SlashState {
  open: boolean;
  query: string;
  range: { from: number; to: number };
  top: number;
  left: number;
}

const CLOSED_STATE: SlashState = {
  open: false,
  query: "",
  range: { from: 0, to: 0 },
  top: 0,
  left: 0,
};

interface SlashCommandMenuProps {
  editor: Editor | null;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
}

export function SlashCommandMenu({ editor, wrapperRef }: SlashCommandMenuProps) {
  const [state, setState] = useState<SlashState>(CLOSED_STATE);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const dismissedRangeRef = useRef<string | null>(null);
  const stateRef = useRef<SlashState>(CLOSED_STATE);
  const selectedIndexRef = useRef(0);

  stateRef.current = state;
  selectedIndexRef.current = selectedIndex;

  const filtered = useMemo(() => {
    const q = state.query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q)),
    );
  }, [state.query]);

  const filteredRef = useRef<SlashCommandItem[]>(filtered);
  filteredRef.current = filtered;

  useEffect(() => {
    setSelectedIndex(0);
  }, [state.query]);

  const executeItem = useCallback(
    (item: SlashCommandItem) => {
      if (!editor) return;
      const { from, to } = stateRef.current.range;
      dismissedRangeRef.current = null;
      setState(CLOSED_STATE);
      editor.chain().focus().deleteRange({ from, to }).run();
      item.action(editor);
    },
    [editor],
  );

  useEffect(() => {
    if (!editor || !wrapperRef.current) return;

    const updateMenu = () => {
      const { selection } = editor.state;
      if (!selection.empty || !editor.isFocused) {
        if (stateRef.current.open) setState(CLOSED_STATE);
        return;
      }

      const { $from } = selection;
      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        undefined,
        "\ufffc",
      );
      const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);

      if (!match) {
        dismissedRangeRef.current = null;
        if (stateRef.current.open) setState(CLOSED_STATE);
        return;
      }

      const query = match[1] || "";
      const from = selection.from - (query.length + 1);
      const to = selection.from;
      const rangeKey = `${from}:${textBefore}`;

      if (dismissedRangeRef.current === rangeKey) {
        return;
      }

      try {
        const coords = editor.view.coordsAtPos(selection.from);
        const wrapperRect = wrapperRef.current?.getBoundingClientRect();
        if (!wrapperRect) return;

        const left = Math.max(
          0,
          Math.min(
            coords.left - wrapperRect.left,
            Math.max(0, wrapperRect.width - 224),
          ),
        );
        const top = coords.bottom - wrapperRect.top + 6;

        setState({ open: true, query, range: { from, to }, top, left });
      } catch {
        setState(CLOSED_STATE);
      }
    };

    const handleBlur = () => {
      window.setTimeout(() => {
        if (!editor.isFocused) setState(CLOSED_STATE);
      }, 120);
    };

    editor.on("update", updateMenu);
    editor.on("selectionUpdate", updateMenu);
    editor.on("blur", handleBlur);

    return () => {
      editor.off("update", updateMenu);
      editor.off("selectionUpdate", updateMenu);
      editor.off("blur", handleBlur);
    };
  }, [editor, wrapperRef]);

  useEffect(() => {
    if (!editor) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!stateRef.current.open) return;
      const items = filteredRef.current;

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        const { $from } = editor.state.selection;
        const textBefore = $from.parent.textBetween(
          0,
          $from.parentOffset,
          undefined,
          "\ufffc",
        );
        dismissedRangeRef.current = `${stateRef.current.range.from}:${textBefore}`;
        setState(CLOSED_STATE);
        return;
      }

      if (items.length === 0) return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) => (prev + 1) % items.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        const item = items[selectedIndexRef.current] || items[0];
        if (item) executeItem(item);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [editor, executeItem]);

  if (!state.open || filtered.length === 0) return null;

  return (
    <div
      role="listbox"
      className="absolute z-50 w-56 max-h-64 overflow-y-auto scrollbar-none rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-white/95 dark:bg-[#121214]/95 backdrop-blur-md shadow-lg py-1"
      style={{ top: state.top, left: state.left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {filtered.map((item, idx) => {
        const Icon = item.icon;
        const isSelected = idx === selectedIndex;
        const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
        const showDivider = prevGroup && prevGroup !== item.group;

        return (
          <div key={item.id}>
            {showDivider && (
              <div className="my-1 border-t border-zinc-200/70 dark:border-zinc-800/80" />
            )}
            <button
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => executeItem(item)}
              className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 text-[13px] transition-colors cursor-pointer border-0 ${
                isSelected
                  ? "bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-zinc-50"
                  : "bg-transparent text-zinc-700 dark:text-zinc-300"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                <span className="truncate font-normal">{item.title}</span>
              </span>
              {item.hint && (
                <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0">
                  {item.hint}
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
