import { useState, useEffect, lazy, Suspense } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Plus,
  Sliders,
  Sun,
  Moon,
  Type,
  LayoutGrid,
  LogIn,
  LogOut,
  Trash2,
  X,
  Share2,
  Pin,
  RotateCcw,
  Check,
} from "lucide-react";
const ShareCardModal = lazy(() =>
  import("./ShareCardModal").then((m) => ({ default: m.ShareCardModal })),
);
import { Toolbar } from "./kokonutui/toolbar";
import { Separator } from "./ui/separator";
import { formatDisplayTitle, stripMarkdownLine } from "../lib/title";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

interface Post {
  id: string;
  title: string;
  created_at: string;
  updated_at?: string;
  pinned?: boolean;
  tags?: string[];
  deleted_at?: string | null;
  share_slug?: string | null;
  content?: string;
}

interface PostFeedProps {
  initialPosts: Post[];
  neonAuthUrl?: string;
  initialUser?: { id: string; email: string } | null;
}

export function PostFeed({
  initialPosts,
  neonAuthUrl,
  initialUser = null,
}: PostFeedProps) {
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [user, setUser] = useState<{ id: string; email: string } | null>(
    initialUser,
  );
  const [shareModalPost, setShareModalPost] = useState<Post | null>(null);
  const [viewMode, setViewMode] = useState<"notes" | "trash">("notes");
  const [trashedPosts, setTrashedPosts] = useState<Post[]>([]);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{ ids: string[]; label: string } | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const todayId = `daily-${new Date().toISOString().slice(0, 10)}`;

  const [isSlidersOpen, setIsSlidersOpen] = useState(false);

  // Settings states
  const [isDark, setIsDark] = useState(true);
  const [fontFamily, setFontFamily] = useState("sans");
  const [fontSize, setFontSize] = useState(15);
  const [readingWidth, setReadingWidth] = useState(37);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    const savedFont = localStorage.getItem("reader_font") || "sans";
    const savedSize = localStorage.getItem("reader_size") || "15";
    const savedWidth = localStorage.getItem("reader_width") || "37";

    setFontFamily(savedFont);
    setFontSize(parseInt(savedSize));
    setReadingWidth(parseInt(savedWidth));

    applySettings(savedFont, parseInt(savedSize), parseInt(savedWidth));

    if (!user) {
      const guestPostsRaw = localStorage.getItem("smooth_guest_posts") || "[]";
      try {
        let guestPosts = JSON.parse(guestPostsRaw);
        
        // Filter out posts that haven't been active in 30 days (and expired trash)
        const now = Date.now();
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
        guestPosts = guestPosts.filter((p: any) => {
          if (p.deleted_at) {
            return now - new Date(p.deleted_at).getTime() < thirtyDaysMs;
          }
          const lastActive = p.last_active_at ? new Date(p.last_active_at).getTime() : new Date(p.created_at || now).getTime();
          return now - lastActive < thirtyDaysMs;
        });

        localStorage.setItem("smooth_guest_posts", JSON.stringify(guestPosts));
        const active = guestPosts
          .filter((p: any) => !p.deleted_at)
          .sort((a: any, b: any) => {
            if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
            const aTime = new Date(a.updated_at || a.created_at || 0).getTime();
            const bTime = new Date(b.updated_at || b.created_at || 0).getTime();
            return bTime - aTime;
          });
        setPosts(active);
        setTrashedPosts(guestPosts.filter((p: any) => Boolean(p.deleted_at)));
      } catch (e) {
        console.error("Error parsing guest posts:", e);
      }
    }
  }, [user]);

  const handleLogout = async () => {
    try {
      if (neonAuthUrl) {
        await fetch(`${neonAuthUrl}/sign-out`, {
          method: "POST",
          credentials: "include",
          headers: { Accept: "application/json" },
        }).catch(() => undefined);
      }

      await fetch("/api/auth/logout", { method: "POST" });
      sessionStorage.removeItem("neon_oauth_pending");
      setUser(null);
      window.location.href = "/auth";
    } catch (err) {
      console.error(err);
    }
  };

  const toggleTheme = () => {
    const html = document.documentElement;
    if (html.classList.contains("dark")) {
      html.classList.remove("dark");
      localStorage.setItem("theme", "light");
      setIsDark(false);
    } else {
      html.classList.add("dark");
      localStorage.setItem("theme", "dark");
      setIsDark(true);
    }
  };

  const applySettings = (font: string, size: number, width: number) => {
    const root = document.documentElement;
    root.style.setProperty(
      "--font-choice",
      font === "sans"
        ? "'Geist Variable', sans-serif"
        : "Georgia, Cambria, 'Times New Roman', serif",
    );
    root.style.setProperty("--global-typeset-size", `${size}px`);
    root.style.setProperty("--reading-width", `${width}em`);
  };

  const handleFontChange = (font: string) => {
    setFontFamily(font);
    localStorage.setItem("reader_font", font);
    applySettings(font, fontSize, readingWidth);
  };

  const handleSizeChange = (size: number) => {
    setFontSize(size);
    localStorage.setItem("reader_size", size.toString());
    applySettings(fontFamily, size, readingWidth);
  };

  const handleWidthChange = (width: number) => {
    setReadingWidth(width);
    localStorage.setItem("reader_width", width.toString());
    applySettings(fontFamily, fontSize, width);
  };

  const handleReset = () => {
    setFontFamily("sans");
    setFontSize(15);
    setReadingWidth(37);
    localStorage.removeItem("reader_font");
    localStorage.removeItem("reader_size");
    localStorage.removeItem("reader_width");
    applySettings("sans", 15, 37);
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const loadTrash = async () => {
    setViewMode("trash");
    setIsDeleteMode(false);
    setSelectedIds(new Set());
    if (!user) return;
    try {
      const res = await fetch("/api/posts?trash=1");
      if (res.ok) {
        const data = await res.json();
        setTrashedPosts(data.posts || []);
      }
    } catch (err) {
      console.error("Failed to load trash:", err);
    }
  };

  const handleTogglePin = async (e: React.MouseEvent, post: Post) => {
    e.preventDefault();
    e.stopPropagation();
    const nextPinned = !post.pinned;

    const sortPosts = (list: Post[]) =>
      [...list].sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        const aTime = new Date(a.updated_at || a.created_at || 0).getTime();
        const bTime = new Date(b.updated_at || b.created_at || 0).getTime();
        return bTime - aTime;
      });

    if (!user) {
      const raw = JSON.parse(localStorage.getItem("smooth_guest_posts") || "[]");
      const updated = raw.map((p: any) => (p.id === post.id ? { ...p, pinned: nextPinned } : p));
      localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));
      setPosts(sortPosts(updated.filter((p: any) => !p.deleted_at)));
      return;
    }

    const res = await fetch("/api/posts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: post.id, pinned: nextPinned }),
    });
    if (res.ok) {
      setPosts(sortPosts(posts.map((p) => (p.id === post.id ? { ...p, pinned: nextPinned } : p))));
    }
  };

  const handleRestorePost = async (post: Post) => {
    if (!user) {
      const raw = JSON.parse(localStorage.getItem("smooth_guest_posts") || "[]");
      const updated = raw.map((p: any) => (p.id === post.id ? { ...p, deleted_at: null } : p));
      localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));
      setTrashedPosts(updated.filter((p: any) => Boolean(p.deleted_at)));
      setPosts(updated.filter((p: any) => !p.deleted_at));
      return;
    }
    const res = await fetch("/api/posts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: post.id, restore: true }),
    });
    if (res.ok) {
      setTrashedPosts(trashedPosts.filter((p) => p.id !== post.id));
      setPosts([{ ...post, deleted_at: null }, ...posts]);
    }
  };

  const handlePermanentDelete = async (postId: string) => {
    if (!confirm("Permanently delete this note? This cannot be undone.")) return;
    if (!user) {
      const raw = JSON.parse(localStorage.getItem("smooth_guest_posts") || "[]");
      const updated = raw.filter((p: any) => p.id !== postId);
      localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));
      setTrashedPosts(updated.filter((p: any) => Boolean(p.deleted_at)));
      return;
    }
    const res = await fetch("/api/posts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: postId, permanent: true }),
    });
    if (res.ok) {
      setTrashedPosts(trashedPosts.filter((p) => p.id !== postId));
    }
  };

  const allTags = Array.from(
    new Set(posts.flatMap((p) => (Array.isArray(p.tags) ? p.tags : []))),
  ).sort();
  const visiblePosts = activeTag
    ? posts.filter((p) => Array.isArray(p.tags) && p.tags.includes(activeTag))
    : posts;

  // Keyboard-first navigation: j/k move, Enter open, p pin, d trash
  useEffect(() => {
    if (viewMode !== "notes" || isDeleteMode || shareModalPost) return;
    const groupedOrder = groupPosts(visiblePosts).flatMap((g) => g.items);
    if (groupedOrder.length === 0) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIndex((i) => Math.min(groupedOrder.length - 1, i + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter" && focusedIndex >= 0 && groupedOrder[focusedIndex]) {
        e.preventDefault();
        const post = groupedOrder[focusedIndex];
        window.location.href = user ? `/posts/${post.id}` : `/create?id=${post.id}`;
      } else if (e.key === "p" && focusedIndex >= 0 && groupedOrder[focusedIndex]) {
        e.preventDefault();
        void handleTogglePin(
          { preventDefault() {}, stopPropagation() {} } as React.MouseEvent,
          groupedOrder[focusedIndex],
        );
      } else if (e.key === "d" && focusedIndex >= 0 && groupedOrder[focusedIndex]) {
        e.preventDefault();
        const post = groupedOrder[focusedIndex];
        if (!user) {
          const raw = JSON.parse(localStorage.getItem("smooth_guest_posts") || "[]");
          const updated = raw.map((p: any) =>
            p.id === post.id ? { ...p, deleted_at: new Date().toISOString(), pinned: false } : p,
          );
          localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));
          setPosts(updated.filter((p: any) => !p.deleted_at));
          setTrashedPosts(updated.filter((p: any) => Boolean(p.deleted_at)));
          showUndoToast([post.id]);
        } else {
          void fetch("/api/posts", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: post.id }),
          }).then((res) => {
            if (res.ok) {
              setPosts((prev) => prev.filter((p) => p.id !== post.id));
              showUndoToast([post.id]);
            }
          });
        }
        setFocusedIndex(-1);
      } else if (e.key === "Escape") {
        setFocusedIndex(-1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewMode, isDeleteMode, shareModalPost, visiblePosts, focusedIndex, user]);

  const showUndoToast = (ids: string[]) => {
    setUndoToast({
      ids,
      label: ids.length === 1 ? "Moved note to Trash" : `Moved ${ids.length} notes to Trash`,
    });
  };

  useEffect(() => {
    if (!undoToast) return;
    const t = window.setTimeout(() => setUndoToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [undoToast]);

  const handleUndoTrash = async () => {
    if (!undoToast) return;
    const ids = undoToast.ids;
    setUndoToast(null);
    if (!user) {
      const raw = JSON.parse(localStorage.getItem("smooth_guest_posts") || "[]");
      const updated = raw.map((p: any) =>
        ids.includes(p.id) ? { ...p, deleted_at: null } : p,
      );
      localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));
      setPosts(updated.filter((p: any) => !p.deleted_at));
      setTrashedPosts(updated.filter((p: any) => Boolean(p.deleted_at)));
      return;
    }
    await Promise.all(
      ids.map((id) =>
        fetch("/api/posts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, restore: true }),
        }),
      ),
    );
    const refreshed = await fetch("/api/posts");
    if (refreshed.ok) {
      const data = await refreshed.json();
      setPosts(data.posts || []);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    const idsArray = Array.from(selectedIds);

    if (!user) {
      try {
        const guestPostsRaw = localStorage.getItem("smooth_guest_posts") || "[]";
        const guestPosts = JSON.parse(guestPostsRaw);
        const nowIso = new Date().toISOString();
        const updated = guestPosts.map((p: any) =>
          selectedIds.has(p.id) ? { ...p, deleted_at: nowIso, pinned: false } : p,
        );
        localStorage.setItem("smooth_guest_posts", JSON.stringify(updated));
        setPosts(updated.filter((p: any) => !p.deleted_at));
        setTrashedPosts(updated.filter((p: any) => Boolean(p.deleted_at)));
        setSelectedIds(new Set());
        setIsDeleteMode(false);
        showUndoToast(idsArray);
      } catch (e) {
        console.error(e);
      }
      return;
    }

    try {
      const response = await fetch("/api/posts", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ids: idsArray }),
      });

      if (response.ok) {
        setPosts(posts.filter((p) => !selectedIds.has(p.id)));
        setSelectedIds(new Set());
        setIsDeleteMode(false);
        showUndoToast(idsArray);
      } else {
        alert("Failed to delete posts");
      }
    } catch (err) {
      console.error(err);
      alert("Error deleting posts");
    }
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "";
    const date = new Date(dateStr);
    const diffMs = Date.now() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24 && date.toDateString() === new Date().toDateString()) {
      return `${diffHr}h ago`;
    }
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const getPreviewLine = (post: Post) => {
    if (!post.content) return "";
    const titleClean = formatDisplayTitle(post.title, post.content);
    const lines = post.content.split("\n");
    for (const raw of lines) {
      const cleaned = stripMarkdownLine(raw);
      if (!cleaned || cleaned === titleClean || titleClean.startsWith(cleaned)) {
        continue;
      }
      return cleaned.length > 72 ? cleaned.slice(0, 72) + "…" : cleaned;
    }
    return "";
  };

  const groupPosts = (list: Post[]) => {
    const now = new Date();
    const todayStr = now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayStr = yesterday.toDateString();

    const groups: { label: string; items: Post[] }[] = [
      { label: "Pinned", items: [] },
      { label: "Today", items: [] },
      { label: "Yesterday", items: [] },
      { label: "Earlier", items: [] },
    ];

    for (const post of list) {
      if (post.pinned) {
        groups[0].items.push(post);
        continue;
      }
      const ts = post.updated_at || post.created_at;
      const d = ts ? new Date(ts).toDateString() : "";
      if (d === todayStr) groups[1].items.push(post);
      else if (d === yesterdayStr) groups[2].items.push(post);
      else groups[3].items.push(post);
    }

    return groups.filter((g) => g.items.length > 0);
  };

  const truncateTitle = (post: Post) => {
    const clean = formatDisplayTitle(post.title, post.content);
    const words = clean.split(/\s+/);
    if (words.length <= 8) return clean;
    return words.slice(0, 8).join(" ") + "…";
  };

  const handleItemClick = (e: React.MouseEvent, postId: string) => {
    if (isDeleteMode) {
      e.preventDefault();
      toggleSelect(postId);
    } else if (!user) {
      e.preventDefault();
      window.location.href = `/create?id=${postId}`;
    }
  };

  return (
    <TooltipProvider>
      <main
        className="max-w-[37em]"
        style={{
          margin: "0 auto",
          padding: "6rem 1.25rem 6rem 1.25rem",
          fontFamily: "var(--font-choice, var(--font-geist))",
          minHeight: "100vh",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            marginBottom: "2rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: "2.2rem",
                fontWeight: 400,
                fontFamily: "Georgia, Cambria, 'Times New Roman', serif",
                fontStyle: "italic",
                letterSpacing: "-0.01em",
                color: "var(--color-foreground)",
              }}
            >
              unmindful
            </h1>
            {user ? (
              <p
                style={{
                  margin: "0.3rem 0 0 0",
                  fontSize: "0.85rem",
                  color: "var(--color-muted-foreground)",
                }}
              >
                Welcome back,{" "}
                <span className="font-mono text-zinc-300 font-semibold">
                  {user.email.split('@')[0]}
                </span>
              </p>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.3rem" }}>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.85rem",
                    color: "var(--color-muted-foreground)",
                  }}
                >
                  write your random thought
                </p>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-medium tracking-wide">
                  {posts.length}/10 free posts
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={`/create?id=${todayId}`}
              title="Open today's daily note"
              style={{
                textDecoration: "none",
                color: "var(--color-muted-foreground)",
                fontSize: "0.85rem",
                fontWeight: 500,
                whiteSpace: "nowrap",
              }}
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Today
            </a>
            <a
              href="/create?new=true"
              style={{
                textDecoration: "none",
                padding: "0.45rem 0.95rem",
                backgroundColor: "var(--color-foreground)",
                color: "var(--color-background)",
                borderRadius: "9999px",
                fontSize: "0.85rem",
                fontWeight: 500,
                transition: "opacity 0.2s",
                whiteSpace: "nowrap",
              }}
            >
              New post
            </a>
          </div>
        </div>

        {/* Quiet underline tabs + inline tag links */}
        <div className="flex items-center justify-between gap-4 border-0 border-b border-zinc-200/80 dark:border-zinc-800 mb-1">
          <div className="flex items-center gap-5 text-[13px]">
            <button
              type="button"
              onClick={() => setViewMode("notes")}
              style={{ borderTop: 0, borderLeft: 0, borderRight: 0 }}
              className={`pb-2.5 -mb-px border-b-2 transition-colors cursor-pointer bg-transparent outline-none ${
                viewMode === "notes"
                  ? "border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100 font-medium"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
              }`}
            >
              Notes
              <span className="ml-1.5 font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                {posts.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void loadTrash()}
              style={{ borderTop: 0, borderLeft: 0, borderRight: 0 }}
              className={`pb-2.5 -mb-px border-b-2 transition-colors cursor-pointer bg-transparent outline-none ${
                viewMode === "trash"
                  ? "border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100 font-medium"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
              }`}
            >
              Trash
              {trashedPosts.length > 0 && (
                <span className="ml-1.5 font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                  {trashedPosts.length}
                </span>
              )}
            </button>
          </div>
          {viewMode === "notes" && allTags.length > 0 && (
            <div className="flex items-center gap-3 pb-2.5 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => setActiveTag(null)}
                className={`text-xs transition-colors cursor-pointer bg-transparent border-0 p-0 whitespace-nowrap ${
                  activeTag === null
                    ? "text-zinc-900 dark:text-zinc-100 font-medium"
                    : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"
                }`}
              >
                All
              </button>
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                  className={`text-xs transition-colors cursor-pointer bg-transparent border-0 p-0 whitespace-nowrap ${
                    activeTag === tag
                      ? "text-zinc-900 dark:text-zinc-100 font-medium"
                      : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 0,
            marginTop: "0.5rem",
          }}
        >
          {viewMode === "trash" ? (
            trashedPosts.length > 0 ? (
              trashedPosts.map((post) => (
                <div
                  key={post.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                    padding: "0.75rem 0",
                    borderBottom: "1px solid var(--color-border)",
                  }}
                >
                  <span className="text-sm text-zinc-400 truncate">
                    {truncateTitle(post)}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleRestorePost(post)}
                      className="flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full border border-zinc-300 dark:border-zinc-700 bg-transparent text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      title="Restore note"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePermanentDelete(post.id)}
                      className="p-1.5 rounded-full border-0 bg-transparent text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                      title="Delete forever"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div
                style={{
                  textAlign: "center",
                  padding: "3rem 1rem",
                  border: "1px dashed var(--color-border)",
                  borderRadius: "0.75rem",
                }}
              >
                <p style={{ color: "var(--color-muted-foreground)", fontSize: "0.9rem", margin: 0 }}>
                  Trash is empty. Deleted notes stay here for 30 days.
                </p>
              </div>
            )
          ) : visiblePosts.length > 0 ? (
            (() => {
              let flatIdx = -1;
              return groupPosts(visiblePosts).map((group) => (
              <div key={group.label} className="mb-4 last:mb-0">
                <div className="pt-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  {group.label}
                </div>
                {group.items.map((post) => {
                  flatIdx += 1;
                  const isFocused = flatIdx === focusedIndex;
                  const preview = getPreviewLine(post);
                  return (
                    <a
                      key={post.id}
                      href={`/posts/${post.id}`}
                      onClick={(e) => handleItemClick(e, post.id)}
                      style={{
                        textDecoration: "none",
                        display: "block",
                        padding: "0.7rem 0.4rem",
                        borderBottom: "1px solid var(--color-border)",
                        transition: "border-color 0.2s, background-color 0.15s",
                      }}
                      className={`post-item group rounded-md ${
                        isFocused ? "bg-zinc-100/80 dark:bg-zinc-900/80" : ""
                      }`}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        {/* Custom clean monochrome checkbox */}
                        <motion.div
                          initial={false}
                          animate={{
                            width: isDeleteMode ? 24 : 0,
                            opacity: isDeleteMode ? 1 : 0,
                          }}
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="overflow-hidden flex items-center shrink-0"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleSelect(post.id);
                          }}
                        >
                          <span
                            role="checkbox"
                            aria-checked={selectedIds.has(post.id)}
                            className={`w-4 h-4 rounded-[5px] border flex items-center justify-center transition-colors cursor-pointer ${
                              selectedIds.has(post.id)
                                ? "bg-zinc-900 border-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-950"
                                : "bg-transparent border-zinc-300 dark:border-zinc-700"
                            }`}
                          >
                            {selectedIds.has(post.id) && (
                              <Check className="w-3 h-3 stroke-[2.75]" />
                            )}
                          </span>
                        </motion.div>

                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "1rem",
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <h2
                                style={{
                                  margin: 0,
                                  fontSize: "1rem",
                                  fontWeight: 500,
                                  color: "var(--color-foreground)",
                                  transition: "color 0.2s",
                                }}
                                className="post-title-link truncate"
                              >
                                {truncateTitle(post)}
                              </h2>
                              {post.pinned && (
                                <Pin className="w-3 h-3 text-zinc-500 shrink-0" />
                              )}
                              {Array.isArray(post.tags) &&
                                post.tags.slice(0, 2).map((tag) => (
                                  <span
                                    key={tag}
                                    className="text-[11px] text-zinc-400 dark:text-zinc-500 shrink-0"
                                  >
                                    #{tag}
                                  </span>
                                ))}
                            </div>
                            {preview && (
                              <span className="text-[13px] text-zinc-500 dark:text-zinc-400 truncate">
                                {preview}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={(e) => void handleTogglePin(e, post)}
                              className={`p-1 rounded-md transition-opacity cursor-pointer ${
                                post.pinned
                                  ? "text-zinc-900 dark:text-zinc-100 opacity-100"
                                  : "text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-zinc-900 dark:hover:text-zinc-100"
                              }`}
                              title={post.pinned ? "Unpin note" : "Pin note"}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setShareModalPost(post);
                              }}
                              className="p-1 rounded-md text-zinc-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-zinc-900 dark:hover:text-zinc-100 transition-opacity cursor-pointer"
                              title="Share as Image Card"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <span
                              style={{
                                fontSize: "0.75rem",
                                color: "var(--color-muted-foreground)",
                                fontFamily: "var(--font-geist-mono)",
                              }}
                            >
                              {formatDate(post.updated_at || post.created_at)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </a>
                  );
                })}
              </div>
            ));
            })()
          ) : (
            <div
              style={{
                textAlign: "center",
                padding: "4rem 1rem",
                border: "1px dashed var(--color-border)",
                borderRadius: "0.75rem",
              }}
            >
              <p
                style={{
                  color: "var(--color-muted-foreground)",
                  marginBottom: "1.5rem",
                  fontSize: "0.95rem",
                }}
              >
                No posts yet. Start sharing your thoughts.
              </p>
              <a
                href="/create?new=true"
                style={{
                  textDecoration: "none",
                  padding: "0.6rem 1.25rem",
                  backgroundColor: "var(--color-foreground)",
                  color: "var(--color-background)",
                  borderRadius: "9999px",
                  fontSize: "0.85rem",
                  fontWeight: 500,
                }}
              >
                Write your first post
              </a>
            </div>
          )}
        </div>
      </main>

      {/* Shared bottom Kokonut UI Toolbar with Delete / Batch Delete logic */}
      <div className="dark fixed bottom-8 left-1/2 -translate-x-1/2 z-50 pointer-events-auto flex items-center gap-2">
        <AnimatePresence mode="wait">
          {!isDeleteMode ? (
            <motion.div
              key="normal-toolbar"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 15 }}
              transition={{ duration: 0.2 }}
            >
              <Toolbar
                defaultSelected="create"
                items={[
                  {
                    id: "create",
                    title: "New note",
                    icon: Plus,
                    showLabelAlways: true,
                    onClick: () => (window.location.href = "/create?new=true"),
                  },
                  {
                    id: "settings",
                    title: "Reader Settings",
                    icon: Sliders,
                    customElement: (
                      <DropdownMenu open={isSlidersOpen} onOpenChange={setIsSlidersOpen}>
                        <DropdownMenuTrigger
                          render={
                            <button
                              type="button"
                              title="Reader settings"
                              aria-label="Reader settings"
                              className="flex items-center justify-center rounded-full p-2 text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100 transition-colors cursor-pointer outline-none border-0 bg-transparent select-none"
                            />
                          }
                        >
                          <Sliders className="size-4 shrink-0" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          className="w-60 bg-[#111113] border border-zinc-800 shadow-2xl text-zinc-100 rounded-xl p-3.5 flex flex-col gap-3.5"
                          align="center"
                          sideOffset={12}
                        >
                          {/* Font family selection */}
                          <div className="flex flex-col gap-1.5">
                            <span className="text-[11px] text-zinc-400 font-medium">
                              Font
                            </span>
                            <div className="grid grid-cols-2 gap-1 bg-zinc-900 p-1 rounded-lg">
                              <button
                                type="button"
                                onClick={() => handleFontChange("sans")}
                                className={`py-1.5 px-2.5 rounded-md text-xs font-medium border-0 outline-none cursor-pointer transition-colors ${
                                  fontFamily === "sans"
                                    ? "bg-zinc-800 text-zinc-50"
                                    : "bg-transparent text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                Sans
                              </button>
                              <button
                                type="button"
                                onClick={() => handleFontChange("serif")}
                                className={`py-1.5 px-2.5 rounded-md text-xs font-medium border-0 outline-none cursor-pointer transition-colors ${
                                  fontFamily === "serif"
                                    ? "bg-zinc-800 text-zinc-50"
                                    : "bg-transparent text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                Serif
                              </button>
                            </div>
                          </div>

                          {/* Font Size slider */}
                          <div className="flex flex-col gap-1.5">
                            <div className="flex justify-between items-center text-[11px]">
                              <span className="text-zinc-400 font-medium">
                                Text size
                              </span>
                              <span className="font-mono text-zinc-300">
                                {fontSize}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min="13"
                              max="22"
                              value={fontSize}
                              onChange={(e) => handleSizeChange(parseInt(e.target.value))}
                              className="w-full accent-zinc-100 bg-zinc-800 h-1 rounded-lg appearance-none cursor-pointer"
                            />
                          </div>

                          {/* Reading Width slider */}
                          <div className="flex flex-col gap-1.5">
                            <div className="flex justify-between items-center text-[11px]">
                              <span className="text-zinc-400 font-medium">
                                Width
                              </span>
                              <span className="font-mono text-zinc-300">
                                {readingWidth}em
                              </span>
                            </div>
                            <input
                              type="range"
                              min="28"
                              max="46"
                              value={readingWidth}
                              onChange={(e) => handleWidthChange(parseInt(e.target.value))}
                              className="w-full accent-zinc-100 bg-zinc-800 h-1 rounded-lg appearance-none cursor-pointer"
                            />
                          </div>

                          <Separator className="bg-zinc-800/80" />

                          <button
                            type="button"
                            onClick={handleReset}
                            className="w-full py-1 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors border-0 bg-transparent outline-none cursor-pointer text-center"
                          >
                            Reset defaults
                          </button>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ),
                  },
                  {
                    id: "delete-mode",
                    title: "Delete Posts",
                    icon: Trash2,
                    iconClassName: "text-red-400",
                    onClick: () => setIsDeleteMode(true),
                  },
                  {
                    id: "auth",
                    title: user ? "Sign Out" : "Sign In",
                    icon: user ? LogOut : LogIn,
                    showLabelAlways: true,
                    iconClassName: user ? "text-red-400" : undefined,
                    onClick: user ? handleLogout : () => (window.location.href = "/auth"),
                  },
                ]}
                toggleButton={{
                  iconOn: Sun,
                  iconOff: Moon,
                  labelOn: "Light",
                  labelOff: "Dark",
                  isToggled: !isDark,
                  onToggle: toggleTheme,
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="delete-toolbar"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 15 }}
              transition={{ duration: 0.2 }}
            >
              <Toolbar
                items={[
                  {
                    id: "batch-delete",
                    title: `Delete (${selectedIds.size})`,
                    icon: Trash2,
                    iconClassName: "text-red-400",
                    onClick: handleBatchDelete,
                  },
                  {
                    id: "cancel-delete",
                    title: "Cancel",
                    icon: X,
                    onClick: () => {
                      setIsDeleteMode(false);
                      setSelectedIds(new Set());
                    },
                  },
                ]}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {undoToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-full bg-zinc-900 text-zinc-100 border border-zinc-800 shadow-xl text-xs">
          <span>{undoToast.label}</span>
          <button
            type="button"
            onClick={() => void handleUndoTrash()}
            className="font-medium text-white underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
          >
            Undo
          </button>
        </div>
      )}
      {shareModalPost && (
        <Suspense fallback={null}>
          <ShareCardModal
            isOpen={!!shareModalPost}
            onClose={() => setShareModalPost(null)}
            postId={shareModalPost.id}
            shareSlug={shareModalPost.share_slug ?? null}
            isGuest={!user}
            title={shareModalPost.title || ""}
            content={shareModalPost.content || ""}
            author={user ? user.email.split("@")[0] : "guest"}
            onShareSlugChange={(id, slug) => {
              setPosts((prev) =>
                prev.map((p) => (p.id === id ? { ...p, share_slug: slug } : p)),
              );
            }}
          />
        </Suspense>
      )}
    </TooltipProvider>
  );
}
