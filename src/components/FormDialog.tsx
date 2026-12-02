// Body of an options dialog (push, pull, merge…): selects, text fields and checkboxes, a line that follows the values,
// and the buttons. Enter confirms, Esc cancels.
import { useState } from "react";
import type { BodyProps } from "@/components/Dialog";
import { DialogButtons, useEscapeAndEnter } from "@/components/dialogParts";
import type { FormField, FormValues } from "@/context/DialogContext";

function FieldView({ field, values, onChange }: { field: FormField; values: FormValues; onChange: (key: string, v: string | boolean) => void }) {
  const value = values[field.key];
  if (field.kind === "check") {
    return (
      <label className="check">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(field.key, e.target.checked)} />{field.label}
      </label>
    );
  }
  const text = typeof value === "string" ? value : "";
  return (
    <label className="field">
      <span className="field__label">{field.label}</span>
      {field.kind === "select"
        ? <select className="input select" value={text} onChange={(e) => onChange(field.key, e.target.value)}>{field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : <input className="input" value={text} placeholder={field.placeholder} spellCheck={false} onChange={(e) => onChange(field.key, e.target.value)} />}
    </label>
  );
}

export function FormBody({ dialog, onClose, onCancel }: BodyProps<"form">) {
  const { request } = dialog;
  const [values, setValues] = useState<FormValues>(request.initial);
  const change = (key: string, v: string | boolean) => {
    const next = { ...values, [key]: v };
    setValues(request.adjust ? request.adjust(next, key) : next);
  };
  const ok = () => { dialog.resolve(values); onClose(); };
  useEscapeAndEnter(onCancel, ok);
  const note = request.note?.(values);
  return (
    <>
      <div className="dialog__form">{request.fields.map((f) => <FieldView key={f.key} field={f} values={values} onChange={change} />)}</div>
      {note && <p className="dialog__note">{note}</p>}
      <DialogButtons request={{ ...request, danger: request.isDanger?.(values) ?? request.danger }} onCancel={onCancel} onOk={ok} autoFocus />
    </>
  );
}
