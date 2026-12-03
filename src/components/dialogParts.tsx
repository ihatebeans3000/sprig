// Pieces shared by the dialog bodies: the Cancel / confirm buttons and Esc / Enter keys.
import { useEffect } from "react";

interface DialogButtonsProps {
  request: { confirmLabel: string; danger?: boolean };
  onCancel: () => void;
  onOk: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function DialogButtons({ request, onCancel, onOk, disabled, autoFocus }: DialogButtonsProps) {
  return (
    <div className="dialog__buttons">
      <button className="btn" onClick={onCancel}>Cancel</button>
      <button className={request.danger ? "btn btn--danger" : "btn btn--primary"} disabled={disabled}
        autoFocus={autoFocus} onClick={onOk}>{request.confirmLabel}</button>
    </div>
  );
}

/** Enter in a several-line field starts a new line there; ⌘↵ (Ctrl+↵) still confirms. */
const isNewLine = (e: KeyboardEvent) => e.target instanceof HTMLTextAreaElement && !e.metaKey && !e.ctrlKey;

export function useEscapeAndEnter(onEscape: () => void, onEnter: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEscape();
      else if (e.key === "Enter" && !e.isComposing && !isNewLine(e)) onEnter();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onEscape, onEnter]);
}
