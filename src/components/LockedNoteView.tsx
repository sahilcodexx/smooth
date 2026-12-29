import { useState } from "react";
import { marked } from "marked";
import Password from "./ui/password";
import { decryptNote } from "../lib/crypto";
import { sanitizeHtml } from "../lib/sanitize";

interface LockedNoteViewProps {
  encryptedContent: string;
  helperText?: string;
}

/**
 * Renders the user's exact Password verification component for locked notes on
 * /posts/[id] and public share links (/s/[slug]). Decrypts purely client-side
 * so ciphertext is never shown on screen.
 */
export function LockedNoteView({
  encryptedContent,
  helperText = "Enter your 6-digit passcode to read this note",
}: LockedNoteViewProps) {
  const [html, setHtml] = useState<string | null>(null);

  if (html !== null) {
    return (
      <article
        className="typeset typeset-article max-w-[37em]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <div className="min-h-[45vh] flex flex-col items-center justify-center py-12">
      <Password
        helperText={helperText}
        successText="Unlocked."
        onVerify={async (pin) => {
          try {
            const plain = await decryptNote(encryptedContent, pin);
            const rendered = await marked.parse(plain, {
              breaks: true,
              gfm: true,
            });
            setHtml(sanitizeHtml(rendered));
            return true;
          } catch {
            return false;
          }
        }}
      />
    </div>
  );
}
