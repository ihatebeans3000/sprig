// Git Flow: set up the branch rules, start a feature / release / hotfix, finish one. Sprig runs the steps itself (no
// git-flow tool needed) and keeps the rules where git-flow tools look (gitflow.* in the repository's git config).
import { isOn, textOf, type FormRequest, type FormValues } from "@/context/DialogContext";
import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { write } from "@/lib/apiWrite";
import { backMergeTarget, flowKindOf, type FinishOptions, type FinishOutcome, type FlowConfig, type FlowKind } from "@/lib/flowTypes";

const KEYS: (keyof FlowConfig)[] = ["main", "develop", "feature", "release", "hotfix", "versionTag"];

/** The branch releases come from: the configured one, else main or master if there, else the current branch. */
function defaultsFor(ctx: CommandContext): FlowConfig {
  const { flow, branches, status } = ctx.repoValue.data;
  if (flow) return flow;
  const local = branches.filter((b) => !b.remote).map((b) => b.name);
  const main = ["main", "master"].find((n) => local.includes(n)) ?? status?.head.branch ?? "main";
  return { main, develop: "develop", feature: "feature/", release: "release/", hotfix: "hotfix/", versionTag: "" };
}

function setUpRequest(ctx: CommandContext): FormRequest {
  const text = (key: keyof FlowConfig, label: string, placeholder?: string) => ({ kind: "text", key, label, placeholder }) as const;
  const local = ctx.repoValue.data.branches.filter((b) => !b.remote).map((b) => b.name);
  return {
    title: ctx.repoValue.data.flow ? "Git Flow settings" : "Set up Git Flow", confirmLabel: "Save",
    message: "Branch rules for this repository, kept in its git config (gitflow.*), so git-flow tools follow them too.",
    fields: [text("main", "Production releases branch"), text("develop", "Next release development branch"), text("feature", "Feature prefix"),
      text("release", "Release prefix"), text("hotfix", "Hotfix prefix"), text("versionTag", "Version tag prefix", "None, or v for v2.4.0")],
    initial: { ...defaultsFor(ctx) },
    note: (v) => (local.includes(textOf(v, "develop")) ? "" : `${textOf(v, "develop")} doesn't exist yet: it is made from ${textOf(v, "main")}.`),
  };
}

async function setUp(ctx: CommandContext) {
  const values = await ctx.form(setUpRequest(ctx));
  if (!values) return false;
  const config = Object.fromEntries(KEYS.map((k) => [k, textOf(values, k).trim()])) as unknown as FlowConfig;
  return ctx.runTask("Setting up Git Flow", () => write.flowInit(ctx.root, config), () => "Git Flow is set up. Start a feature from the Git Flow button.");
}

const LABELS: Record<FlowKind, { name: string; placeholder: string }> = {
  feature: { name: "Feature name", placeholder: "offline-banner" },
  release: { name: "Release version", placeholder: "2.4.0" },
  hotfix: { name: "Hotfix version", placeholder: "2.4.1" },
};

/** A place to start from that isn't a branch: a commit picked in the history. */
export interface StartPoint {
  value: string;
  label: string;
}

function startRequest(ctx: CommandContext, c: FlowConfig, kind: FlowKind, at?: StartPoint): FormRequest {
  const base = kind === "hotfix" ? c.main : c.develop;
  const local = ctx.repoValue.data.branches.filter((b) => !b.remote).map((b) => b.name);
  const prefix = c[kind];
  const options = [...(at ? [at] : []), ...[...new Set([base, ...local])].map((n) => ({ value: n, label: n }))];
  return {
    title: `Start a ${kind}`, confirmLabel: `Start ${kind}`,
    fields: [
      { kind: "text", key: "name", label: LABELS[kind].name, placeholder: LABELS[kind].placeholder },
      { kind: "select", key: "startAt", label: "Start at", options },
    ],
    initial: { name: "", startAt: at?.value ?? base },
    note: (v) => `Makes ${prefix}${textOf(v, "name").trim() || "…"} from ${options.find((o) => o.value === textOf(v, "startAt"))?.label ?? textOf(v, "startAt")} and switches to it.`,
  };
}

