const BLOCKED_TAG_BLOCKS = /<(script|style|iframe|object|embed|svg|math|form|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const BLOCKED_SELF_CLOSING_TAGS = /<\/?(script|style|iframe|object|embed|svg|math|form|template|noscript|link|meta|base)\b[^>]*\/?>/gi;
const EVENT_HANDLER_ATTRS = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi;
const UNSAFE_URL_ATTRS = /\s+(href|src|xlink:href|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

function isSafeUrl(raw: string): boolean {
  const cleaned = raw.replace(/[\u0000-\u0020\u007f]+/g, '').toLowerCase();
  if (!cleaned) return true;
  if (
    cleaned.startsWith('javascript:') ||
    cleaned.startsWith('vbscript:') ||
    cleaned.startsWith('data:')
  ) {
    return false;
  }
  return true;
}

/**
 * Minimal HTML sanitizer for server-rendered markdown output.
 * Strips executable/embedded tags, inline event handlers, and unsafe URL schemes.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return '';

  return html
    .replace(BLOCKED_TAG_BLOCKS, '')
    .replace(BLOCKED_SELF_CLOSING_TAGS, '')
    .replace(EVENT_HANDLER_ATTRS, '')
    .replace(UNSAFE_URL_ATTRS, (match, attr: string, dq?: string, sq?: string, bare?: string) => {
      const value = dq ?? sq ?? bare ?? '';
      return isSafeUrl(value) ? match : ` ${attr}="#"`;
    });
}
