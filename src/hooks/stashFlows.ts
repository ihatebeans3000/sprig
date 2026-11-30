// Switching when uncommitted changes are in the way, and applying a stash that may conflict.
// - A switch git refuses (it would overwrite uncommitted changes) offers "Stash and switch". The toast afterwards has
//   "Pop here", which brings the changes onto the new branch.
// - Applying a stash that conflicts says so in plain words (the stash is kept). After a Pop that conflicted, once every
//   conflict is resolved, asks whether to drop the stash.
import { askFirst, type CommandContext } from "@/hooks/commandContext";
import type { DoneMessage } from "@/context/RepoContext";
import { write } from "@/lib/apiWrite";
import { stashRequest } from "@/lib/gitConfirm";
import type { Result } from "@/lib/result";
import type { Blocked, SwitchOutcome } from "@/lib/switchTypes";

export interface SwitchTarget {
  /** What the user sees, e.g. "feature/x" or "a1b2c3d". */
  label: string;
  /** Branch name (origin/x for a remote branch) or commit oid with detach. */
  name: string;
  remote: boolean;
  detach: boolean;
}

interface StashRef {
  oid: string;
  message: string;
}

const names = (files: string[]) => (files.length <= 3 ? files.join(", ") : `${files.slice(0, 3).join(", ")} and ${files.length - 3} more`);

function blockedRequest(target: SwitchTarget, blocked: Blocked) {
  const what = blocked.untracked
    ? `New files here would be overwritten: ${names(blocked.files)}. Stash all uncommitted changes, including every new file, and switch?`
    : `Switching would overwrite your uncommitted changes in ${names(blocked.files)}. Stash all uncommitted changes and switch?`;
  const message = `${what} They wait in the stash list: Pop them on ${target.label}, or come back here and Pop them.`;
  return { title: `Stash your changes and switch to ${target.label}?`, message, confirmLabel: "Stash and switch" };
}

async function stashAndSwitch(ctx: CommandContext, target: SwitchTarget, blocked: Blocked) {
  if (!(await ctx.confirm(blockedRequest(target, blocked)))) return false;
  const message = `Before switching to ${target.label}`;
  const run = () => write.stashAndSwitch(ctx.root, target.name, target.remote, target.detach, blocked.untracked, message);
  return ctx.runTask("Stashing and switching", run, (oid) => ({
    text: `Switched to ${target.label}. Your changes are in the stash.`,
    action: { label: "Pop here", run: () => void applyStash(ctx, { oid, message }, true, false) },
  }));
}

/** Switches; if uncommitted changes are in the way, offers to stash them first. */
export async function switchTo(ctx: CommandContext, target: SwitchTarget) {
  let blocked: Blocked | null = null;
  const run = async (): Promise<Result<SwitchOutcome>> => {
    const res = await (target.detach ? write.checkoutCommit(ctx.root, target.name) : write.checkoutBranch(ctx.root, target.name, target.remote));
    if (res.success) blocked = res.data.blocked;
    return res;
  };
  const ok = await ctx.runTask("Checking out", run, (o) => (o.blocked ? "" : target.detach ? `At ${target.label}.` : `Switched to ${target.label}.`));
  return ok && blocked ? stashAndSwitch(ctx, target, blocked) : ok;
}

function conflictNotice(ctx: CommandContext, conflicts: string[], pop: boolean): DoneMessage {
  const kept = pop ? " The stash is kept; you'll be asked to drop it once they're resolved." : "";
  return { text: `The stash conflicts with your files in ${names(conflicts)}. Resolve them in Changes.${kept}`, action: { label: "Show conflicts", run: () => ctx.repoValue.setView("changes") } };
}

/** Applies or pops a stash. ask: false when the click itself was the confirmation (the toast's "Pop here"). */
export async function applyStash(ctx: CommandContext, entry: StashRef, pop: boolean, ask = true) {
  if (ask && !(await askFirst(ctx, stashRequest(entry, pop)))) return false;
  let conflicts: string[] = [];
  const ok = await ctx.runTask(pop ? "Popping stash" : "Applying stash", async () => {
    const res = await write.applyStash(ctx.root, entry.oid, pop);
    if (res.success) conflicts = res.data.conflicts;
    return res;
  }, (r) => (r.conflicts.length ? conflictNotice(ctx, r.conflicts, pop) : pop ? "Popped the stash." : "Applied the stash."));
  if (ok && pop && conflicts.length) awaitingDrop.set(ctx.root, entry);
  return ok;
}

/** Stashes popped with conflicts, by repository: once the conflicts are resolved, offer to drop them. */
export const awaitingDrop = new Map<string, StashRef>();
