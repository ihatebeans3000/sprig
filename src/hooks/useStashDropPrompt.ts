// After a Pop that conflicted (git keeps the stash then), asks once every conflict is resolved whether to drop it.
// The status on screen can be older than the pop, so the conflicts are checked again with git before asking.
import { useEffect, useRef } from "react";
import { useDialogs, type ConfirmRequest } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { awaitingDrop } from "@/hooks/stashFlows";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";

const dropRequest = (message: string): ConfirmRequest => ({
  title: `Drop the stash “${message}”?`, confirmLabel: "Drop stash", danger: true,
  message: "Every conflict is resolved, so its changes are in your files now. If you resolved a conflict by keeping your side, the stash's version of it exists only in the stash: keep the stash then.",
});

/** True when the stash is still waiting and git really has no conflicts left. Clears the wait either way once resolved. */
async function readyToAsk(root: string, oid: string) {
  const status = await api.fetchStatus(root);
  if (!status.success || status.data.conflicted.length > 0) return false;
  awaitingDrop.delete(root);
  const stashes = await api.fetchStashes(root);
  return stashes.success && stashes.data.some((s) => s.oid === oid);
}

export function useStashDropPrompt() {
  const { repo, data, runTask } = useRepo();
  const { confirm } = useDialogs();
  const isAsking = useRef(false);
  useEffect(() => {
    const entry = awaitingDrop.get(repo.root);
    if (!entry || isAsking.current || !data.status || data.status.conflicted.length > 0) return;
    isAsking.current = true;
    const root = repo.root;
    void (async () => {
      if (!(await readyToAsk(root, entry.oid)) || !(await confirm(dropRequest(entry.message)))) return;
      await runTask("Dropping stash", () => write.dropStash(root, entry.oid), () => "Dropped the stash.");
    })().finally(() => { isAsking.current = false; });
  }, [data.status, repo.root, confirm, runTask]);
}
