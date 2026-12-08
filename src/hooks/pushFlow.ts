// Push with options: which local branch, to which remote, under which name, tracked or not, with every tag, forced (with
// lease). The dialog behind the toolbar's Push when it asks first, and behind a branch's "Push…".
import { isOn, textOf, type FormRequest, type FormValues } from "@/context/DialogContext";
import type { CommandContext } from "@/hooks/commandContext";
import { write, type PushOptions } from "@/lib/apiWrite";
import { trackCount } from "@/lib/format";
import { commits } from "@/lib/gitConfirm";
import type { Branch } from "@/lib/types";

export const FORCE_PUSH_MESSAGE =
  "The remote has commits you don't have. Force push only if you rewrote history on purpose. It still fails if someone else pushed meanwhile (force-with-lease).";

/** Only rejections because the remote has commits we lack (not auth or network errors). git output is LANG=C. */
export function isNonFastForward(error: string): boolean {
  return /\[rejected\]|non-fast-forward|fetch first|stale info/i.test(error);
}

/** "origin/feature/x" → ["origin", "feature/x"] when it is on one of the remotes. */
export function splitOnRemote(name: string | null, remotes: string[]): [string, string] | null {
  const remote = name ? remotes.find((r) => name.startsWith(`${r}/`)) : undefined;
  return name && remote ? [remote, name.slice(remote.length + 1)] : null;
}

/** Where a branch goes unless changed: its upstream, else the same name on origin (or the first remote), tracked. */
function defaultsFor(branch: Branch | undefined, remotes: string[], remote?: string): FormValues {
  const up = splitOnRemote(branch?.upstream ?? null, remotes);
  const to = remote ?? up?.[0] ?? (remotes.includes("origin") ? "origin" : remotes[0] ?? "");
  return { branch: branch?.name ?? "", remote: to, target: up && up[0] === to ? up[1] : branch?.name ?? "", track: !branch?.upstream };
}

/** Under the same name git also checks the server's commits were once in this branch; under another name only the last fetch. */
function forceNote(v: FormValues, where: string): string {
  const isSameName = !textOf(v, "target").trim() || textOf(v, "target").trim() === textOf(v, "branch");
  return isSameName ? `Force push replaces ${where} with your branch; it is refused if ${where} has commits you haven't pulled in.`
    : `Force push replaces ${where} with your branch; it is refused if ${where} changed since your last fetch.`;
}

function pushNote(v: FormValues, branch: Branch | undefined): string {
  const where = `${textOf(v, "remote")}/${textOf(v, "target") || textOf(v, "branch")}`;
  const isUpstream = !!branch && branch.upstream === where;
  const [ahead, behind] = isUpstream ? [trackCount(branch.track, "ahead"), trackCount(branch.track, "behind")] : [0, 0];
  const sends = !isUpstream ? `Sends ${textOf(v, "branch")} to ${where}.` : ahead ? `Sends ${commits(ahead)} to ${where}.` : `${where} already has everything.`;
  if (isOn(v, "force")) return `${sends} ${forceNote(v, where)}`;
  return behind ? `${sends} ${where} has ${commits(behind)} you don't have, so the push is refused until you pull.` : sends;
}

function pushRequestFor(branches: Branch[], remotes: string[], branchName: string): FormRequest {
  const find = (name: string) => branches.find((b) => b.name === name);
  return {
    title: "Push", confirmLabel: "Push",
    fields: [
      { kind: "select", key: "branch", label: "Branch", options: branches.map((b) => ({ value: b.name, label: b.name })) },
      { kind: "select", key: "remote", label: "To", options: remotes.map((r) => ({ value: r, label: r })) },
      { kind: "text", key: "target", label: "As", placeholder: "The same name" },
      { kind: "check", key: "track", label: "Track it (its default place to pull from and push to)" },
      { kind: "check", key: "tags", label: "Push all tags" },
      { kind: "check", key: "force", label: "Force push (refused if the server has commits you don't have)" },
    ],
    initial: { ...defaultsFor(find(branchName), remotes), tags: false, force: false },
    adjust: (v, changed) => (changed === "branch" || changed === "remote"
      ? { ...v, ...defaultsFor(find(textOf(v, "branch")), remotes, changed === "remote" ? textOf(v, "remote") : undefined) } : v),
    note: (v) => pushNote(v, find(textOf(v, "branch"))),
    isDanger: (v) => isOn(v, "force"),
  };
}

const optionsOf = (v: FormValues): PushOptions => ({
  branch: textOf(v, "branch"), remote: textOf(v, "remote"), target: textOf(v, "target").trim(),
  force: isOn(v, "force"), tags: isOn(v, "tags"), track: isOn(v, "track"),
});

/** Rejected because the remote moved on: offers the same push again with force-with-lease. */
async function runPush(ctx: CommandContext, options: PushOptions) {
  let isRejected = false;
  const ok = await ctx.runTask("Pushing", async () => {
    const res = await write.pushWithOptions(ctx.root, options);
    isRejected = !res.success && !options.force && isNonFastForward(res.error);
    return res;
  }, (msg) => msg);
  if (ok || !isRejected) return ok;
  const force = await ctx.confirm({ title: "Push was rejected", message: FORCE_PUSH_MESSAGE, confirmLabel: "Force push", danger: true });
  return force && ctx.runTask("Force pushing", () => write.pushWithOptions(ctx.root, { ...options, force: true }), (msg) => msg);
}

/** The push dialog for a branch; what was pushed and where, or null when it was called off or failed. */
export async function sendWithOptions(ctx: CommandContext, branchName: string): Promise<PushOptions | null> {
  const remotes = ctx.repoValue.data.remotes.map((r) => r.name);
  if (remotes.length === 0) {
    ctx.repoValue.notifyError("This repository has no remote. Add one before pushing.", "Can't push");
    return null;
  }
  const branches = ctx.repoValue.data.branches.filter((b) => !b.remote);
  const values = await ctx.form(pushRequestFor(branches, remotes, branchName));
  const options = values ? optionsOf(values) : null;
  return options && (await runPush(ctx, options)) ? options : null;
}

export async function pushWithOptions(ctx: CommandContext, branchName: string) {
  return (await sendWithOptions(ctx, branchName)) !== null;
}
