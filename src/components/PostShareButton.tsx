import { useState, lazy, Suspense } from "react";

const ShareCardModal = lazy(() =>
  import("./ShareCardModal").then((m) => ({ default: m.ShareCardModal })),
);

interface PostShareButtonProps {
  postId: string;
  title: string;
  content: string;
  author: string;
  shareSlug?: string | null;
}

export function PostShareButton({
  postId,
  title,
  content,
  author,
  shareSlug: initialSlug = null,
}: PostShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [shareSlug, setShareSlug] = useState<string | null>(initialSlug);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          padding: "0.45rem 0.9rem",
          backgroundColor: "transparent",
          color: "var(--color-muted-foreground)",
          border: "1px solid var(--color-border)",
          borderRadius: "9999px",
          fontSize: "0.85rem",
          fontWeight: 500,
          fontFamily: "var(--font-inter)",
          cursor: "pointer",
        }}
        className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
      >
        Share
      </button>
      {open && (
        <Suspense fallback={null}>
          <ShareCardModal
            isOpen={open}
            onClose={() => setOpen(false)}
            postId={postId}
            shareSlug={shareSlug}
            title={title}
            content={content}
            author={author}
            onShareSlugChange={(_id, slug) => setShareSlug(slug)}
          />
        </Suspense>
      )}
    </>
  );
}
