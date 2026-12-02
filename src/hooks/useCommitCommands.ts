import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { cherryPick, revert, revertMany } from "@/hooks/pickFlow";
import { switchTo } from "@/hooks/stashFlows";
import { write } from "@/lib/apiWrite";
import { shortenOid } from "@/lib/format";
import { toErrorMessage } from "@/lib/result";
import type { Commit } from "@/lib/types";

type ResetMode = "soft" | "mixed" | "hard";

const RESET_MESSAGE: Record<ResetMode, string> = {
  soft: "Later commits will be undone and their changes kept as staged.",
  mixed: "Later commits will be undone and their changes kept as unstaged.",
  hard: "All uncommitted changes and later commits on this branch will be lost.",
};

async function checkoutCommit(ctx: CommandContext, commit: Commit) {
  const ok = await ctx.confirm({
    title: `Check out ${shortenOid(commit.oid)}?`,
    message: "You will be on a detached HEAD. Create a branch there if you want to keep new commits.",
    confirmLabel: "Check out",
  });
  return ok && switchTo(ctx, { label: shortenOid(commit.oid), name: commit.oid, remote: false, detach: true });
}

async function reset(ctx: CommandContext, commit: Commit, mode: ResetMode) {
  const ok = await ctx.confirm({
    title: `Reset to ${shortenOid(commit.oid)} (${mode})?`, message: RESET_MESSAGE[mode], confirmLabel: "Reset", danger: mode === "hard",
  });
  return ok && ctx.runTask("Resetting", () => write.resetTo(ctx.root, commit.oid, mode), () => `Reset to ${shortenOid(commit.oid)}.`);
}

/** Another worktree that has this branch checked out (if any). */
function worktreeHolding(ctx: CommandContext, branch: string): string | null {
  const { data, repo } = ctx.repoValue;
  return data.worktrees.find((w) => w.branch === branch && w.path !== repo.root)?.path ?? null;
}

/** git can't check out one branch in two worktrees. Asks to open that worktree instead. */
async function offerWorktree(ctx: CommandContext, branch: string, path: string) {
  const ok = await ctx.confirm({
    title: `${branch} is checked out in another worktree`, confirmLabel: "Open Worktree",
    message: `Git can't check out the same branch twice.\nOpen ${path} instead?`,
  });
  if (ok) ctx.repoValue.openRepo(path);
  return false;
}

/** Branch to pick on double-click: local branch not tied to another worktree → any local branch → remote branch. */
function pickBranch(ctx: CommandContext, commit: Commit): { name: string; isRemote: boolean } | null {
  const locals = commit.refs.filter((r) => r.kind === "branch").map((r) => r.name);
  const free = locals.find((n) => !worktreeHolding(ctx, n)) ?? locals[0];
  if (free) return { name: free, isRemote: false };
  const remote = commit.refs.find((r) => r.kind === "remote" && !r.name.endsWith("/HEAD"));
  return remote ? { name: remote.name, isRemote: true } : null;
}

/**
 * Double-clicking a commit checks out its local branch if there is one, a local branch tracking its remote branch if only that exists,
 * or a detached HEAD (after confirming) if there is no branch. If the branch is in another worktree, asks to open that worktree.
 */
function checkoutHere(ctx: CommandContext, commit: Commit) {
  if (commit.refs.some((r) => r.kind === "head")) {
    ctx.repoValue.notifyDone("Already checked out.");
    return Promise.resolve(false);
  }
  const pick = pickBranch(ctx, commit);
  if (!pick) return checkoutCommit(ctx, commit);
  const local = pick.isRemote ? pick.name.split("/").slice(1).join("/") : pick.name;
  const holder = worktreeHolding(ctx, local);
  if (holder) return offerWorktree(ctx, local, holder);
  return switchTo(ctx, { label: local, name: pick.name, remote: pick.isRemote, detach: false });
}

async function copyText(ctx: CommandContext, text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    ctx.repoValue.notifyDone(`Copied ${what}.`);
  } catch (e) {
    ctx.repoValue.notifyError(`Couldn't copy ${what}: ${toErrorMessage(e)}`);
  }
}

/** Actions on a single commit (context menu, palette). */
export function useCommitCommands() {
  const ctx = useCommandContext();
  return {
    checkoutCommit: (c: Commit) => checkoutCommit(ctx, c),
    checkoutHere: (c: Commit) => checkoutHere(ctx, c),
    cherryPickMany: (list: Commit[]) => cherryPick(ctx, list),
    revertMany: (list: Commit[]) => revertMany(ctx, list),
    cherryPick: (c: Commit) => cherryPick(ctx, [c]),
    revert: (c: Commit) => revert(ctx, c),
    reset: (c: Commit, mode: ResetMode) => reset(ctx, c, mode),
    copyText: (text: string, what: string) => copyText(ctx, text, what),
  };
}
