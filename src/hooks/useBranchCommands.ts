import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { switchTo } from "@/hooks/stashFlows";
import { recoverApi } from "@/lib/apiRecover";
import { write } from "@/lib/apiWrite";
import type { Branch } from "@/lib/types";

/** origin/feature/x → feature/x */
export function localName(branch: Branch): string {
  return branch.remote ? branch.name.split("/").slice(1).join("/") : branch.name;
}

function checkout(ctx: CommandContext, branch: Branch) {
  return switchTo(ctx, { label: localName(branch), name: branch.name, remote: branch.remote, detach: false });
}

async function newBranch(ctx: CommandContext, start: string | null, startLabel: string) {
  const answer = await ctx.prompt({
    title: "New branch", message: `Starts from ${startLabel}.`, label: "Branch name",
    placeholder: "feature/short-description", confirmLabel: "Create branch",
    option: { label: "Check out the new branch", initial: true },
  });
  if (!answer) return false;
  return ctx.runTask("Creating branch", () => write.createBranch(ctx.root, answer.value, start, answer.option), () => `Created ${answer.value}.`);
}

async function renameBranch(ctx: CommandContext, branch: Branch) {
  const answer = await ctx.prompt({ title: "Rename branch", label: "New name", initial: branch.name, confirmLabel: "Rename" });
  if (!answer || answer.value === branch.name) return false;
  return ctx.runTask("Renaming", () => write.renameBranch(ctx.root, branch.name, answer.value), () => `Renamed to ${answer.value}.`);
}

/** If git refuses with "not fully merged", warns that commits may be lost and asks once more whether to force delete (git branch -D). */
async function forceDeleteBranch(ctx: CommandContext, branch: Branch) {
  const ok = await ctx.confirm({
    title: `${branch.name} has unmerged commits`, confirmLabel: "Force Delete", danger: true,
    message: `Its commits aren't in ${ctx.repoValue.data.status?.head.branch ?? "the current branch"} or its upstream. If you delete it, they are only recoverable from the reflog for a while.`,
  });
  return ok && ctx.runTask("Deleting branch", () => write.deleteBranch(ctx.root, branch.name, true), () => `Deleted ${branch.name}.`);
}

async function deleteBranch(ctx: CommandContext, branch: Branch) {
  const ok = await ctx.confirm({ title: `Delete ${branch.name}?`, message: "Only the local branch is deleted.", confirmLabel: "Delete branch", danger: true });
  if (!ok) return false;
  let isUnmerged = false;
  const done = await ctx.runTask("Deleting branch", async () => {
    const res = await write.deleteBranch(ctx.root, branch.name, false);
    isUnmerged = !res.success && /not fully merged/i.test(res.error);
    return isUnmerged ? { success: true as const, data: undefined } : res;
  }, () => (isUnmerged ? "" : `Deleted ${branch.name}.`));
  return isUnmerged ? forceDeleteBranch(ctx, branch) : done;
}

async function mergeBranch(ctx: CommandContext, branch: Branch, current: string) {
  const ok = await ctx.confirm({
    title: `Merge ${branch.name} into ${current}?`, confirmLabel: "Merge",
    message: `Brings the commits of ${branch.name} into ${current}. If both changed the same lines, it stops at a conflict for you to resolve (or Abort).`,
  });
  return ok && ctx.runTask("Merging", () => write.mergeBranch(ctx.root, branch.name), () => `Merged ${branch.name}.`);
}

/** Replays the current branch onto another. The toast offers Undo (moves the branch back to where it was). */
async function rebaseOnto(ctx: CommandContext, branch: Branch, current: string) {
  const ok = await ctx.confirm({
    title: `Rebase ${current} onto ${branch.name}?`, confirmLabel: "Rebase",
    message: `Your commits on ${current} are replayed on top of ${branch.name}. If they were already pushed, you'll need to force-push.`,
  });
  const head = ctx.repoValue.data.status?.head.oid;
  const undo = () => head && void ctx.runTask("Moving branch back", () => recoverApi.restoreBranch(ctx.root, head), () => `${current} is back where it was.`);
  return ok && ctx.runTask("Rebasing", () => write.rebaseOnto(ctx.root, branch.name), (outcome) => (outcome === "stopped"
    ? "Stopped at a conflict. Resolve it, then Continue (or Abort to go back)."
    : { text: `Rebased ${current} onto ${branch.name}.`, action: { label: "Undo", run: undo } }));
}

async function createTag(ctx: CommandContext, oid: string) {
  const answer = await ctx.prompt({ title: "New tag", label: "Tag name", placeholder: "v1.2.0", confirmLabel: "Create tag" });
  return !!answer && ctx.runTask("Creating tag", () => write.createTag(ctx.root, answer.value, oid, null), () => `Tagged ${answer.value}.`);
}

async function deleteTag(ctx: CommandContext, name: string) {
  const ok = await ctx.confirm({ title: `Delete tag ${name}?`, message: "This only removes the local tag.", confirmLabel: "Delete tag", danger: true });
  return ok && ctx.runTask("Deleting tag", () => write.deleteTag(ctx.root, name), () => `Deleted tag ${name}.`);
}

/** Branch and tag actions. Ones that need a name or confirmation open a dialog. */
export function useBranchCommands() {
  const ctx = useCommandContext();
  return {
    checkout: (b: Branch) => checkout(ctx, b),
    newBranch: (start: string | null, label: string) => newBranch(ctx, start, label),
    renameBranch: (b: Branch) => renameBranch(ctx, b),
    deleteBranch: (b: Branch) => deleteBranch(ctx, b),
    mergeBranch: (b: Branch, current: string) => mergeBranch(ctx, b, current),
    rebaseOnto: (b: Branch, current: string) => rebaseOnto(ctx, b, current),
    createTag: (oid: string) => createTag(ctx, oid),
    deleteTag: (name: string) => deleteTag(ctx, name),
  };
}
