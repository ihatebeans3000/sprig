// Removing a linked worktree and its folder: from the worktree's menu, or before deleting the branch it has checked
// out (git won't delete a branch a worktree is on). The main working tree is never removed.
import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { write } from "@/lib/apiWrite";
import type { Worktree } from "@/lib/types";

/** git worktree remove refuses a folder with changes that aren't committed (or new files) unless forced. */
const HAS_CHANGES = /modified or untracked files/i;

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** The linked worktree that has this branch checked out, if any. */
export function worktreeOf(ctx: CommandContext, branch: string): Worktree | undefined {
  return ctx.repoValue.data.worktrees.find((w) => w.branch === branch && !w.isMain);
}

/** Its folder has changes git would lose: asks once more, then removes it anyway (--force). */
async function forceRemove(ctx: CommandContext, tree: Worktree, done: string) {
  const ok = await ctx.confirm({
    title: `Remove ${folderName(tree.path)} anyway?`, confirmLabel: "Remove anyway", danger: true,
    message: `The worktree at ${tree.path} has changes that aren't committed, or new files. Removing it deletes them.`,
  });
  return ok && ctx.runTask("Removing worktree", () => write.removeWorktree(ctx.root, tree.path, true), () => done);
}

/** Removes the worktree's folder (done: the message when it's gone, "" for none). */
export async function removeWorktree(ctx: CommandContext, tree: Worktree, done: string): Promise<boolean> {
  let hasChanges = false;
  const removed = await ctx.runTask("Removing worktree", async () => {
    const res = await write.removeWorktree(ctx.root, tree.path, false);
    hasChanges = !res.success && HAS_CHANGES.test(res.error);
    return hasChanges ? { success: true as const, data: undefined } : res;
  }, () => (hasChanges ? "" : done));
  return hasChanges ? forceRemove(ctx, tree, done) : removed;
}

async function confirmRemove(ctx: CommandContext, tree: Worktree) {
  const name = folderName(tree.path);
  const ok = await ctx.confirm({
    title: `Remove the worktree ${name}?`, confirmLabel: "Remove worktree", danger: true,
    message: tree.isPrunable ? `Its folder ${tree.path} is already gone. This clears it from the list.`
      : `Deletes the folder ${tree.path}.${tree.branch ? ` The branch ${tree.branch} stays.` : ""}`,
  });
  return ok && removeWorktree(ctx, tree, `Removed the worktree ${name}.`);
}

/** Worktree actions for the sidebar. */
export function useWorktreeCommands() {
  const ctx = useCommandContext();
  return { remove: (tree: Worktree) => confirmRemove(ctx, tree) };
}
