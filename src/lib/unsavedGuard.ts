// Single place that asks before leaving a screen with unsaved edits. While the editor has edits, it registers an ask function;
// whatever switches file, view, tab or repo awaits confirmLeave() first (false = don't switch).

// The backend is told too, so ⌘Q quits at once without edits and asks first with them.
import { recoverApi } from "@/lib/apiRecover";

type Check = () => Promise<boolean>;

let current: Check | null = null;

function setCurrent(check: Check | null) {
  if ((current === null) !== (check === null)) void recoverApi.setUnsaved(check !== null);
  current = check;
}

/** Registers the ask function. The returned function unregisters it (no-op if already replaced by another). */
export function setUnsavedCheck(check: Check): () => void {
  setCurrent(check);
  return () => {
    if (current === check) setCurrent(null);
  };
}

/** true if it's OK to leave. Doesn't ask without edits. Once the user picks "Discard", follow-up switches don't ask again. */
export async function confirmLeave(): Promise<boolean> {
  const check = current;
  if (!check) return true;
  const ok = await check();
  if (ok && current === check) setCurrent(null);
  return ok;
}
