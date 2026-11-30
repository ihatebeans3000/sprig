import type { ToastMessage } from "@/hooks/useToast";

export function Toast({ toast, onDismiss }: { toast: ToastMessage | null; onDismiss: () => void }) {
  if (!toast) return null;
  return (
    <div className={toast.tone === "ok" ? "toast toast--ok" : "toast"} role="status" onClick={onDismiss}>
      {toast.text}
    </div>
  );
}
