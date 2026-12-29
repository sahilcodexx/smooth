import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Download, Copy, Check, Link2 } from "lucide-react";
import { toPng } from "html-to-image";
import { formatDisplayTitle, stripMarkdownLine } from "../lib/title";

interface ShareCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId?: string;
  shareSlug?: string | null;
  isGuest?: boolean;
  title: string;
  content: string;
  author?: string;
  onShareSlugChange?: (postId: string, slug: string | null) => void;
}

const THEMES = {
  dark: {
    label: "Dark",
    swatch: "bg-[#111113] border-zinc-700",
    bg: "bg-[#0e0e10]",
    border: "border-zinc-800/90",
    text: "text-zinc-100",
    muted: "text-zinc-400",
    rule: "border-zinc-800/80",
  },
  paper: {
    label: "Paper",
    swatch: "bg-[#faf8f4] border-zinc-300",
    bg: "bg-[#faf8f4]",
    border: "border-zinc-200",
    text: "text-zinc-900",
    muted: "text-zinc-600",
    rule: "border-zinc-200",
  },
  sepia: {
    label: "Sepia",
    swatch: "bg-[#f2ebe1] border-[#d6cbb9]",
    bg: "bg-[#f2ebe1]",
    border: "border-[#e0d5c4]",
    text: "text-[#2c241d]",
    muted: "text-[#6b5d4f]",
    rule: "border-[#ded2c0]",
  },
  midnight: {
    label: "Midnight",
    swatch: "bg-[#0b1020] border-slate-700",
    bg: "bg-[#0b1020]",
    border: "border-slate-800",
    text: "text-slate-100",
    muted: "text-slate-400",
    rule: "border-slate-800/90",
  },
} as const;

type ThemeKey = keyof typeof THEMES;

