import { useState, useEffect, useRef, useCallback } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Markdown } from "tiptap-markdown";
import { EditorToolbar, type LineSpacingMode } from "./EditorToolbar";
import { SmoothCaret } from "./SmoothCaret";
import { SlashCommandMenu } from "./SlashCommandMenu";
import { getTitleFromContent } from "../lib/title";

interface EditorProps {
  userId: string;
}

const LINE_SPACING_VARS: Record<
  LineSpacingMode,
  { leading: string; gap: string }
> = {
  compact: { leading: "1.32", gap: "0" },
  normal: { leading: "1.55", gap: "0.4em" },
  relaxed: { leading: "1.75", gap: "0.9em" },
};

function extractTags(content: string): string[] {
  const matches = content.match(/(?:^|\s)#([a-zA-Z0-9_-]{1,32})\b/g) || [];
  return Array.from(
    new Set(matches.map((m) => m.trim().slice(1).toLowerCase())),
  ).slice(0, 12);
}

export default function Editor({ userId }: EditorProps) {
  const [status, setStatus] = useState("Saved");
  const [fontSize, setFontSize] = useState(15);
  const [error, setError] = useState("");
  const [wordCount, setWordCount] = useState(0);
  const [spellcheck, setSpellcheck] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("editor_spellcheck") === "true";
  });
  const [lineSpacing, setLineSpacing] = useState<LineSpacingMode>(() => {
    if (typeof window === "undefined") return "compact";
    const saved = localStorage.getItem("editor_line_spacing");
    return saved === "normal" || saved === "relaxed" ? saved : "compact";
  });
  const [isZen, setIsZen] = useState(false);

  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const postId = useRef("draft");
  const contentRef = useRef("");
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const lastWordTickRef = useRef(0);
  const draftIdKey = `smooth_draft_id_${userId}`;
  const draftContentKey = `smooth_draft_content_${userId}`;
  const offlineQueueKey = `smooth_offline_queue_${userId}`;

  const saveOfflineBackup = useCallback(
    (payload: { id: string; title: string; content: string; tags: string[] }) => {
      try {
        const queueRaw = localStorage.getItem(offlineQueueKey) || "[]";
        const queue = JSON.parse(queueRaw);
        const list = Array.isArray(queue) ? queue : [];
        const idx = list.findIndex((p: any) => p.id === payload.id);
        const entry = { ...payload, updated_at: new Date().toISOString() };
        if (idx >= 0) list[idx] = entry;
        else list.push(entry);
        localStorage.setItem(offlineQueueKey, JSON.stringify(list));
      } catch {
        /* ignore quota errors */
      }
    },
    [offlineQueueKey],
  );

  const clearOfflineBackup = useCallback(
    (id: string) => {
      try {
        const queueRaw = localStorage.getItem(offlineQueueKey);
        if (!queueRaw) return;
        const list = JSON.parse(queueRaw);
        if (!Array.isArray(list)) return;
        const remaining = list.filter((p: any) => p.id !== id);
        if (remaining.length > 0) {
          localStorage.setItem(offlineQueueKey, JSON.stringify(remaining));
        } else {
          localStorage.removeItem(offlineQueueKey);
        }
      } catch {
        /* ignore */
      }
    },
    [offlineQueueKey],
  );

  const savePost = useCallback(async () => {
    const content = contentRef.current;
    if (!content.trim()) return;
    setStatus("Saving...");

    const title = getTitleFromContent(content, postId.current);
    const tags = extractTags(content);

    if (userId === "guest") {
      localStorage.setItem(draftContentKey, content);
      localStorage.setItem(draftIdKey, postId.current);
    }

    try {
      if (userId === "guest") {
        const guestPosts = JSON.parse(
          localStorage.getItem("smooth_guest_posts") || "[]",
        );
        const idx = guestPosts.findIndex((p: any) => p.id === postId.current);

        if (idx >= 0) {
          guestPosts[idx].title = title;
          guestPosts[idx].content = content;
          guestPosts[idx].tags = tags;
          guestPosts[idx].updated_at = new Date().toISOString();
          guestPosts[idx].last_active_at = new Date().toISOString();
        } else {
          if (guestPosts.length >= 10) {
            setStatus("Limit reached. Sign in to save!");
            setError(
              "Guest limit reached! You can write up to 10 local posts. Please sign in to sync your posts, unlock unlimited writing, and keep them safe forever.",
            );
            return;
          }
          guestPosts.push({
            id: postId.current,
            title,
            content,
            tags,
            pinned: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            last_active_at: new Date().toISOString(),
          });
        }

        localStorage.setItem("smooth_guest_posts", JSON.stringify(guestPosts));
        dirtyRef.current = false;
        setStatus("Saved locally");
        setError("");
      } else {
        const payload = { id: postId.current, title, content, tags };
        saveOfflineBackup(payload);

        const response = await fetch("/api/posts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        if (response.ok) {
          dirtyRef.current = false;
          clearOfflineBackup(postId.current);
          setStatus("Saved");
        } else {
          setStatus("Offline — saved locally");
        }
      }
    } catch (err) {
      console.error(err);
      if (userId !== "guest") {
        setStatus("Offline — saved locally");
      } else {
        setStatus("Error saving");
      }
    }
  }, [userId, draftContentKey, draftIdKey, saveOfflineBackup, clearOfflineBackup]);

  const scheduleSave = () => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void savePost();
    }, 1000);
  };

  // Flush offline-queued notes automatically when back online
  useEffect(() => {
    if (userId === "guest") return;
    const flushQueue = async () => {
      try {
        const queueRaw = localStorage.getItem(offlineQueueKey);
        if (!queueRaw) return;
        const queue = JSON.parse(queueRaw);
        if (!Array.isArray(queue) || queue.length === 0) return;

        for (const item of queue) {
          const res = await fetch("/api/posts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item),
          });
          if (res.ok) {
            clearOfflineBackup(item.id);
          }
        }
        if (!dirtyRef.current) setStatus("Saved");
      } catch {
        /* still offline */
      }
    };

    window.addEventListener("online", flushQueue);
    return () => window.removeEventListener("online", flushQueue);
  }, [userId, offlineQueueKey, clearOfflineBackup]);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Markdown,
      Placeholder.configure({
        placeholder: "Start writing...",
      }),
    ],
    content:
      typeof window !== "undefined" && userId === "guest"
        ? localStorage.getItem(draftContentKey) || ""
        : "",
    editorProps: {
      attributes: {
        class: "outline-none focus:outline-none min-h-[500px]",
        spellcheck: spellcheck ? "true" : "false",
      },
    },
    onUpdate: ({ editor }) => {
      contentRef.current = editor.storage.markdown.getMarkdown();
      dirtyRef.current = true;
      scheduleSave();
      const now = Date.now();
      if (now - lastWordTickRef.current > 300) {
        lastWordTickRef.current = now;
        const words = (editor.getText().trim().match(/\S+/g) || []).length;
        setWordCount(words);
      }
    },
  });

  // Sync spellcheck attribute live onto ProseMirror DOM node
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    dom.setAttribute("spellcheck", spellcheck ? "true" : "false");
    localStorage.setItem("editor_spellcheck", spellcheck ? "true" : "false");
  }, [editor, spellcheck]);

  // Persist line spacing preference
  useEffect(() => {
    localStorage.setItem("editor_line_spacing", lineSpacing);
  }, [lineSpacing]);

  // MoneyType-style smooth caret-follow scrolling
  useEffect(() => {
    if (!editor) return;
    const { view } = editor;
    let rafId = 0;
    let scrollTarget: number | null = null;
    let lastCaretY = -1;
    let idleFrames = 0;

    const ease = () => {
      rafId = 0;
      if (scrollTarget === null) return;
      const current = window.scrollY;
      const delta = scrollTarget - current;
      if (Math.abs(delta) < 0.5) {
        window.scrollTo(0, scrollTarget);
        scrollTarget = null;
        return;
      }
      const speed = Math.min(0.18, Math.abs(delta) / 5000 + 0.09);
      window.scrollTo(0, current + delta * speed);
      rafId = window.requestAnimationFrame(ease);
    };

    const follow = () => {
      if (!editor.isFocused || !editor.isEditable) {
        scrollTarget = null;
        return;
      }
      try {
        const vh = window.innerHeight;
        const coords = view.coordsAtPos(editor.state.selection.from);
        if (!coords || !isFinite(coords.top)) return;
        const scrollY = window.scrollY;
        const caretTop = coords.top + scrollY;
        const caretBottom = caretTop + coords.height;
        if (Math.abs(caretTop - lastCaretY) < 1.5) return;
        lastCaretY = caretTop;

        const topBand = vh * 0.18;
        const bottomBand = vh * 0.52;
        let target: number | null = null;
        if (caretTop < scrollY + topBand) {
          target = caretTop - topBand;
        } else if (caretBottom > scrollY + bottomBand) {
          target = caretBottom - bottomBand;
        }
        if (target === null) {
          idleFrames++;
          if (idleFrames > 10) scrollTarget = null;
          return;
        }
        idleFrames = 0;
        const max = document.documentElement.scrollHeight - vh;
        target = Math.max(0, Math.min(target, max));
        if (scrollTarget !== null && Math.abs(target - scrollTarget) < 2) return;
        scrollTarget = target;
        if (!rafId) rafId = window.requestAnimationFrame(ease);
      } catch {
        /* coords can throw for hidden nodes */
      }
    };

    const cancel = () => {
      scrollTarget = null;
    };

    editor.on("selectionUpdate", follow);
    editor.on("update", follow);
    editor.on("blur", cancel);
    window.addEventListener("wheel", cancel, { passive: true });
    return () => {
      editor.off("selectionUpdate", follow);
      editor.off("update", follow);
      editor.off("blur", cancel);
      window.removeEventListener("wheel", cancel);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [editor]);

  // Load draft or start a new post (supports daily notes: daily-YYYY-MM-DD)
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const isNew = urlParams.get("new") === "true";
    const editId = urlParams.get("id");

    const initDailyNote = (id: string) => {
      const dateStr = id.replace(/^daily-/, "");
      const starter = `# ${dateStr}\n`;
      postId.current = id;
      contentRef.current = starter;
      if (userId === "guest") {
        localStorage.setItem(draftIdKey, id);
        localStorage.setItem(draftContentKey, starter);
      }
      if (editor) {
        editor.commands.setContent(starter);
      }
      setStatus("Daily note ready");
    };

    if (editId) {
      setStatus("Loading post...");
      if (userId === "guest") {
        try {
          const guestPosts = JSON.parse(
            localStorage.getItem("smooth_guest_posts") || "[]",
          );
          const found = guestPosts.find((p: any) => p.id === editId);
          if (found) {
            postId.current = editId;
            localStorage.setItem(draftIdKey, editId);
            localStorage.setItem(draftContentKey, found.content);
            contentRef.current = found.content;
            if (editor) {
              editor.commands.setContent(found.content);
            }
            setStatus("Saved locally");
          } else if (editId.startsWith("daily-")) {
            initDailyNote(editId);
          } else {
            setStatus("Error loading post");
          }
        } catch (e) {
          console.error(e);
          setStatus("Error loading post");
        }
      } else {
        fetch(`/api/posts?id=${editId}`)
          .then((res) => res.json())
          .then((data) => {
            if (data && data.post) {
              postId.current = editId;
              contentRef.current = data.post.content;
              if (editor) {
                editor.commands.setContent(data.post.content);
              }
              setStatus("Saved");
            } else if (editId.startsWith("daily-")) {
              initDailyNote(editId);
            } else {
              setStatus("Error loading post");
            }
          })
          .catch((err) => {
            console.error(err);
            setStatus("Error loading post");
          });
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (isNew) {
      const newId = Date.now().toString();
      postId.current = newId;
      if (userId === "guest") {
        localStorage.setItem(draftIdKey, newId);
        localStorage.removeItem(draftContentKey);
      }
      contentRef.current = "";
      if (editor) {
        editor.commands.setContent("");
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    } else {
      if (userId === "guest") {
        const savedId = localStorage.getItem(draftIdKey);
        const savedContent = localStorage.getItem(draftContentKey) || "";

        if (savedId) {
          postId.current = savedId;
        } else {
          const newId = Date.now().toString();
          postId.current = newId;
          localStorage.setItem(draftIdKey, newId);
        }

        if (savedContent) {
          contentRef.current = savedContent;
          if (editor) {
            editor.commands.setContent(savedContent);
          }
        }
      } else {
        postId.current = Date.now().toString();
      }
    }
  }, [editor, draftIdKey, draftContentKey, userId]);

  // Warn before closing tab with unsaved changes and flush pending saves on unmount
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (dirtyRef.current && contentRef.current) {
        const content = contentRef.current;
        const title = getTitleFromContent(content, postId.current);
        const tags = extractTags(content);
        if (userId !== "guest" && typeof navigator.sendBeacon === "function") {
          navigator.sendBeacon(
            "/api/posts",
            new Blob(
              [JSON.stringify({ id: postId.current, title, content, tags })],
              { type: "application/json" },
            ),
          );
        } else if (userId === "guest") {
          void savePost();
        }
      }
    };
  }, [userId, savePost]);

  const handleNewPost = useCallback(() => {
    if (userId === "guest") {
      try {
        const guestPosts = JSON.parse(
          localStorage.getItem("smooth_guest_posts") || "[]",
        );
        if (guestPosts.length >= 10) {
          setError(
            "Guest limit reached! You can write up to 10 local posts. Please sign in to sync your posts, unlock unlimited writing, and keep them safe forever.",
          );
          return;
        }
      } catch (e) {
        console.error(e);
      }
    }

    const newId = Date.now().toString();
    postId.current = newId;
    dirtyRef.current = false;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    if (userId === "guest") {
      localStorage.setItem(draftIdKey, newId);
      localStorage.removeItem(draftContentKey);
    }
    editor?.commands.setContent("");
    contentRef.current = "";
    setWordCount(0);
    setStatus("New post started");
    setError("");
  }, [userId, draftIdKey, draftContentKey, editor]);

  // Keyboard shortcuts: Cmd/Ctrl+S save now, Cmd/Ctrl+Shift+N new note, Esc exit Zen
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        void savePost();
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "n"
      ) {
        event.preventDefault();
        handleNewPost();
      } else if (event.key === "Escape" && isZen) {
        setIsZen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [savePost, handleNewPost, isZen]);

  const handleDownloadMarkdown = useCallback(() => {
    const md =
      // @ts-ignore
      editor?.storage.markdown.getMarkdown() || contentRef.current || "";
    const title = getTitleFromContent(md, postId.current);
    const filename =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || `note-${postId.current}`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }, [editor]);

  const handleCycleLineSpacing = useCallback(() => {
    setLineSpacing((prev) =>
      prev === "compact" ? "normal" : prev === "normal" ? "relaxed" : "compact",
    );
  }, []);

  const handleDeletePost = async () => {
    if (!confirm("Move this post to Trash?")) return;

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    dirtyRef.current = false;

    if (userId === "guest") {
      try {
        setStatus("Moving to Trash...");
        const guestPosts = JSON.parse(
          localStorage.getItem("smooth_guest_posts") || "[]",
        );
        const updated = guestPosts.map((p: any) =>
          p.id === postId.current
            ? { ...p, deleted_at: new Date().toISOString(), pinned: false }
            : p,
        );
        localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));

        localStorage.removeItem(draftContentKey);
        localStorage.removeItem(draftIdKey);
        window.location.href = "/";
      } catch (e) {
        console.error(e);
        setStatus("Error deleting locally");
      }
      return;
    }

    try {
      setStatus("Moving to Trash...");
      const response = await fetch("/api/posts", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: postId.current }),
      });

      if (response.ok) {
        clearOfflineBackup(postId.current);
        window.location.href = "/";
      } else {
        setStatus("Failed to delete");
      }
    } catch (error) {
      console.error(error);
      setStatus("Error deleting");
    }
  };

  const spacingVars = LINE_SPACING_VARS[lineSpacing];

  return (
    <div className="relative">
      {error && !isZen && (
        <div className="bg-orange-950/30 border border-orange-900/50 text-orange-200 p-4 rounded-2xl text-xs font-sans mb-6 flex items-center justify-between shadow-[0_4px_20px_rgba(0,0,0,0.3)] backdrop-blur-md">
          <span style={{ lineHeight: "1.4" }}>{error}</span>
          <button
            onClick={() => (window.location.href = "/auth")}
            className="bg-zinc-100 text-zinc-950 px-3.5 py-2 rounded-xl font-medium hover:bg-zinc-200 transition-colors shrink-0 font-sans ml-4 text-[11px] uppercase tracking-wider"
          >
            Sign In / Sign Up
          </button>
        </div>
      )}
      {!isZen && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "2rem",
          }}
        >
          <a
            href="/"
            style={{
              textDecoration: "none",
              padding: "0.5rem 0",
              color: "var(--color-muted-foreground)",
              fontFamily: "var(--font-geist)",
              fontSize: "0.85rem",
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
            }}
          >
            &larr; Back home
          </a>
          <div className="flex items-center gap-2.5 text-xs text-zinc-500 font-mono">
            <span>{status}</span>
            {wordCount > 0 && (
              <>
                <span className="text-zinc-700 dark:text-zinc-800">•</span>
                <span>
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
                <span className="text-zinc-700 dark:text-zinc-800">•</span>
                <span>{Math.max(1, Math.ceil(wordCount / 200))} min read</span>
              </>
            )}
          </div>
        </div>
      )}
      <div
        ref={editorWrapperRef}
        className="relative typeset typeset-article w-full pb-24"
        style={
          {
            "--typeset-size": `${fontSize}px`,
            "--editor-leading": spacingVars.leading,
            "--editor-p-gap": spacingVars.gap,
          } as React.CSSProperties
        }
      >
        <EditorContent editor={editor} />
        <SmoothCaret editor={editor} wrapperRef={editorWrapperRef} />
        <SlashCommandMenu editor={editor} wrapperRef={editorWrapperRef} />
      </div>
      <EditorToolbar
        editor={editor}
        fontSize={fontSize}
        setFontSize={setFontSize}
        onNewPost={handleNewPost}
        onDeletePost={handleDeletePost}
        spellcheck={spellcheck}
        onToggleSpellcheck={() => setSpellcheck((v) => !v)}
        lineSpacing={lineSpacing}
        onCycleLineSpacing={handleCycleLineSpacing}
        isZen={isZen}
        onToggleZen={() => setIsZen((v) => !v)}
        onDownloadMarkdown={handleDownloadMarkdown}
      />
    </div>
  );
}
