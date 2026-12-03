// Tags: create one (and send it to a remote if asked), push one to a remote, delete one here and, if asked, on remotes
// too. Fetch brings tags along, so a tag deleted only here comes back while a remote still has it.
import { askFirst, type CommandContext } from "@/hooks/commandContext";
import { write } from "@/lib/apiWrite";
import { pushTagRequest } from "@/lib/gitConfirm";

/** The remote a new tag goes to: the current branch's upstream remote, else origin, else the first one. */
export function defaultRemote(ctx: CommandContext): string | null {
  const { remotes, status } = ctx.repoValue.data;
  const upstream = status?.head.upstream ?? "";
  const tracked = remotes.find((r) => upstream.startsWith(`${r.name}/`));
  return (tracked ?? remotes.find((r) => r.name === "origin") ?? remotes[0])?.name ?? null;
}

export async function createTag(ctx: CommandContext, oid: string) {
  const remote = defaultRemote(ctx);
  const answer = await ctx.prompt({
    title: "New tag", label: "Tag name", placeholder: "v1.2.0", confirmLabel: "Create tag",
    extra: { label: "Message", placeholder: "Optional. With a message the tag is annotated: it records who tagged it and when.", optional: true, multiline: true },
    option: remote ? { label: `Push it to ${remote}`, initial: false } : undefined,
  });
  if (!answer) return false;
  const name = answer.value;
  const isPushed = answer.option && remote !== null;
  const made = await ctx.runTask("Creating tag", () => write.createTag(ctx.root, name, oid, answer.extra || null), () => (isPushed ? "" : `Tagged ${name}.`));
  if (!made || !isPushed) return made;
  return ctx.runTask(`Pushing ${name}`, () => write.pushTag(ctx.root, remote, name), () => `Tagged ${name} and pushed it to ${remote}.`);
}

export async function pushTag(ctx: CommandContext, name: string, remote: string) {
  if (!(await askFirst(ctx, pushTagRequest(name, remote)))) return false;
  return ctx.runTask(`Pushing ${name}`, () => write.pushTag(ctx.root, remote, name), () => `Pushed ${name} to ${remote}.`);
}

/** Remote copies go first: if one fails (no access, offline), the tag is still here to try again. */
export async function deleteTag(ctx: CommandContext, name: string) {
  const remotes = ctx.repoValue.data.remotes.map((r) => r.name);
  const message = remotes.length === 0 ? "Removes the tag from this repository."
    : "Removes the tag from this repository. If a remote has it, the next fetch brings it back unless it is deleted there too.";
  const checked = await ctx.choose({
    title: `Delete tag ${name}?`, message, confirmLabel: "Delete tag", danger: true,
    choices: remotes.map((r) => ({ label: `Also delete it on ${r}`, initial: false })),
  });
  if (!checked) return false;
  const on = remotes.filter((_, i) => checked[i]);
  for (const remote of on) {
    if (!(await ctx.runTask(`Deleting ${name} on ${remote}`, () => write.deleteRemoteTag(ctx.root, remote, name)))) return false;
  }
  const done = on.length ? `Deleted tag ${name} here and on ${on.join(", ")}.` : `Deleted tag ${name}.`;
  return ctx.runTask("Deleting tag", () => write.deleteTag(ctx.root, name), () => done);
}
