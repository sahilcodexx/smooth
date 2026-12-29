/**
 * Strip markdown syntax from a single line of text so note titles read cleanly.
 */
export function stripMarkdownLine(line: string): string {
  return line
    // Remove HTML tags and non-breaking spaces (e.g. preserved blank lines)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    // Remove markdown images entirely (avoids showing data:image/png;base64...)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    // Unwrap markdown links: [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    // Remove heading, blockquote, and list markers (including checkboxes)
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)/, "")
    // Remove inline formatting markers (**bold**, *italic*, __, _, ~~, `)
    .replace(/(\*\*|__|\*|_|~~|`)/g, "")
    // Collapse extra whitespace
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Derive a clean, plain-text first-sentence title from markdown content.
 */
export function getTitleFromContent(content: string, fallbackId: string): string {
  if (content.trim().startsWith("ENC:v1:")) {
    return "Locked note";
  }
  const lines = content.split("\n");
  for (const raw of lines) {
    const cleaned = stripMarkdownLine(raw);
    if (!cleaned) continue;
    const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0]?.trim() || cleaned;
    return firstSentence.replace(/[.!?]+$/, "").trim() || firstSentence;
  }

  if (/!\[[^\]]*\]\(/.test(content)) {
    return "Image note";
  }
  return `Note ${fallbackId}`;
}

/**
 * Clean an existing stored title for display (handles already-saved notes
 * whose titles still contain markdown or base64 image strings).
 */
export function formatDisplayTitle(title?: string, content?: string): string {
  if (
    (title && title.trim().startsWith("ENC:v1:")) ||
    (content && content.trim().startsWith("ENC:v1:"))
  ) {
    return "Locked note";
  }
  const cleaned = title ? stripMarkdownLine(title) : "";
  if (cleaned) {
    const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0]?.trim() || cleaned;
    return firstSentence.replace(/[.!?]+$/, "").trim() || firstSentence;
  }

  if (content) {
    return getTitleFromContent(content, "draft");
  }
  if (title && /!\[[^\]]*\]\(|data:image\//.test(title)) {
    return "Image note";
  }
  return "Untitled Note";
}
