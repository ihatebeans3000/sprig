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
  /** Second input field (e.g. remote URL). Required unless optional; multiline takes several lines (⌘↵ confirms there). */
  extra?: { label: string; initial?: string; placeholder?: string; optional?: boolean; multiline?: boolean };
}

/** A confirmation with checkboxes (e.g. "Also delete it on origin"). Answers with each box's state, or null if cancelled. */
export interface ChoicesRequest extends ConfirmRequest {
  choices: { label: string; initial: boolean }[];
}

export type FormValues = Record<string, string | boolean>;

export type FormField =
  | { kind: "select"; key: string; label: string; options: { value: string; label: string }[] }
  | { kind: "text"; key: string; label: string; placeholder?: string }
  | { kind: "check"; key: string; label: string };

/** Options for a git action (push, pull, merge…): fields, then the button. Answers with the values, or null if cancelled. */
export interface FormRequest extends ConfirmRequest {
  fields: FormField[];
  initial: FormValues;
  /** Values that follow others (the target name follows the branch). Gets the values after a change and the key that changed. */
  adjust?: (values: FormValues, changed: string) => FormValues;
  /** A line under the fields that follows the values: what will happen, or a warning. */
  note?: (values: FormValues) => string;
  /** The confirm button turns red for these values (a force push). */
  isDanger?: (values: FormValues) => boolean;
}

export const textOf = (values: FormValues, key: string): string => (typeof values[key] === "string" ? (values[key] as string) : "");
export const isOn = (values: FormValues, key: string): boolean => values[key] === true;

export interface PromptAnswer {
  value: string;
  option: boolean;
  extra: string;
}

export type OpenDialog =
  | { kind: "confirm"; request: ConfirmRequest; resolve: (ok: boolean) => void }
  | { kind: "prompt"; request: PromptRequest; resolve: (answer: PromptAnswer | null) => void }
  | { kind: "choices"; request: ChoicesRequest; resolve: (checked: boolean[] | null) => void }
  | { kind: "form"; request: FormRequest; resolve: (values: FormValues | null) => void };

interface DialogValue {
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  prompt: (request: PromptRequest) => Promise<PromptAnswer | null>;
  choose: (request: ChoicesRequest) => Promise<boolean[] | null>;
  form: (request: FormRequest) => Promise<FormValues | null>;
}

const DialogContext = createContext<DialogValue | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const value = useMemo<DialogValue>(() => ({
    confirm: (request) => new Promise((resolve) => setOpen({ kind: "confirm", request, resolve })),
    prompt: (request) => new Promise((resolve) => setOpen({ kind: "prompt", request, resolve })),
    choose: (request) => new Promise((resolve) => setOpen({ kind: "choices", request, resolve })),
    form: (request) => new Promise((resolve) => setOpen({ kind: "form", request, resolve })),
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
