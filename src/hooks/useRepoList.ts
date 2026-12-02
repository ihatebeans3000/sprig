// The registered repositories as a list to manage: which ones are gone (folder deleted or moved, a drive that isn't
// connected), removing one from Sprig (its files stay), and pointing Sprig at where a gone one went. A gone one isn't
// dropped on its own: the drive may come back.
import { useCallback, useEffect, useState } from "react";
import { textOf, useDialogs } from "@/context/DialogContext";
import { api } from "@/lib/api";
import { splitPath } from "@/lib/format";

/** Paths (of these) whose folder is gone. Checked again when the list changes and when the window comes back. */
export function useMissingRepos(paths: string[]) {
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const key = paths.join("\n");
  const recheck = useCallback(() => {
    const list = key ? key.split("\n") : [];
    void api.missingRepos(list).then((res) => res.success && setMissing(new Set(res.data)));
  }, [key]);
  useEffect(() => {
    recheck();
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [recheck]);
  return { missing, recheck };
}

/** Asks what to do about a repository that isn't there anymore. */
export function useAskAboutMissing() {
  const { form } = useDialogs();
  return async (path: string): Promise<"remove" | "locate" | null> => {
    const values = await form({
      title: `${splitPath(path).name} isn't there anymore`, confirmLabel: "Continue",
      message: `${path} was moved or deleted, or it is on a drive that isn't connected.`,
      fields: [{ kind: "select", key: "how", label: "What to do", options: [
        { value: "remove", label: "Remove it from Sprig (no files are touched)" }, { value: "locate", label: "Locate it: choose where it is now" }] }],
      initial: { how: "remove" },
    });
    return values ? (textOf(values, "how") as "remove" | "locate") : null;
  };
}
