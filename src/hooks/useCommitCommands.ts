import { askFirst, useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { write } from "@/lib/apiWrite";
import { shortenOid } from "@/lib/format";
import { cherryPickRequest } from "@/lib/gitConfirm";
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
  return ok && ctx.runTask("Checking out", () => write.checkoutCommit(ctx.root, commit.oid), () => `At ${shortenOid(commit.oid)}.`);
}

async function cherryPick(ctx: CommandContext, commit: Commit) {
  if (!(await askFirst(ctx, cherryPickRequest([commit.subject], ctx.repoValue.data.status?.head.branch)))) return false;
  return ctx.runTask("Cherry-picking", () => write.cherryPick(ctx.root, commit.oid), () => `Applied ${shortenOid(commit.oid)}.`);
}

async function revert(ctx: CommandContext, commit: Commit) {
  const ok = await ctx.confirm({ title: "Revert this commit?", message: `A new commit will undo “${commit.subject}”.`, confirmLabel: "Revert" });
  const isMerge = commit.parents.length > 1;
  return ok && ctx.runTask("Reverting", () => write.revertCommit(ctx.root, commit.oid, isMerge), () => "Created a revert commit.");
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
  return ctx.runTask("Checking out", () => write.checkoutBranch(ctx.root, pick.name, pick.isRemote), () => `Switched to ${local}.`);
}

/** Multiple commits: cherry-pick oldest first (the list is newest first, so reverse it). */
async function cherryPickMany(ctx: CommandContext, newestFirst: Commit[]) {
  const oldestFirst = [...newestFirst].reverse();
  if (!(await askFirst(ctx, cherryPickRequest(oldestFirst.map((c) => c.subject), ctx.repoValue.data.status?.head.branch)))) return false;
  const oids = oldestFirst.map((c) => c.oid);
  return ctx.runTask(`Cherry-picking ${oids.length} commits`, () => write.cherryPickMany(ctx.root, oids), () => `Applied ${oids.length} commits.`);
}

/** Multiple commits: revert newest first. With merge commits mixed in, each must be reverted separately. */
async function revertMany(ctx: CommandContext, newestFirst: Commit[]) {
  if (newestFirst.some((c) => c.parents.length > 1)) {
    ctx.repoValue.notifyError("A merge commit is selected. Revert merge commits one at a time.");
    return false;
  }
  const ok = await ctx.confirm({ title: `Revert ${newestFirst.length} commits?`, message: "A new commit is made for each, newest first.", confirmLabel: "Revert" });
  return ok && ctx.runTask(`Reverting ${newestFirst.length} commits`, () => write.revertMany(ctx.root, newestFirst.map((c) => c.oid)), () => `Reverted ${newestFirst.length} commits.`);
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
    cherryPickMany: (list: Commit[]) => cherryPickMany(ctx, list),
    revertMany: (list: Commit[]) => revertMany(ctx, list),
    cherryPick: (c: Commit) => cherryPick(ctx, c),
    revert: (c: Commit) => revert(ctx, c),
    reset: (c: Commit, mode: ResetMode) => reset(ctx, c, mode),
    copyText: (text: string, what: string) => copyText(ctx, text, what),
  };
}
