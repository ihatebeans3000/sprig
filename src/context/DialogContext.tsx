// Confirm and prompt dialogs as Promises. Use like await confirm(...).
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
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

/** A confirmation with checkboxes (e.g. "Also delete it on origin"). Answers with each box's state, or null if cancelled. */
export interface ChoicesRequest extends ConfirmRequest {
  choices: { label: string; initial: boolean }[];
}

export interface PromptAnswer {
  value: string;
  option: boolean;
  extra: string;
}

export type OpenDialog =
  | { kind: "confirm"; request: ConfirmRequest; resolve: (ok: boolean) => void }
  | { kind: "prompt"; request: PromptRequest; resolve: (answer: PromptAnswer | null) => void }
  | { kind: "choices"; request: ChoicesRequest; resolve: (checked: boolean[] | null) => void };

interface DialogValue {
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  prompt: (request: PromptRequest) => Promise<PromptAnswer | null>;
  choose: (request: ChoicesRequest) => Promise<boolean[] | null>;
}

const DialogContext = createContext<DialogValue | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const value = useMemo<DialogValue>(() => ({
    confirm: (request) => new Promise((resolve) => setOpen({ kind: "confirm", request, resolve })),
    prompt: (request) => new Promise((resolve) => setOpen({ kind: "prompt", request, resolve })),
    choose: (request) => new Promise((resolve) => setOpen({ kind: "choices", request, resolve })),
  }), []);
  return (
    <DialogContext.Provider value={value}>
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
