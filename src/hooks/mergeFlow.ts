// Merge with a choice of how: fast-forward when possible (git's default), always a merge commit, only a fast-forward,
// squashed into staged changes, or stopped before the merge commit.
import { textOf, type FormValues } from "@/context/DialogContext";
import type { CommandContext } from "@/hooks/commandContext";
import { write, type MergeMode } from "@/lib/apiWrite";
import type { Branch } from "@/lib/types";

const MODES: { value: MergeMode; label: string }[] = [
  { value: "default", label: "Fast-forward if possible, else a merge commit" },
  { value: "no-ff", label: "Always create a merge commit (--no-ff)" },
  { value: "ff-only", label: "Only fast-forward (--ff-only)" },
  { value: "squash", label: "Squash into staged changes (--squash)" },
  { value: "no-commit", label: "Merge without committing (--no-commit)" },
];

function mergeNote(v: FormValues, from: string, into: string): string {
  const conflict = " If both changed the same lines, it stops at a conflict for you to resolve (or Abort).";
  switch (textOf(v, "mode") as MergeMode) {
    case "no-ff": return `Records the merge as its own commit on ${into}, so ${from} stays visible as a branch in the history.${conflict}`;
    case "ff-only": return `Moves ${into} forward to ${from} only if ${into} has no commits of its own; otherwise nothing changes.`;
    case "squash": return `Puts all of ${from}'s changes into ${into} as staged changes. Nothing is committed and ${from} isn't recorded as merged; commit them in Changes.${conflict}`;
    case "no-commit": return `Merges into the working tree and stops before the merge commit, so you can check or adjust it. Commit with Continue, or Abort.${conflict}`;
    default: return `Brings the commits of ${from} into ${into}.${conflict}`;
  }
}

const DONE: Record<MergeMode, (from: string) => string> = {
  "default": (from) => `Merged ${from}.`,
  "no-ff": (from) => `Merged ${from}.`,
  "ff-only": (from) => `Fast-forwarded to ${from}.`,
  "squash": (from) => `${from}'s changes are staged, with git's message in the commit box. Commit them in Changes.`,
  "no-commit": (from) => `Merged ${from} without committing. Continue commits it.`,
};

export async function mergeBranch(ctx: CommandContext, branch: Branch, current: string) {
  const values = await ctx.form({
    title: `Merge ${branch.name} into ${current}?`, confirmLabel: "Merge",
    fields: [{ kind: "select", key: "mode", label: "How", options: MODES }],
    initial: { mode: "default" },
    note: (v) => mergeNote(v, branch.name, current),
  });
  if (!values) return false;
  const mode = textOf(values, "mode") as MergeMode;
  return ctx.runTask("Merging", () => write.mergeBranch(ctx.root, branch.name, mode), () => DONE[mode](branch.name));
}
