import { useState, useEffect, memo } from "react";
import { type Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Undo,
  Redo,
  Minus,
  Plus,
  ChevronDown,
  Copy,
  Download,
  Type,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  SquareSlash,
  Code,
  Moon,
  Sun,
  Trash2,
  MoreHorizontal,
  FilePlus2,
  Maximize2,
  Minimize2,
  Check,
  History,
  Lock,
  Unlock,
  Eye,
  Pencil,
} from "lucide-react";
import { Toolbar, type ToolbarItem } from "./kokonutui/toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
} from "./ui/dropdown-menu";

export type LineSpacingMode = "compact" | "normal" | "relaxed";

interface EditorToolbarProps {
  editor: Editor | null;
  fontSize: number;
  setFontSize: React.Dispatch<React.SetStateAction<number>>;
  onNewPost: () => void;
  onDeletePost?: () => void;
  spellcheck: boolean;
  onToggleSpellcheck: () => void;
  lineSpacing: LineSpacingMode;
  onCycleLineSpacing: () => void;
  isZen: boolean;
  onToggleZen: () => void;
  onDownloadMarkdown: () => void;
  isPreview: boolean;
  onTogglePreview: () => void;
  isLocked: boolean;
  onToggleLock: () => void;
  onOpenHistory?: () => void;
}

