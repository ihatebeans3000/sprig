// Confirm and prompt dialogs as Promises. Use like await confirm(...).
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { DialogView } from "@/components/Dialog";

export interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
}

export interface PromptRequest extends ConfirmRequest {
  label: string;
  initial?: string;
  placeholder?: string;
  /** One checkbox (e.g. "Check out after creating"). */
  option?: { label: string; initial: boolean };
  /** Second input field (e.g. remote URL). Required when present. */
  extra?: { label: string; initial?: string; placeholder?: string };
}

export interface PromptAnswer {
  value: string;
  option: boolean;
  extra: string;
}

export type OpenDialog =
  | { kind: "confirm"; request: ConfirmRequest; resolve: (ok: boolean) => void }
  | { kind: "prompt"; request: PromptRequest; resolve: (answer: PromptAnswer | null) => void };

interface DialogValue {
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  prompt: (request: PromptRequest) => Promise<PromptAnswer | null>;
}

const DialogContext = createContext<DialogValue | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const confirm = useCallback(
    (request: ConfirmRequest) => new Promise<boolean>((resolve) => setOpen({ kind: "confirm", request, resolve })),
    [],
  );
  const prompt = useCallback(
    (request: PromptRequest) => new Promise<PromptAnswer | null>((resolve) => setOpen({ kind: "prompt", request, resolve })),
    [],
  );
  return (
    <DialogContext.Provider value={{ confirm, prompt }}>
      {children}
      {open && <DialogView dialog={open} onClose={() => setOpen(null)} />}
    </DialogContext.Provider>
  );
}

export function useDialogs(): DialogValue {
  const value = useContext(DialogContext);
  if (!value) throw new Error("useDialogs needs DialogProvider");
  return value;
}
