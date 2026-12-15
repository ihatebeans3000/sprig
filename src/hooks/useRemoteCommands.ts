import { askFirst, useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { canPullWithOptions, pullWithOptions } from "@/hooks/pullFlow";
import { fetchedMessage } from "@/hooks/tagMoveFlow";
import { FORCE_PUSH_MESSAGE, isNonFastForward, pushWithOptions, sendWithOptions } from "@/hooks/pushFlow";
import { write } from "@/lib/apiWrite";
import { fetchRequest, pruneRequest, pullRequest, pushRequest } from "@/lib/gitConfirm";
import type { Remote } from "@/lib/types";

const headOf = (ctx: CommandContext) => ctx.repoValue.data.status?.head;

async function fetchAll(ctx: CommandContext) {
  if (!(await askFirst(ctx, fetchRequest(ctx.repoValue.data.remotes)))) return false;
  return ctx.runTask("Fetching", () => write.fetchRemotes(ctx.root), (fetched) => fetchedMessage(ctx, fetched));
}

/** With confirmations on, the pull dialog (remote branch, rebase, stash) is the confirmation; otherwise pulls the upstream right away. */
async function pull(ctx: CommandContext) {
  if (ctx.settings.confirmGitActions && canPullWithOptions(ctx)) return pullWithOptions(ctx);
  if (!(await askFirst(ctx, pullRequest(headOf(ctx), ctx.settings.pullRebase)))) return false;
  return ctx.runTask("Pulling", () => write.pullBranch(ctx.root, ctx.settings.pullRebase), (msg) => msg);
}

/**
 * With confirmations on, the push dialog (branch, remote, name, tags, force) is the confirmation; otherwise pushes the
 * current branch right away. If rejected as non-fast-forward, asks whether to push again with force-with-lease.
 */
async function push(ctx: CommandContext) {
  const branch = headOf(ctx)?.branch;
  if (ctx.settings.confirmGitActions && branch) return pushWithOptions(ctx, branch);
  if (!(await askFirst(ctx, pushRequest(headOf(ctx), ctx.repoValue.data.remotes)))) return false;
  return pushNow(ctx);
}

/** The pull dialog whatever Settings says about asking (⌥-click on Pull, "Pull…"). */
async function pullAsking(ctx: CommandContext) {
  if (canPullWithOptions(ctx)) return pullWithOptions(ctx);
  const why = headOf(ctx)?.branch ? "There is no remote branch to pull from yet. Fetch first." : "Check out a branch to pull into.";
  ctx.repoValue.notifyError(why, "Can't pull");
  return false;
}

/** The push dialog whatever Settings says about asking (⌥-click on Push, "Push…"); on a detached HEAD it starts at the first branch. */
function pushAsking(ctx: CommandContext) {
  const first = ctx.repoValue.data.branches.find((b) => !b.remote)?.name;
  return pushWithOptions(ctx, headOf(ctx)?.branch ?? first ?? "");
}

/** Pushes the current branch without asking (Commit & push, where choosing it was the ask). Rejected: offers force-with-lease. */
async function pushNow(ctx: CommandContext) {
  let isRejected = false;
  const ok = await ctx.runTask("Pushing", async () => {
    const res = await write.pushBranch(ctx.root, false);
    isRejected = !res.success && isNonFastForward(res.error);
    return res;
  }, (msg) => msg);
  if (ok || !isRejected) return ok;
  const force = await ctx.confirm({ title: "Push was rejected", message: FORCE_PUSH_MESSAGE, confirmLabel: "Force push", danger: true });
  return force && ctx.runTask("Force pushing", () => write.pushBranch(ctx.root, true), (msg) => msg);
}

async function addRemote(ctx: CommandContext) {
  const hasOrigin = ctx.repoValue.data.remotes.some((r) => r.name === "origin");
  const a = await ctx.prompt({
    title: "Add remote", label: "Name", initial: hasOrigin ? "" : "origin", placeholder: "upstream", confirmLabel: "Add remote",
    extra: { label: "URL", placeholder: "https://gitlab.example.com/group/repo.git" },
  });
  return !!a && ctx.runTask("Adding remote", () => write.addRemote(ctx.root, a.value, a.extra), () => `Added ${a.value}. Fetch to see its branches.`);
}

async function editRemote(ctx: CommandContext, remote: Remote) {
  const a = await ctx.prompt({
    title: `Edit ${remote.name}`, label: "Name", initial: remote.name, confirmLabel: "Save",
    extra: { label: "URL", initial: remote.url },
  });
  if (!a || (a.value === remote.name && a.extra === remote.url)) return false;
  return ctx.runTask("Saving remote", () => write.editRemote(ctx.root, remote.name, a.value, a.extra), () => `Saved ${a.value}.`);
}

async function removeRemote(ctx: CommandContext, name: string) {
  const ok = await ctx.confirm({
    title: `Remove remote ${name}?`, confirmLabel: "Remove", danger: true,
    message: "Its remote-tracking branches are removed from this repository. Nothing changes on the server.",
  });
  return ok && ctx.runTask("Removing remote", () => write.removeRemote(ctx.root, name), () => `Removed ${name}.`);
}

/** "origin/feature/x" → ["origin", "feature/x"] */
function splitRemoteBranch(name: string): [string, string] {
  const at = name.indexOf("/");
  return [name.slice(0, at), name.slice(at + 1)];
}

async function deleteOnServer(ctx: CommandContext, remoteBranch: string) {
  const [remote, branch] = splitRemoteBranch(remoteBranch);
  const ok = await ctx.confirm({
    title: `Delete ${branch} from ${remote}?`, confirmLabel: "Delete from Server", danger: true,
    message: `The branch is removed on the server for everyone (git push ${remote} --delete ${branch}). Local branches are not touched.`,
  });
  return ok && ctx.runTask("Deleting on server", () => write.deleteRemoteBranch(ctx.root, remote, branch), (msg) => msg);
}

async function deleteLocalCopy(ctx: CommandContext, remoteBranch: string) {
  const ok = await ctx.confirm({ title: `Delete ${remoteBranch}?`, message: "Only the copy in this repository is removed. Its remote no longer exists, so it won't come back.", confirmLabel: "Delete", danger: true });
  return ok && ctx.runTask("Deleting", () => write.deleteRemoteTracking(ctx.root, remoteBranch), () => `Deleted ${remoteBranch}.`);
}

async function clearLeftovers(ctx: CommandContext, remote: string, count: number) {
  const ok = await ctx.confirm({
    title: `Delete ${count} leftover ${count === 1 ? "branch" : "branches"} of ${remote}?`, confirmLabel: "Delete", danger: true,
    message: `The remote ${remote} was removed, but copies of its branches are still in this repository. Only these copies are deleted.`,
  });
  return ok && ctx.runTask("Cleaning up", () => write.deleteAllRemoteTracking(ctx.root, remote), (n) => `Deleted ${n} leftover ${n === 1 ? "branch" : "branches"}.`);
}

async function prune(ctx: CommandContext, remote: string) {
  if (!(await askFirst(ctx, pruneRequest(remote)))) return false;
  return ctx.runTask("Pruning", () => write.pruneRemote(ctx.root, remote), (msg) => msg);
}

export function useRemoteCommands() {
  const ctx = useCommandContext();
  return {
    fetchAll: () => fetchAll(ctx), pull: () => pull(ctx), push: () => push(ctx), pullAsking: () => pullAsking(ctx), pushAsking: () => pushAsking(ctx), pushBranch: (branch: string) => pushWithOptions(ctx, branch), pushNow: () => pushNow(ctx),
    sendBranch: (branch: string) => sendWithOptions(ctx, branch),
    addRemote: () => addRemote(ctx), editRemote: (r: Remote) => editRemote(ctx, r), removeRemote: (name: string) => removeRemote(ctx, name),
    deleteOnServer: (name: string) => deleteOnServer(ctx, name), deleteLocalCopy: (name: string) => deleteLocalCopy(ctx, name),
    clearLeftovers: (remote: string, count: number) => clearLeftovers(ctx, remote, count), prune: (remote: string) => prune(ctx, remote),
  };
}
