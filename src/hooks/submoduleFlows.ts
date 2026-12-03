// Submodule actions: set up / update one or all (clones what's missing, checks out the recorded commits), add one,
// remove one. Adding and removing are staged; committing records them.
import { textOf, type FormRequest } from "@/context/DialogContext";
import type { DoneMessage } from "@/context/RepoContext";
import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { skippedNote, useRestore } from "@/hooks/useRecover";
import { write } from "@/lib/apiWrite";
import type { Backup } from "@/lib/recoverTypes";
import type { Submodule } from "@/lib/types";

function update(ctx: CommandContext, sub: Submodule | null) {
  const what = sub ? sub.path : "submodules";
  const done = sub?.state === "uninitialized" ? `Set up ${what}.` : `Updated ${what}.`;
  return ctx.runTask(sub ? `Updating ${sub.path}` : "Updating submodules", () => write.updateSubmodules(ctx.root, sub?.path ?? null), () => done);
}

/** "https://host/group/lib.git" → "lib" */
const folderOf = (url: string) => url.trim().replace(/[/\\]+$/, "").split(/[/\\:]/).pop()?.replace(/\.git$/, "") ?? "";

function addRequest(): FormRequest {
  let suggested = "";
  return {
    title: "Add submodule", confirmLabel: "Add submodule",
    message: "Clones the repository into a folder here and stages it with .gitmodules. Commit to record it.",
    fields: [
      { kind: "text", key: "url", label: "Repository address", placeholder: "https://gitlab.example.com/group/lib.git" },
      { kind: "text", key: "path", label: "Folder", placeholder: "libs/lib" },
    ],
    initial: { url: "", path: "" },
    // The folder follows the address until it is typed in.
    adjust: (v, changed) => {
      if (changed !== "url" || (textOf(v, "path") !== "" && textOf(v, "path") !== suggested)) return v;
      suggested = folderOf(textOf(v, "url"));
      return { ...v, path: suggested };
    },
  };
}

async function add(ctx: CommandContext) {
  const values = await ctx.form(addRequest());
  const [url, path] = values ? [textOf(values, "url").trim(), textOf(values, "path").trim()] : ["", ""];
  if (!url || !path) return false;
  return ctx.runTask("Adding submodule", () => write.addSubmodule(ctx.root, url, path), () => `Added ${path}. Commit to record it.`);
}

/** Uncommitted files inside are copied first, so the toast offers Restore; the commits stay in .git/modules. */
async function remove(ctx: CommandContext, sub: Submodule, restore: (b: Backup) => void) {
  const ok = await ctx.confirm({
    title: `Remove submodule ${sub.path}?`, confirmLabel: "Remove", danger: true,
    message: `Its folder and its entry in .gitmodules are removed, staged; commit to record it. Uncommitted files inside ${sub.path} are copied first, so Restore discarded changes can bring them back.`,
  });
  const done = (kept: Backup | null): DoneMessage => (kept
    ? { text: `Removed ${sub.path}; its uncommitted files were copied.${skippedNote(kept)} Commit to record it.`, action: { label: "Restore", run: () => restore(kept) } }
    : `Removed ${sub.path}. Commit to record it.`);
  return ok && ctx.runTask("Removing submodule", () => write.removeSubmodule(ctx.root, sub.path), done);
}

export function useSubmoduleCommands() {
  const ctx = useCommandContext();
  const { restore } = useRestore();
  return {
    update: (sub: Submodule) => update(ctx, sub),
    updateAll: () => update(ctx, null),
    add: () => add(ctx),
    remove: (sub: Submodule) => remove(ctx, sub, restore),
  };
}