async function start(ctx: CommandContext, kind: FlowKind, at?: StartPoint) {
  const c = ctx.repoValue.data.flow;
  if (!c) return setUp(ctx);
  const values = await ctx.form(startRequest(ctx, c, kind, at));
  const name = values ? textOf(values, "name").trim() : "";
  if (!values || !name) return false;
  const startAt = textOf(values, "startAt");
  return ctx.runTask(`Starting ${kind}`, () => write.flowStart(ctx.root, kind, name, startAt), (branch) => `Started ${branch}.`);
}

/** back: where the branch goes after main (develop, or the open release for a hotfix). */
function finishSteps(c: FlowConfig, branch: string, kind: FlowKind, back: string, v: FormValues): string {
  const tag = `${c.versionTag}${flowKindOf(c, branch)?.name ?? ""}`;
  const tagged = textOf(v, "tagMessage").trim() ? `, tags ${c.main} as ${tag}` : "";
  const rebased = isOn(v, "rebase") ? `Replays ${branch} on ${c.develop}, then merges it` : `Merges ${branch}`;
  const into = kind === "feature" ? `${rebased} into ${c.develop}` : `Merges ${branch} into ${c.main}${tagged}, merges it into ${back}`;
  const later = back !== c.develop ? ` (${c.develop} gets the fix when ${back} finishes)` : "";
  const deleted = isOn(v, "deleteBranch") ? ` and deletes ${branch}` : "";
  return `${into}${later}, switches to ${back}${deleted}. Push the branches${tagged ? " and the tag" : ""} to share them.`;
}

function finishRequest(c: FlowConfig, branch: string, kind: FlowKind, back: string): FormRequest {
  const check = (key: string, label: string) => ({ kind: "check", key, label }) as const;
  const name = flowKindOf(c, branch)?.name ?? "";
  const fields = kind === "feature"
    ? [check("rebase", `Rebase on ${c.develop} before merging`), check("noFf", "Always a merge commit (no fast-forward)"), check("deleteBranch", "Delete the branch")]
    : [{ kind: "text", key: "tagMessage", label: "Tag message (empty: no tag)" } as const, check("deleteBranch", "Delete the branch")];
  return {
    title: `Finish ${branch}?`, confirmLabel: `Finish ${kind}`, fields,
    initial: { rebase: false, noFf: true, deleteBranch: true, tagMessage: kind === "release" ? `Release ${name}` : kind === "hotfix" ? `Hotfix ${name}` : "" },
    note: (v) => finishSteps(c, branch, kind, back, v),
  };
}

const finishedText = (branch: string, o: FinishOutcome) =>
  `Finished ${branch}${o.mergedInto.length ? `: merged into ${o.mergedInto.join(" and ")}` : ""}${o.tag ? `, tagged ${o.tag}` : ""}.`;

async function finish(ctx: CommandContext, branch: string) {
  const c = ctx.repoValue.data.flow;
  const kind = c && flowKindOf(c, branch)?.kind;
  if (!c || !kind) return false;
  const local = ctx.repoValue.data.branches.filter((b) => !b.remote).map((b) => b.name);
  const values = await ctx.form(finishRequest(c, branch, kind, backMergeTarget(c, kind, local)));
  if (!values) return false;
  const options: FinishOptions = { tagMessage: textOf(values, "tagMessage").trim(), deleteBranch: isOn(values, "deleteBranch"), noFf: kind !== "feature" || isOn(values, "noFf"), rebase: isOn(values, "rebase") };
  return ctx.runTask(`Finishing ${branch}`, () => write.flowFinish(ctx.root, branch, options), (o) => finishedText(branch, o));
}

export function useFlowCommands() {
  const ctx = useCommandContext();
  return {
    setUp: () => setUp(ctx),
    start: (kind: FlowKind, at?: StartPoint) => start(ctx, kind, at),
    finish: (branch: string) => finish(ctx, branch),
  };
}