export const EditorToolbar = memo(function EditorToolbar({
  editor,
  fontSize,
  setFontSize,
  onNewPost,
  onDeletePost,
  spellcheck,
  onToggleSpellcheck,
  lineSpacing,
  onCycleLineSpacing,
  isZen,
  onToggleZen,
  onDownloadMarkdown,
  isPreview,
  onTogglePreview,
  isLocked,
  onToggleLock,
  onOpenHistory,
}: EditorToolbarProps) {
  const [isDark, setIsDark] = useState(true);
  const [isFormatOpen, setIsFormatOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  };

  if (!editor) return null;

  const spacingLabel =
    lineSpacing === "compact"
      ? "Compact"
      : lineSpacing === "normal"
        ? "Normal"
        : "Relaxed";

  const toolbarItems: ToolbarItem[] = [
    {
      id: "bold",
      title: "Bold",
      icon: Bold,
      onClick: () => editor.chain().focus().toggleBold().run(),
    },
    {
      id: "italic",
      title: "Italic",
      icon: Italic,
      onClick: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      id: "format",
      title: "Format",
      icon: Type,
      customElement: (
        <DropdownMenu open={isFormatOpen} onOpenChange={setIsFormatOpen}>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                title="Text style"
                className="relative flex items-center gap-1 rounded-full px-2.5 py-2 font-medium text-xs text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100 transition-colors cursor-pointer outline-none select-none"
              />
            }
          >
            <Type className="size-4 shrink-0" />
            <ChevronDown className="size-3 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-52 bg-[#111113] border-zinc-800 shadow-xl text-zinc-100 rounded-xl p-1.5"
            align="center"
            sideOffset={12}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-zinc-500 font-medium text-[11px] px-2 py-1">
                Style
              </DropdownMenuLabel>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() => editor.chain().focus().setParagraph().run()}
              >
                <Type className="size-3.5 mr-2 opacity-70" /> Text
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() =>
                  editor.chain().focus().toggleHeading({ level: 1 }).run()
                }
              >
                <Heading1 className="size-3.5 mr-2 opacity-70" /> Heading 1
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() =>
                  editor.chain().focus().toggleHeading({ level: 2 }).run()
                }
              >
                <Heading2 className="size-3.5 mr-2 opacity-70" /> Heading 2
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() =>
                  editor.chain().focus().toggleHeading({ level: 3 }).run()
                }
              >
                <Heading3 className="size-3.5 mr-2 opacity-70" /> Heading 3
              </DropdownMenuItem>
            </DropdownMenuGroup>

            <DropdownMenuSeparator className="bg-zinc-800/60 mx-1" />

            <DropdownMenuGroup>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
              >
                <List className="size-3.5 mr-2 opacity-70" /> Bullet List
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() =>
                  editor.chain().focus().toggleOrderedList().run()
                }
              >
                <ListOrdered className="size-3.5 mr-2 opacity-70" /> Numbered List
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
              >
                <Quote className="size-3.5 mr-2 opacity-70" /> Quote
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              >
                <Code className="size-3.5 mr-2 opacity-70" /> Code Block
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer text-xs focus:bg-zinc-800 focus:text-zinc-50"
                onClick={() =>
                  editor.chain().focus().setHorizontalRule().run()
                }
              >
                <SquareSlash className="size-3.5 mr-2 opacity-70" /> Divider
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
    {
      id: "new-post",
      title: "New note",
      icon: FilePlus2,
      onClick: onNewPost,
    },
    {
      id: "zen-mode",
      title: isZen ? "Exit focus" : "Focus",
      icon: isZen ? Minimize2 : Maximize2,
      onClick: onToggleZen,
    },
    {
      id: "more",
      title: "More",
      icon: MoreHorizontal,
      customElement: (
        <DropdownMenu open={isMoreOpen} onOpenChange={setIsMoreOpen}>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                title="Editor options"
                className="relative flex items-center rounded-full px-2.5 py-2 text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100 transition-colors cursor-pointer outline-none select-none"
              />
            }
          >
            <MoreHorizontal className="size-4 shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-56 bg-[#111113] border-zinc-800 shadow-xl text-zinc-100 rounded-xl p-1.5"
            align="center"
            sideOffset={12}
          >
            {/* Font size inline stepper */}
            <div className="flex items-center justify-between px-2 py-1.5 text-[13px]">
              <span className="text-zinc-200">Text size</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFontSize((p) => Math.max(12, p - 1))}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                  aria-label="Decrease text size"
                >
                  <Minus className="size-3" />
                </button>
                <span className="font-mono text-[11px] text-zinc-300 w-7 text-center">
                  {fontSize}
                </span>
                <button
                  type="button"
                  onClick={() => setFontSize((p) => Math.min(24, p + 1))}
                  className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                  aria-label="Increase text size"
                >
                  <Plus className="size-3" />
                </button>
              </div>
            </div>

            <DropdownMenuItem
              className="cursor-pointer text-[13px] justify-between focus:bg-zinc-800 focus:text-zinc-50"
              onSelect={(e) => {
                e.preventDefault();
                onCycleLineSpacing();
              }}
            >
              <span>Line spacing</span>
              <span className="font-mono text-[11px] text-zinc-400">
                {spacingLabel}
              </span>
            </DropdownMenuItem>

            <DropdownMenuItem
              className="cursor-pointer text-[13px] justify-between focus:bg-zinc-800 focus:text-zinc-50"
              onSelect={(e) => {
                e.preventDefault();
                onToggleSpellcheck();
              }}
            >
              <span>Spellcheck</span>
              <span className="text-zinc-300 flex items-center gap-1">
                {spellcheck ? (
                  <Check className="size-3.5 text-zinc-100" />
                ) : (
                  <span className="text-[11px]">Off</span>
                )}
              </span>
            </DropdownMenuItem>

            <DropdownMenuSeparator className="bg-zinc-800/60 mx-1 my-1" />

            <DropdownMenuItem
              className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
              onClick={onTogglePreview}
            >
              {isPreview ? (
                <Pencil className="size-3.5 mr-2 text-zinc-300" />
              ) : (
                <Eye className="size-3.5 mr-2 text-zinc-300" />
              )}
              {isPreview ? "Back to Edit" : "Preview Markdown"}
            </DropdownMenuItem>
            {onOpenHistory && (
              <DropdownMenuItem
                className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
                onClick={onOpenHistory}
              >
                <History className="size-3.5 mr-2 text-zinc-300" /> Version history
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
              onClick={onToggleLock}
            >
              {isLocked ? (
                <Unlock className="size-3.5 mr-2 text-zinc-300" />
              ) : (
                <Lock className="size-3.5 mr-2 text-zinc-300" />
              )}
              {isLocked ? "Remove Lock" : "Lock with Passcode"}
            </DropdownMenuItem>

            <DropdownMenuSeparator className="bg-zinc-800/60 mx-1 my-1" />

            <DropdownMenuItem
              className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo className="size-3.5 mr-2 text-zinc-300" /> Undo
            </DropdownMenuItem>
            <DropdownMenuItem
              className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo className="size-3.5 mr-2 text-zinc-300" /> Redo
            </DropdownMenuItem>
            <DropdownMenuItem
              className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
              onClick={() => {
                // @ts-ignore
                const md = editor.storage.markdown.getMarkdown();
                navigator.clipboard.writeText(md);
              }}
            >
              <Copy className="size-3.5 mr-2 text-zinc-300" /> Copy Markdown
            </DropdownMenuItem>
            <DropdownMenuItem
              className="cursor-pointer text-[13px] focus:bg-zinc-800 focus:text-zinc-50"
              onClick={onDownloadMarkdown}
            >
              <Download className="size-3.5 mr-2 text-zinc-300" /> Download .md
            </DropdownMenuItem>

            {onDeletePost && (
              <>
                <DropdownMenuSeparator className="bg-zinc-800/60 mx-1 my-1" />
                <DropdownMenuItem
                  className="cursor-pointer text-[13px] text-red-400 focus:bg-red-500/10 focus:text-red-300"
                  onClick={onDeletePost}
                >
                  <Trash2 className="size-3.5 mr-2 text-red-400" /> Move to Trash
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div
      className={`dark fixed bottom-8 left-1/2 -translate-x-1/2 z-50 pointer-events-auto transition-opacity duration-300 ${
        isZen ? "opacity-20 hover:opacity-100" : "opacity-100"
      }`}
    >
      <Toolbar
        items={toolbarItems}
        toggleButton={{
          iconOn: Sun,
          iconOff: Moon,
          labelOn: "Light",
          labelOff: "Dark",
          isToggled: !isDark,
          onToggle: toggleTheme,
        }}
      />
    </div>
  );
});
