import { useEffect, useRef, useState } from "react";
import type { OpenDialog, PromptRequest } from "@/context/DialogContext";

interface DialogViewProps {
  dialog: OpenDialog;
  onClose: () => void;
}

/** Small centered dialog. Enter confirms, Esc cancels. */
export function DialogView({ dialog, onClose }: DialogViewProps) {
  const cancel = () => {
    if (dialog.kind === "confirm") dialog.resolve(false);
    else dialog.resolve(null);
    onClose();
  };
  const body = dialog.kind === "confirm" ? <ConfirmBody dialog={dialog} onClose={onClose} onCancel={cancel} />
    : dialog.kind === "choices" ? <ChoicesBody dialog={dialog} onClose={onClose} onCancel={cancel} />
    : <PromptBody dialog={dialog} onClose={onClose} onCancel={cancel} />;
  return (
    <div className="overlay" onMouseDown={cancel}>
      <div className="dialog" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="dialog__title">{dialog.request.title}</h2>
        {dialog.request.message && <p className="dialog__message">{dialog.request.message}</p>}
        {body}
      </div>
    </div>
  );
}

interface BodyProps<K extends OpenDialog["kind"]> {
  dialog: Extract<OpenDialog, { kind: K }>;
  onClose: () => void;
  onCancel: () => void;
}

function ConfirmBody({ dialog, onClose, onCancel }: BodyProps<"confirm">) {
  const ok = () => {
    dialog.resolve(true);
    onClose();
  };
  useEscapeAndEnter(onCancel, ok);
  return <DialogButtons request={dialog.request} onCancel={onCancel} onOk={ok} autoFocus />;
}

/** Checkboxes above the buttons; the answer is each box's state. */
function ChoicesBody({ dialog, onClose, onCancel }: BodyProps<"choices">) {
  const [checked, setChecked] = useState(() => dialog.request.choices.map((c) => c.initial));
  const ok = () => { dialog.resolve(checked); onClose(); };
  useEscapeAndEnter(onCancel, ok);
  const toggle = (at: number, isOn: boolean) => setChecked((all) => all.map((v, i) => (i === at ? isOn : v)));
  return (
    <>
      <div className="dialog__choices">
        {dialog.request.choices.map((c, i) => (
          <label key={c.label} className="check">
            <input type="checkbox" checked={checked[i]} onChange={(e) => toggle(i, e.target.checked)} />{c.label}
          </label>
        ))}
      </div>
      <DialogButtons request={dialog.request} onCancel={onCancel} onOk={ok} autoFocus />
    </>
  );
}

/** Prompt dialog values. Opens with the first field selected. */
function usePromptState(request: PromptRequest) {
  const [value, setValue] = useState(request.initial ?? "");
  const [option, setOption] = useState(request.option?.initial ?? false);
  const [extra, setExtra] = useState(request.extra?.initial ?? "");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.select(); }, []);
  const isReady = !!value.trim() && (!request.extra || !!extra.trim());
  return { value, setValue, option, setOption, extra, setExtra, input, isReady };
}

function PromptBody({ dialog, onClose, onCancel }: BodyProps<"prompt">) {
  const { request } = dialog;
  const { value, setValue, option, setOption, extra, setExtra, input, isReady } = usePromptState(request);
  const ok = () => {
    if (!isReady) return;
    dialog.resolve({ value: value.trim(), option, extra: extra.trim() });
    onClose();
  };
  useEscapeAndEnter(onCancel, ok);
  return (
    <>
      <PromptFields request={request} input={input} value={value} onValue={setValue} option={option} onOption={setOption} />
      {request.extra && <ExtraField extra={request.extra} value={extra} onValue={setExtra} />}
      <DialogButtons request={request} onCancel={onCancel} onOk={ok} disabled={!isReady} />
    </>
  );
}

interface PromptFieldsProps {
  request: PromptRequest;
  input: React.RefObject<HTMLInputElement | null>;
  value: string;
  onValue: (v: string) => void;
  option: boolean;
  onOption: (v: boolean) => void;
}

function PromptFields({ request, input, value, onValue, option, onOption }: PromptFieldsProps) {
  return (
    <>
      <label className="field">
        <span className="field__label">{request.label}</span>
        <input ref={input} className="input" value={value} placeholder={request.placeholder}
          autoFocus spellCheck={false} onChange={(e) => onValue(e.target.value)} />
      </label>
      {request.option && (
        <label className="check">
          <input type="checkbox" checked={option} onChange={(e) => onOption(e.target.checked)} />
          {request.option.label}
        </label>
      )}
    </>
  );
}

function ExtraField({ extra, value, onValue }: { extra: NonNullable<PromptRequest["extra"]>; value: string; onValue: (v: string) => void }) {
  return (
    <label className="field">
      <span className="field__label">{extra.label}</span>
      <input className="input" value={value} placeholder={extra.placeholder} spellCheck={false} onChange={(e) => onValue(e.target.value)} />
    </label>
  );
}

interface DialogButtonsProps {
  request: { confirmLabel: string; danger?: boolean };
  onCancel: () => void;
  onOk: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
}

function DialogButtons({ request, onCancel, onOk, disabled, autoFocus }: DialogButtonsProps) {
  return (
    <div className="dialog__buttons">
      <button className="btn" onClick={onCancel}>Cancel</button>
      <button className={request.danger ? "btn btn--danger" : "btn btn--primary"} disabled={disabled}
        autoFocus={autoFocus} onClick={onOk}>{request.confirmLabel}</button>
    </div>
  );
}

function useEscapeAndEnter(onEscape: () => void, onEnter: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEscape();
      else if (e.key === "Enter" && !e.isComposing) onEnter();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onEscape, onEnter]);
}
