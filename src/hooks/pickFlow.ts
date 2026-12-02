// Cherry-pick and revert with options: note the origin in the message (-x), or apply without committing (the changes stay
// staged). Merge commits are taken relative to their first parent, which is what the merge brought in.
import { isOn, type ConfirmRequest, type FormRequest, type FormValues } from "@/context/DialogContext";
import type { CommandContext } from "@/hooks/commandContext";
import { write, type ApplyOptions } from "@/lib/apiWrite";
import { shortenOid } from "@/lib/format";
import { cherryPickRequest } from "@/lib/gitConfirm";
import type { Commit } from "@/lib/types";

const MERGE_NOTE = "Merge commits are applied relative to their first parent: what the merge brought in.";
const NO_COMMIT = { kind: "check", key: "noCommit", label: "Don't commit (the changes stay staged)" } as const;
const isMergeCommit = (c: Commit) => c.parents.length > 1;

function withOptions(request: ConfirmRequest, isCherryPick: boolean, hasMerge: boolean): FormRequest {
  const origin = { kind: "check", key: "recordOrigin", label: "Note the original commit in the message (-x)" } as const;
  return { ...request, fields: isCherryPick ? [origin, NO_COMMIT] : [NO_COMMIT], initial: { recordOrigin: false, noCommit: false }, note: () => (hasMerge ? MERGE_NOTE : "") };
}

const optionsOf = (v: FormValues, hasMerge: boolean): ApplyOptions => ({ recordOrigin: isOn(v, "recordOrigin"), noCommit: isOn(v, "noCommit"), firstParent: hasMerge });

/** Cherry-pick asks only when confirmations are on (then the options come with it); revert always asks. */
async function askOptions(ctx: CommandContext, request: FormRequest, alwaysAsk: boolean): Promise<FormValues | null> {
  return alwaysAsk || ctx.settings.confirmGitActions ? ctx.form(request) : {};
}

/** Commits newest first, as selected in the list; cherry-picked oldest first. */
export async function cherryPick(ctx: CommandContext, newestFirst: Commit[]) {
  const oldestFirst = [...newestFirst].reverse();
  const hasMerge = oldestFirst.some(isMergeCommit);
  const request = cherryPickRequest(oldestFirst.map((c) => c.subject), ctx.repoValue.data.status?.head.branch);
  const values = await askOptions(ctx, withOptions(request, true, hasMerge), false);
  if (!values) return false;
  const options = optionsOf(values, hasMerge);
  const what = oldestFirst.length === 1 ? shortenOid(oldestFirst[0].oid) : `${oldestFirst.length} commits`;
  const oids = oldestFirst.map((c) => c.oid);
  const run = () => (oids.length === 1 ? write.cherryPick(ctx.root, oids[0], options) : write.cherryPickMany(ctx.root, oids, options));
  return ctx.runTask(`Cherry-picking ${what}`, run, () => (options.noCommit ? `Staged the changes of ${what}.` : `Applied ${what}.`));
}

export async function revert(ctx: CommandContext, commit: Commit) {
  const request = { title: "Revert this commit?", message: `A new commit will undo “${commit.subject}”.`, confirmLabel: "Revert" };
  const values = await askOptions(ctx, withOptions(request, false, isMergeCommit(commit)), true);
  if (!values) return false;
  const noCommit = isOn(values, "noCommit");
  return ctx.runTask("Reverting", () => write.revertCommit(ctx.root, commit.oid, isMergeCommit(commit), noCommit),
    () => (noCommit ? "Staged the undo. Commit it when ready." : "Created a revert commit."));
}

/** Newest first. Merge commits have to be reverted one at a time. */
export async function revertMany(ctx: CommandContext, newestFirst: Commit[]) {
  if (newestFirst.some(isMergeCommit)) {
    ctx.repoValue.notifyError("A merge commit is selected. Revert merge commits one at a time.");
    return false;
  }
  const request = { title: `Revert ${newestFirst.length} commits?`, message: "A new commit is made for each, newest first.", confirmLabel: "Revert" };
  const values = await askOptions(ctx, withOptions(request, false, false), true);
  if (!values) return false;
  const noCommit = isOn(values, "noCommit");
  return ctx.runTask(`Reverting ${newestFirst.length} commits`, () => write.revertMany(ctx.root, newestFirst.map((c) => c.oid), noCommit),
    () => (noCommit ? `Staged the undo of ${newestFirst.length} commits.` : `Reverted ${newestFirst.length} commits.`));
}
