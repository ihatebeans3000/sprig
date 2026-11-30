// Single place that asks before leaving a screen with unsaved edits. While the editor has edits, it registers an ask function;
// whatever switches file, view, tab or repo awaits confirmLeave() first (false = don't switch).

type Check = () => Promise<boolean>;

let current: Check | null = null;

/** Registers the ask function. The returned function unregisters it (no-op if already replaced by another). */
export function setUnsavedCheck(check: Check): () => void {
  current = check;
  return () => {
    if (current === check) current = null;
  };
}

/** true if it's OK to leave. Doesn't ask without edits. Once the user picks "Discard", follow-up switches don't ask again. */
export async function confirmLeave(): Promise<boolean> {
  const check = current;
  if (!check) return true;
  const ok = await check();
  if (ok && current === check) current = null;
  return ok;
}
