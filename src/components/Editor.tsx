import { useState, useEffect, useRef, useCallback } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Paragraph from "@tiptap/extension-paragraph";
import Placeholder from "@tiptap/extension-placeholder";
import { Markdown } from "tiptap-markdown";
import { marked } from "marked";
import { EditorToolbar, type LineSpacingMode } from "./EditorToolbar";
import { SmoothCaret } from "./SmoothCaret";
import { SlashCommandMenu } from "./SlashCommandMenu";
import { PasscodeModal } from "./PasscodeModal";
import { getTitleFromContent } from "../lib/title";
import { sanitizeHtml } from "../lib/sanitize";
import { encryptNote, decryptNote, isEncryptedContent } from "../lib/crypto";

interface EditorProps {
  userId: string;
}

const EmptyLineParagraph = Paragraph.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: any, node: any) {
          if (node.content.size === 0) {
            state.write("<p>&nbsp;</p>");
            state.closeBlock(node);
            return;
          }
          state.renderInline(node);
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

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
  const [selectedWordCount, setSelectedWordCount] = useState(0);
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
  const [isPreview, setIsPreview] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [isLocked, setIsLocked] = useState(false);
  const [conflict, setConflict] = useState<{
    title: string;
    content: string;
    updated_at: string;
  } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<
    { id: string; title: string; content: string; created_at: string }[]
  >([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [passcodeModal, setPasscodeModal] = useState<{
    open: boolean;
    mode: "set" | "unlock" | "restore";
    encrypted?: string;
    onSuccess?: (decrypted: string, pin: string) => void;
  }>({ open: false, mode: "set" });

  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const postId = useRef("draft");
  const contentRef = useRef("");
  const passcodeRef = useRef<string | null>(null);
  const lastUpdatedAtRef = useRef<string | null>(null);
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

  const savePost = useCallback(async (force = false) => {
    const rawContent = contentRef.current;
    if (!rawContent.trim()) return;
    setStatus("Saving...");

    const activePasscode = passcodeRef.current;
    const content = activePasscode
      ? await encryptNote(rawContent, activePasscode)
      : rawContent;
    const title = activePasscode
      ? "Locked note"
      : getTitleFromContent(rawContent, postId.current);
    const tags = activePasscode ? [] : extractTags(rawContent);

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
        setStatus(activePasscode ? "Saved (locked)" : "Saved locally");
        setError("");
      } else {
        const payload = {
          id: postId.current,
          title,
          content,
          tags,
          expectedUpdatedAt: lastUpdatedAtRef.current,
          force,
        };
        saveOfflineBackup({ id: postId.current, title, content, tags });

        const response = await fetch("/api/posts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        if (response.status === 409) {
          const data = await response.json().catch(() => ({}));
          if (data?.serverPost) {
            setConflict(data.serverPost);
          }
          setStatus("Conflict detected");
          return;
        }

        if (response.ok) {
          const data = await response.json().catch(() => ({}));
          if (data?.updated_at) {
            lastUpdatedAtRef.current = data.updated_at;
          }
          dirtyRef.current = false;
          setConflict(null);
          clearOfflineBackup(postId.current);
          setStatus(activePasscode ? "Saved (locked)" : "Saved");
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
      StarterKit.configure({
        paragraph: false,
      }),
      EmptyLineParagraph,
      Markdown.configure({
        html: true,
        breaks: true,
      }),
      Placeholder.configure({
        placeholder: "Start writing...",
      }),
    ],
    content:
      typeof window !== "undefined" && userId === "guest"
        ? (() => {
            const raw = localStorage.getItem(draftContentKey) || "";
            return isEncryptedContent(raw) ? "" : raw;
          })()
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

  // Track live selected word count when highlighting text
  useEffect(() => {
    if (!editor) return;
    const onSelection = () => {
      const { from, to, empty } = editor.state.selection;
      if (empty) {
        setSelectedWordCount(0);
        return;
      }
      const text = editor.state.doc.textBetween(from, to, " ").trim();
      setSelectedWordCount(text ? (text.match(/\S+/g) || []).length : 0);
    };
    editor.on("selectionUpdate", onSelection);
    return () => {
      editor.off("selectionUpdate", onSelection);
    };
  }, [editor]);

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
            if (isEncryptedContent(found.content)) {
              contentRef.current = "";
              if (editor) editor.commands.setContent("");
              setStatus("Locked");
              setPasscodeModal({
                open: true,
                mode: "unlock",
                encrypted: found.content,
                onSuccess: (decrypted, pin) => {
                  passcodeRef.current = pin;
                  setIsLocked(true);
                  contentRef.current = decrypted;
                  editor?.commands.setContent(decrypted);
                  const words = (decrypted.trim().match(/\S+/g) || []).length;
                  setWordCount(words);
                  setError("");
                  setStatus("Saved (locked)");
                },
              });
            } else {
              contentRef.current = found.content;
              if (editor) {
                editor.commands.setContent(found.content);
              }
              setStatus("Saved locally");
            }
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
          .then(async (data) => {
            if (data && data.post) {
              postId.current = editId;
              lastUpdatedAtRef.current = data.post.updated_at || null;
              let loaded = data.post.content || "";
              if (isEncryptedContent(loaded)) {
                contentRef.current = "";
                if (editor) editor.commands.setContent("");
                setStatus("Locked");
                setPasscodeModal({
                  open: true,
                  mode: "unlock",
                  encrypted: loaded,
                  onSuccess: (decrypted, pin) => {
                    passcodeRef.current = pin;
                    setIsLocked(true);
                    contentRef.current = decrypted;
                    editor?.commands.setContent(decrypted);
                    const words = (decrypted.trim().match(/\S+/g) || []).length;
                    setWordCount(words);
                    setError("");
                    setStatus("Saved (locked)");
                  },
                });
                return;
              }
              contentRef.current = loaded;
              if (editor) {
                editor.commands.setContent(loaded);
              }
              setStatus(passcodeRef.current ? "Saved (locked)" : "Saved");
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
          if (isEncryptedContent(savedContent)) {
            contentRef.current = "";
            if (editor) editor.commands.setContent("");
            setStatus("Locked");
            setPasscodeModal({
              open: true,
              mode: "unlock",
              encrypted: savedContent,
              onSuccess: (decrypted, pin) => {
                passcodeRef.current = pin;
                setIsLocked(true);
                contentRef.current = decrypted;
                editor?.commands.setContent(decrypted);
                const words = (decrypted.trim().match(/\S+/g) || []).length;
                setWordCount(words);
                setError("");
                setStatus("Saved (locked)");
              },
            });
          } else {
            contentRef.current = savedContent;
            if (editor) {
              editor.commands.setContent(savedContent);
            }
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
    passcodeRef.current = null;
    setIsLocked(false);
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

  const handleTogglePreview = useCallback(async () => {
    if (!isPreview) {
      const md =
        // @ts-ignore
        editor?.storage.markdown.getMarkdown() || contentRef.current || "";
      const rendered = await marked.parse(md, { breaks: true, gfm: true });
      setPreviewHtml(sanitizeHtml(rendered));
      setIsPreview(true);
    } else {
      setIsPreview(false);
    }
  }, [isPreview, editor]);

  const handleToggleLock = useCallback(async () => {
    if (isLocked) {
      if (!confirm("Remove passcode lock from this note?")) return;
      passcodeRef.current = null;
      setIsLocked(false);
      await savePost(true);
      return;
    }
    setPasscodeModal({
      open: true,
      mode: "set",
      onSuccess: async (_decrypted, pin) => {
        passcodeRef.current = pin;
        setIsLocked(true);
        setError("");
        await savePost(true);
      },
    });
  }, [isLocked, savePost]);

  const handleOpenHistory = useCallback(async () => {
    if (userId === "guest") return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/posts/versions?id=${encodeURIComponent(postId.current)}`);
      if (res.ok) {
        const data = await res.json();
        setVersions(data.versions || []);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [userId]);

  const handleRestoreVersion = useCallback(
    async (version: { title: string; content: string }) => {
      let nextContent = version.content;
      if (isEncryptedContent(nextContent)) {
        if (passcodeRef.current) {
          try {
            nextContent = await decryptNote(nextContent, passcodeRef.current);
          } catch {
            setHistoryOpen(false);
            setPasscodeModal({
              open: true,
              mode: "restore",
              encrypted: version.content,
              onSuccess: async (decrypted, pin) => {
                passcodeRef.current = pin;
                setIsLocked(true);
                contentRef.current = decrypted;
                editor?.commands.setContent(decrypted);
                dirtyRef.current = true;
                await savePost(true);
              },
            });
            return;
          }
        } else {
          setHistoryOpen(false);
          setPasscodeModal({
            open: true,
            mode: "restore",
            encrypted: version.content,
            onSuccess: async (decrypted, pin) => {
              passcodeRef.current = pin;
              setIsLocked(true);
              contentRef.current = decrypted;
              editor?.commands.setContent(decrypted);
              dirtyRef.current = true;
              await savePost(true);
            },
          });
          return;
        }
      }
      contentRef.current = nextContent;
      editor?.commands.setContent(nextContent);
      setHistoryOpen(false);
      dirtyRef.current = true;
      await savePost(true);
    },
    [editor, savePost],
  );

  const spacingVars = LINE_SPACING_VARS[lineSpacing];

  return (
    <div className="relative">
      {conflict && (
        <div className="mb-5 p-3.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-700 dark:text-zinc-200">
          <span>A newer version of this note was saved on another device.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                contentRef.current = conflict.content;
                lastUpdatedAtRef.current = conflict.updated_at;
                editor?.commands.setContent(conflict.content);
                dirtyRef.current = false;
                setConflict(null);
                setStatus("Loaded latest");
              }}
              className="px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-transparent cursor-pointer"
            >
              Load latest
            </button>
            <button
              type="button"
              onClick={() => void savePost(true)}
              className="px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-zinc-100 text-zinc-50 dark:text-zinc-950 border-0 cursor-pointer"
            >
              Overwrite
            </button>
          </div>
        </div>
      )}
      {error && !isZen && (
        <div className="mb-5 px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 text-xs font-sans flex items-center justify-between gap-3">
          <span className="leading-snug">{error}</span>
          <div className="flex items-center gap-2 shrink-0">
            {error.includes("Guest limit") && (
              <button
                type="button"
                onClick={() => (window.location.href = "/auth")}
                className="bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950 px-3 py-1.5 rounded-lg font-medium hover:opacity-90 transition-opacity cursor-pointer border-0 text-xs"
              >
                Sign in
              </button>
            )}
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss message"
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 bg-transparent border-0 cursor-pointer text-sm leading-none px-1"
            >
              ×
            </button>
          </div>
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
                  {selectedWordCount > 0
                    ? `${selectedWordCount} / ${wordCount} words`
                    : `${wordCount} ${wordCount === 1 ? "word" : "words"}`}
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
        {!isZen && wordCount === 0 && status !== "Locked" && (
          <div className="flex items-center gap-3 mb-4 text-xs text-zinc-400">
            <span className="text-zinc-500">Start with:</span>
            {[
              {
                label: "Daily journal",
                body: `# ${new Date().toISOString().slice(0, 10)}\n\n- Gratitude:\n- Focus today:\n- Notes:\n`,
              },
              {
                label: "Poem",
                body: "First line...\nSecond line...\n",
              },
              {
                label: "Meeting notes",
                body: "# Meeting notes\n\n## Agenda\n- \n\n## Action items\n- \n",
              },
            ].map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  editor?.commands.setContent(tpl.body);
                  contentRef.current = tpl.body;
                  dirtyRef.current = true;
                  const words = (tpl.body.trim().match(/\S+/g) || []).length;
                  setWordCount(words);
                  scheduleSave();
                  editor?.commands.focus("end");
                }}
                className="bg-transparent border-0 p-0 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 underline underline-offset-4 decoration-zinc-300 dark:decoration-zinc-700 cursor-pointer transition-colors"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        )}
        {isPreview ? (
          <article
            className="typeset typeset-article min-h-[500px]"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        ) : (
          <>
            <EditorContent editor={editor} />
            <SmoothCaret editor={editor} wrapperRef={editorWrapperRef} />
            <SlashCommandMenu editor={editor} wrapperRef={editorWrapperRef} />
          </>
        )}
      </div>
      {historyOpen && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#111113] border border-zinc-800 text-zinc-100 p-5 shadow-2xl flex flex-col gap-3 max-h-[70vh]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium m-0">Version history</h3>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-xs text-zinc-400 hover:text-zinc-100 bg-transparent border-0 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="overflow-y-auto scrollbar-none flex flex-col gap-1">
              {historyLoading ? (
                <p className="text-xs text-zinc-500 py-4 text-center m-0">Loading…</p>
              ) : versions.length === 0 ? (
                <p className="text-xs text-zinc-500 py-4 text-center m-0">
                  No snapshots yet. Snapshots are saved every 5 minutes when you edit.
                </p>
              ) : (
                versions.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-3 py-2 px-2 rounded-lg hover:bg-zinc-900"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-200 truncate">
                        {v.title || "Untitled"}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500">
                        {new Date(v.created_at).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRestoreVersion(v)}
                      className="text-xs px-2.5 py-1 rounded-md border border-zinc-700 text-zinc-200 hover:bg-zinc-800 bg-transparent cursor-pointer shrink-0"
                    >
                      Restore
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <PasscodeModal
        open={passcodeModal.open}
        mode={passcodeModal.mode}
        onClose={() => setPasscodeModal((prev) => ({ ...prev, open: false }))}
        onSubmit={async (pin) => {
          if (passcodeModal.mode === "set") {
            passcodeModal.onSuccess?.("", pin);
            return true;
          }
          if (!passcodeModal.encrypted) return false;
          try {
            const decrypted = await decryptNote(passcodeModal.encrypted, pin);
            passcodeModal.onSuccess?.(decrypted, pin);
            return true;
          } catch {
            return false;
          }
        }}
      />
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
        isPreview={isPreview}
        onTogglePreview={() => void handleTogglePreview()}
        isLocked={isLocked}
        onToggleLock={() => void handleToggleLock()}
        onOpenHistory={userId !== "guest" ? () => void handleOpenHistory() : undefined}
      />
    </div>
  );
}
