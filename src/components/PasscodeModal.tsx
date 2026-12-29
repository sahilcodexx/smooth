import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import Password from "./ui/password";

interface PasscodeModalProps {
  open: boolean;
  mode: "set" | "unlock" | "restore";
  error?: string;
  onSubmit: (pin: string) => Promise<boolean>;
  onClose: () => void;
}

export function PasscodeModal({
  open,
  mode,
  onSubmit,
  onClose,
}: PasscodeModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const helperText =
    mode === "set"
      ? "Enter a 6-digit passcode to lock this note"
      : mode === "restore"
        ? "Enter your 6-digit passcode to restore snapshot"
        : "Enter your 6-digit passcode to unlock this note";

  const successText =
    mode === "set" ? "Note locked." : "Code verified successfully.";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[220] flex flex-col items-center justify-center p-4 pb-20 bg-black/55 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close passcode dialog"
            className="fixed top-6 right-6 p-2 rounded-full bg-zinc-900/80 border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full flex justify-center"
          >
            <Password
              onVerify={onSubmit}
              onSuccess={() => onClose()}
              helperText={helperText}
              successText={successText}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
