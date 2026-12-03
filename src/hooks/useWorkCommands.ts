import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { applyStash } from "@/hooks/stashFlows";
import { useRestore } from "@/hooks/useRecover";
import type { DoneMessage } from "@/context/RepoContext";
import type { Backup } from "@/lib/recoverTypes";
import { listChangePaths } from "@/lib/api";
import { appApi } from "@/lib/apiApp";
import { write } from "@/lib/apiWrite";
import { discardLocally, stageLocally, unstageLocally } from "@/lib/statusGuess";
import type { FileChange, StashEntry } from "@/lib/types";

/** Stages everything; with nothing left to stage, unstages everything instead (⌘⌥⇧S). */
function stageAll(ctx: CommandContext) {
  const st = ctx.repoValue.data.status;
  const files = [...(st?.unstaged ?? []), ...(st?.conflicted ?? [])];
  if (files.length === 0) return unstageAll(ctx);
  ctx.repoValue.patchStatus((s) => stageLocally(s, files));
  return ctx.runTask("Staging", () => write.stagePaths(ctx.root, files.flatMap(listChangePaths)));
}

function unstageAll(ctx: CommandContext) {
  const files = ctx.repoValue.data.status?.staged ?? [];
  if (files.length === 0) return Promise.resolve(false);
  ctx.repoValue.patchStatus((s) => unstageLocally(s, files));
  return ctx.runTask("Unstaging", () => write.unstagePaths(ctx.root, files.flatMap(listChangePaths)));
}

async function discard(ctx: CommandContext, files: FileChange[], done: (what: string) => (b: Backup | null) => DoneMessage) {
  const names = files.length === 1 ? files[0].path : `${files.length} files`;
  const ok = !ctx.settings.confirmDiscard || await ctx.confirm({
    title: `Discard changes in ${names}?`, message: "New files will be deleted. A copy is kept, so you can restore them afterwards.", confirmLabel: "Discard", danger: true,
  });
  if (!ok) return false;
  ctx.repoValue.patchStatus((s) => discardLocally(s, files));
  const tracked = files.filter((f) => f.kind !== "untracked").map((f) => f.path);
  const untracked = files.filter((f) => f.kind === "untracked").map((f) => f.path);
  return ctx.runTask("Discarding", () => write.discardChanges(ctx.root, tracked, untracked), done(`changes in ${names}`));
}

async function saveStash(ctx: CommandContext) {
  const answer = await ctx.prompt({
    title: "Stash changes", label: "Message", placeholder: "Work in progress", initial: "WIP", confirmLabel: "Stash",
    option: { label: "Include new files", initial: true },
  });
  return !!answer && ctx.runTask("Stashing", () => write.saveStash(ctx.root, answer.value, answer.option), () => "Stashed your changes.");
}

/** Stashes only these files (new ones included), e.g. from the changes list's right-click menu. */
async function stashFiles(ctx: CommandContext, files: FileChange[]) {
  const names = files.length === 1 ? files[0].path : `${files.length} files`;
  const answer = await ctx.prompt({ title: `Stash ${names}`, label: "Message", placeholder: "Work in progress", initial: "WIP", confirmLabel: "Stash" });
  const hasNew = files.some((f) => f.kind === "untracked");
  return !!answer && ctx.runTask("Stashing", () => write.saveStash(ctx.root, answer.value, hasNew, files.flatMap(listChangePaths)), () => `Stashed ${names}.`);
}

async function dropStash(ctx: CommandContext, entry: StashEntry) {
  const ok = await ctx.confirm({ title: "Drop this stash?", message: entry.message, confirmLabel: "Drop", danger: true });
  return ok && ctx.runTask("Dropping stash", () => write.dropStash(ctx.root, entry.oid), () => "Dropped the stash.");
}

async function openFile(ctx: CommandContext, path: string) {
  const res = await appApi.openFile(ctx.root, path, ctx.settings.editorCommand);
  if (!res.success) ctx.repoValue.notifyError(res.error);
}

async function revealFile(ctx: CommandContext, path: string) {
  const res = await appApi.revealFile(ctx.root, path);
  if (!res.success) ctx.repoValue.notifyError(res.error);
}

/** Working tree, stash and file-open actions. */
export function useWorkCommands() {
  const ctx = useCommandContext();
  const { discarded } = useRestore();
  return {
    stageAll: () => stageAll(ctx),
    discard: (files: FileChange[]) => discard(ctx, files, discarded),
    saveStash: () => saveStash(ctx),
    stashFiles: (files: FileChange[]) => stashFiles(ctx, files),
    applyStash: (e: StashEntry, pop: boolean) => applyStash(ctx, e, pop),
    dropStash: (e: StashEntry) => dropStash(ctx, e),
    openFile: (path: string) => openFile(ctx, path),
    revealFile: (path: string) => revealFile(ctx, path),
  };
}
