import type { ToastMessage } from "@/hooks/useToast";

export function Toast({ toast, onDismiss }: { toast: ToastMessage | null; onDismiss: () => void }) {
  if (!toast) return null;
  return (
    <div className={toast.tone === "ok" ? "toast toast--ok" : "toast"} role="status" onClick={onDismiss}>
      {toast.text}
      {toast.action && <button className="toast__action" onClick={(e) => { e.stopPropagation(); onDismiss(); toast.action?.run(); }}>{toast.action.label}</button>}
    </div>
  );
}
