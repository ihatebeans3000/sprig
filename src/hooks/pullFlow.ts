// Pull with options: from which remote branch, merge or rebase this time, local changes stashed first and put back.
// The dialog behind the toolbar's Pull when it asks first.
import { isOn, textOf, type FormRequest, type FormValues } from "@/context/DialogContext";
import type { CommandContext } from "@/hooks/commandContext";
import { splitOnRemote } from "@/hooks/pushFlow";
import { write } from "@/lib/apiWrite";
import { commits } from "@/lib/gitConfirm";
import type { HeadState } from "@/lib/types";

function pullNote(v: FormValues, head: HeadState | undefined, hasChanges: boolean): string {
  const from = textOf(v, "from");
  const known = head?.upstream !== from ? `Brings ${from} into ${head?.branch ?? "this branch"}.`
    : head.behind ? `At the last fetch ${from} had ${commits(head.behind)} you don't have.` : `${from} had nothing new at the last fetch; pull fetches again first.`;
  const blocked = hasChanges && !isOn(v, "autostash") ? " You have uncommitted changes: without stashing them, the pull stops if they are in the way." : "";
  return known + blocked;
}

function pullRequestFor(ctx: CommandContext, into: string, from: string[]): FormRequest {
  const { status } = ctx.repoValue.data;
  const head = status?.head;
  const hasChanges = !!status && status.staged.length + status.unstaged.length > 0;
  const upstream = head?.upstream && from.includes(head.upstream) ? head.upstream : undefined;
  return {
    title: `Pull into ${into}`, confirmLabel: "Pull",
    fields: [
      { kind: "select", key: "from", label: "From", options: from.map((n) => ({ value: n, label: n })) },
      { kind: "check", key: "rebase", label: "Rebase instead of merge" },
      { kind: "check", key: "autostash", label: "Stash and reapply local changes" },
    ],
    initial: { from: upstream ?? from.find((n) => n.endsWith(`/${into}`)) ?? from[0], rebase: ctx.settings.pullRebase, autostash: hasChanges },
    note: (v) => pullNote(v, head, hasChanges),
  };
}

/** False without a branch or any remote branch to pull from; the caller then pulls the plain way (which explains why it can't). */
export function canPullWithOptions(ctx: CommandContext): boolean {
  return !!ctx.repoValue.data.status?.head.branch && ctx.repoValue.data.branches.some((b) => b.remote);
}

export async function pullWithOptions(ctx: CommandContext) {
  const { data } = ctx.repoValue;
  const from = data.branches.filter((b) => b.remote && !b.name.endsWith("/HEAD")).map((b) => b.name);
  const values = await ctx.form(pullRequestFor(ctx, data.status?.head.branch ?? "", from));
  const where = values && splitOnRemote(textOf(values, "from"), data.remotes.map((r) => r.name));
  if (!values || !where) return false;
  const [rebase, autostash] = [isOn(values, "rebase"), isOn(values, "autostash")];
  return ctx.runTask("Pulling", () => write.pullFrom(ctx.root, where[0], where[1], rebase, autostash), (msg) => msg);
}
