// Apply a patch file: pick it, see what it changes, choose how (change the files, also stage them, or make its commits
// with git am), optionally merging what doesn't apply cleanly (3-way, conflict markers).
import { isOn, textOf, type FormRequest, type FormValues } from "@/context/DialogContext";
import type { DoneMessage } from "@/context/RepoContext";
import type { CommandContext } from "@/hooks/commandContext";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { splitPath } from "@/lib/format";
import { commits } from "@/lib/gitConfirm";
import type { PatchInfo, PatchMode, PatchOutcome } from "@/lib/patchTypes";

const names = (files: string[]) => (files.length <= 3 ? files.join(", ") : `${files.slice(0, 3).join(", ")} and ${files.length - 3} more`);

const NOTES: Record<PatchMode, string> = {
  worktree: "The files change; nothing is staged or committed.",
  index: "The files change and the changes are staged, ready to commit.",
  commits: "Each commit in the patch is made here with its author, date and message (git am).",
};

/** 3-way works through the index, so even "Change the files" stages what applies cleanly. */
function patchNote(mode: PatchMode, threeWay: boolean): string {
  if (!threeWay) return `${NOTES[mode]} If it doesn't fit, nothing changes.`;
  const base = mode === "worktree" ? "The files change, and with 3-way what applies cleanly is staged too." : NOTES[mode];
  return `${base} Where it doesn't fit, it is merged and left with conflict markers.`;
}

function patchRequest(file: string, info: PatchInfo): FormRequest {
  const how = [{ value: "worktree", label: "Change the files" }, { value: "index", label: "Change the files and stage them" }];
  if (info.commits) how.push({ value: "commits", label: `Make its ${commits(info.commits)} (git am)` });
  return {
    title: `Apply ${splitPath(file).name}?`, confirmLabel: "Apply",
    message: `Changes ${names(info.files)}.${info.commits ? ` Made with git format-patch: ${commits(info.commits)}.` : ""}`,
    fields: [
      { kind: "select", key: "how", label: "How", options: how },
      { kind: "check", key: "threeWay", label: "Merge where it doesn't apply cleanly (3-way)" },
    ],
    initial: { how: info.commits ? "commits" : "worktree", threeWay: false },
    note: (v) => patchNote(textOf(v, "how") as PatchMode, isOn(v, "threeWay")),
  };
}

function doneMessage(ctx: CommandContext, outcome: PatchOutcome, mode: PatchMode, info: PatchInfo): DoneMessage {
  if (outcome.conflicts.length) {
    return { text: `Applied with conflicts in ${names(outcome.conflicts)}. Resolve them in Changes.`, action: { label: "Show conflicts", run: () => ctx.repoValue.setView("changes") } };
  }
  return mode === "commits" ? `Made ${commits(info.commits)} from the patch.` : mode === "index" ? "Applied the patch and staged it." : "Applied the patch.";
}

async function chooseHow(ctx: CommandContext): Promise<{ file: string; info: PatchInfo; values: FormValues } | null> {
  const picked = await api.pickPatchFile();
  const file = picked.success && typeof picked.data === "string" ? picked.data : null;
  if (!file) return null;
  const info = await api.inspectPatch(ctx.root, file);
  if (!info.success) {
    ctx.repoValue.notifyError(info.error, "Can't apply the patch");
    return null;
  }
  const values = await ctx.form(patchRequest(file, info.data));
  return values && { file, info: info.data, values };
}

export async function applyPatch(ctx: CommandContext) {
  const chosen = await chooseHow(ctx);
  if (!chosen) return false;
  const { file, info, values } = chosen;
  const [mode, threeWay] = [textOf(values, "how") as PatchMode, isOn(values, "threeWay")];
  return ctx.runTask("Applying patch", () => write.applyPatch(ctx.root, file, mode, threeWay), (o) => doneMessage(ctx, o, mode, info));
}