export function ShareCardModal({
  isOpen,
  onClose,
  postId,
  shareSlug: initialShareSlug = null,
  isGuest = false,
  title,
  content: initialContent,
  author = "guest",
  onShareSlugChange,
}: ShareCardModalProps) {
  const [theme, setTheme] = useState<ThemeKey>("dark");
  const [copiedImage, setCopiedImage] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [isSharingLink, setIsSharingLink] = useState(false);
  const [loadedContent, setLoadedContent] = useState(initialContent);
  const [shareSlug, setShareSlug] = useState<string | null>(initialShareSlug);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setShareSlug(initialShareSlug);
    setLinkError("");
    setCopiedLink(false);
    setCopiedImage(false);
  }, [postId, initialShareSlug, isOpen]);

  useEffect(() => {
    setLoadedContent(initialContent);
    if (!isOpen || isGuest || !postId || initialContent) return;
    let active = true;
    fetch(`/api/posts?id=${encodeURIComponent(postId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.post?.content) {
          setLoadedContent(data.post.content);
        }
        if (active && data?.post?.share_slug) {
          setShareSlug(data.post.share_slug);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, isGuest, postId, initialContent]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const displayTitle = formatDisplayTitle(title, loadedContent);
  const rawLines = (loadedContent || "")
    .split("\n")
    .map(stripMarkdownLine)
    .filter(Boolean);

  // Skip the first line if it matches/duplicates the heading so the card never repeats itself
  const bodyLines =
    rawLines.length > 0 &&
    (rawLines[0] === displayTitle ||
      rawLines[0].startsWith(displayTitle) ||
      displayTitle.startsWith(rawLines[0]))
      ? rawLines.slice(1)
      : rawLines;

  const joinedBody = bodyLines.join(" ").trim();
  const displayExcerpt =
    joinedBody.length > 260 ? joinedBody.slice(0, 260).trim() + "…" : joinedBody;

  const handleDownload = async () => {
    if (!cardRef.current) return;
    try {
      setIsExporting(true);
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 3,
      });
      const link = document.createElement("a");
      const slug =
        displayTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "note";
      link.download = `${slug}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error("Failed to export image:", err);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyImage = async () => {
    if (!cardRef.current) return;
    try {
      setIsExporting(true);
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 3,
      });
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blob }),
      ]);
      setCopiedImage(true);
      setTimeout(() => setCopiedImage(false), 2000);
    } catch (err) {
      console.error("Failed to copy image:", err);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyLink = async () => {
    if (isGuest) {
      setLinkError("Sign in to share a public read-only link.");
      return;
    }
    if (!postId) return;

    try {
      setIsSharingLink(true);
      setLinkError("");
      let slug = shareSlug;

      if (!slug) {
        const res = await fetch("/api/posts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: postId, share: true }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.share_slug) {
          throw new Error(data.error || "Could not create share link.");
        }
        slug = data.share_slug as string;
        setShareSlug(slug);
        onShareSlugChange?.(postId, slug);
      }

      const shareUrl = `${window.location.origin}/s/${slug}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch (err: any) {
      setLinkError(err?.message || "Failed to copy link.");
    } finally {
      setIsSharingLink(false);
    }
  };

  const handleStopSharing = async () => {
    if (isGuest || !postId || !shareSlug) return;
    try {
      setIsSharingLink(true);
      setLinkError("");
      const res = await fetch("/api/posts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: postId, share: false }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not stop sharing.");
      }
      setShareSlug(null);
      setCopiedLink(false);
      onShareSlugChange?.(postId, null);
    } catch (err: any) {
      setLinkError(err?.message || "Failed to stop sharing.");
    } finally {
      setIsSharingLink(false);
    }
  };

  const currentTheme = THEMES[theme];

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 8 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[#111113] border border-zinc-800 text-zinc-100 w-full max-w-[490px] rounded-2xl p-5 shadow-2xl flex flex-col gap-5"
        >
          {/* Header */}
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-sm text-zinc-100 tracking-tight m-0">
              Share note
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close share dialog"
              className="text-zinc-400 hover:text-zinc-100 transition-colors p-1 rounded-lg hover:bg-zinc-800 cursor-pointer border-0 bg-transparent"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Card preview */}
          <div className="flex justify-center overflow-x-auto">
            <div
              ref={cardRef}
              className={`w-[440px] min-h-[240px] p-9 rounded-2xl border flex flex-col justify-between transition-colors duration-200 ${currentTheme.bg} ${currentTheme.border} ${currentTheme.text}`}
            >
              <div className="flex flex-col gap-3.5 my-auto">
                <h4
                  className="text-[21px] font-normal leading-[1.32] tracking-[-0.015em] m-0"
                  style={{
                    fontFamily: "Georgia, Cambria, 'Times New Roman', serif",
                  }}
                >
                  {displayTitle}
                </h4>

                {displayExcerpt && (
                  <p
                    className={`text-[14px] leading-[1.55] m-0 ${currentTheme.muted}`}
                  >
                    {displayExcerpt}
                  </p>
                )}
              </div>

              <div
                className={`flex items-center justify-between pt-5 mt-7 border-t ${currentTheme.rule}`}
              >
                <span className={`text-xs font-medium ${currentTheme.muted}`}>
                  {author}
                </span>
                <span
                  className={`text-[11px] italic opacity-60`}
                  style={{
                    fontFamily: "Georgia, Cambria, 'Times New Roman', serif",
                  }}
                >
                  unmindful
                </span>
              </div>
            </div>
          </div>

          {/* Theme swatches */}
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-400">Card style</span>
            <div className="flex items-center gap-2">
              {(Object.keys(THEMES) as ThemeKey[]).map((key) => {
                const isActive = theme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTheme(key)}
                    title={THEMES[key].label}
                    className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                      THEMES[key].swatch
                    } ${
                      isActive
                        ? "ring-2 ring-zinc-100 ring-offset-2 ring-offset-[#111113] scale-105"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {linkError && (
            <p className="text-xs text-zinc-400 m-0 -mt-2">{linkError}</p>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                disabled={isSharingLink}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer bg-transparent border border-zinc-800 disabled:opacity-50"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Link copied
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" />
                    {isSharingLink ? "Working…" : "Copy link"}
                  </>
                )}
              </button>
              {!isGuest && shareSlug && (
                <button
                  type="button"
                  onClick={() => void handleStopSharing()}
                  disabled={isSharingLink}
                  className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors cursor-pointer bg-transparent border-0 p-1 disabled:opacity-50"
                >
                  Stop sharing
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyImage()}
                disabled={isExporting}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-200 bg-zinc-800/80 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer border-0 disabled:opacity-50"
              >
                {copiedImage ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy image
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={isExporting}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-zinc-100 hover:bg-white text-zinc-950 rounded-lg transition-colors cursor-pointer border-0 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {isExporting ? "Saving…" : "Download PNG"}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
