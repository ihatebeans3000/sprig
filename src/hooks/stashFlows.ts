// Switching when uncommitted changes are in the way, and applying a stash that may conflict.
// - A switch git refuses (it would overwrite uncommitted changes) offers to stash the changes or to discard them (a copy is
//   kept in Restore discarded changes). After stashing, the toast has "Pop here", which brings the changes onto the new branch.
// - Switching to a branch that is behind its upstream (and has nothing of its own) offers "Fast-forward" in the toast.
// - Applying a stash that conflicts says so in plain words (the stash is kept). A Pop that conflicted puts up a banner
//   (StashConflictBanner) until the conflicts are resolved, then asks whether to drop the stash (useStashDropPrompt).
import { useSyncExternalStore } from "react";
import { askFirst, type CommandContext } from "@/hooks/commandContext";
import type { DoneMessage } from "@/context/RepoContext";
import { write } from "@/lib/apiWrite";
import { textOf, type FormRequest } from "@/context/DialogContext";
import { skippedNote } from "@/hooks/useRecover";
import { trackCount } from "@/lib/format";
import { commits, stashRequest } from "@/lib/gitConfirm";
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

function blockedRequest(target: SwitchTarget, blocked: Blocked): FormRequest {
  const what = blocked.untracked ? `New files here would be overwritten: ${names(blocked.files)}.` : `Switching would overwrite your uncommitted changes in ${names(blocked.files)}.`;
  const stashNote = `All uncommitted changes${blocked.untracked ? ", every new file included," : ""} wait in the stash list: Pop them on ${target.label}, or come back here and Pop them.`;
  const discardNote = "All uncommitted changes are thrown away. A copy is kept in Restore discarded changes.";
  return {
    title: `Switch to ${target.label}?`, message: what, confirmLabel: "Switch",
    fields: [{ kind: "select", key: "how", label: "Your uncommitted changes", options: [
      { value: "stash", label: "Stash them, then switch" }, { value: "discard", label: "Discard them, then switch" }] }],
    initial: { how: "stash" },
    note: (v) => (textOf(v, "how") === "discard" ? discardNote : stashNote),
    isDanger: (v) => textOf(v, "how") === "discard",
  };
}

async function discardAndSwitch(ctx: CommandContext, target: SwitchTarget, blocked: Blocked) {
  const run = () => write.discardAndSwitch(ctx.root, target.name, target.remote, target.detach, blocked.files);
  return ctx.runTask("Discarding and switching", run, (kept) => `Switched to ${target.label}. A copy of your changes is in Restore discarded changes.${skippedNote(kept)}`);
}

async function whenBlocked(ctx: CommandContext, target: SwitchTarget, blocked: Blocked) {
  const values = await ctx.form(blockedRequest(target, blocked));
  if (!values) return false;
  return textOf(values, "how") === "discard" ? discardAndSwitch(ctx, target, blocked) : stashAndSwitch(ctx, target, blocked);
}

async function stashAndSwitch(ctx: CommandContext, target: SwitchTarget, blocked: Blocked) {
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
  const ok = await ctx.runTask("Checking out", run, (o) => (o.blocked ? "" : switched(ctx, target)));
  return ok && blocked ? whenBlocked(ctx, target, blocked) : ok;
}

/** The toast after a switch. A branch behind its upstream with nothing of its own gets a Fast-forward button. */
function switched(ctx: CommandContext, target: SwitchTarget): DoneMessage {
  if (target.detach) return `At ${target.label}.`;
  const branch = ctx.repoValue.data.branches.find((b) => !b.remote && b.name === target.label);
  const behind = trackCount(branch?.track, "behind");
  const upstream = branch?.upstream;
  if (!upstream || !behind || trackCount(branch.track, "ahead")) return `Switched to ${target.label}.`;
  const fastForward = () => void ctx.runTask("Fast-forwarding", () => write.mergeBranch(ctx.root, upstream, "ff-only"), () => `Fast-forwarded to ${upstream}.`);
  return { text: `Switched to ${target.label}. ${upstream} has ${commits(behind)} more.`, action: { label: "Fast-forward", run: fastForward } };
}

/** Apply: a toast. Pop: nothing here, the banner takes over (it stays until the conflicts are resolved). */
function conflictNotice(ctx: CommandContext, conflicts: string[], pop: boolean): DoneMessage {
  if (pop) return "";
  return { text: `The stash conflicts with your files in ${names(conflicts)}. Resolve them in Changes.`, action: { label: "Show conflicts", run: () => ctx.repoValue.setView("changes") } };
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

const waiting = new Map<string, StashRef>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Stashes popped with conflicts, by repository: a banner shows while conflicts remain, then the app offers to drop them. */
export const awaitingDrop = {
  get: (root: string) => waiting.get(root),
  set: (root: string, entry: StashRef) => { waiting.set(root, entry); changed(); },
  delete: (root: string) => { if (waiting.delete(root)) changed(); },
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
};

/** The stash waiting in this repository, re-rendering when it changes. */
export function useAwaitingDrop(root: string): StashRef | undefined {
  return useSyncExternalStore(awaitingDrop.subscribe, () => waiting.get(root));
}
