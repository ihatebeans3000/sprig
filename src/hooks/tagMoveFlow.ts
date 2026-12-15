// Tags a server made again on another commit. Fetch keeps yours and says so in its toast; "Review…" shows where each
// side points and, if confirmed, takes the server's copy (backend: git/tag_moves.rs).
import type { ConfirmRequest } from "@/context/DialogContext";
import type { DoneMessage } from "@/context/RepoContext";
import type { CommandContext } from "@/hooks/commandContext";
import { write } from "@/lib/apiWrite";
import { shortenOid } from "@/lib/format";
import type { Fetched, MovedTag, TagMove, TagSide } from "@/lib/tagMoveTypes";

const MAX_LISTED = 5;

/** One per tag: the first server that has it on another commit. */
function uniqueTags(moved: MovedTag[]): MovedTag[] {
  const seen = new Set<string>();
  return moved.filter((m) => !seen.has(m.tag) && Boolean(seen.add(m.tag)));
}

/** "avalon has tag v1.2 on another commit." / "avalon has 3 tags on other commits." */
export function movedText(moved: MovedTag[]): string {
  if (moved.length === 1) return `${moved[0].remote} has tag ${moved[0].tag} on another commit.`;
  const remotes = new Set(moved.map((m) => m.remote));
  return remotes.size === 1 ? `${moved[0].remote} has ${moved.length} tags on other commits.` : `The servers have ${moved.length} tags on other commits.`;
}

/** Fetch's toast: git's last line, or the moved tags with "Review…" (it stays until pressed or closed). */
export function fetchedMessage(ctx: CommandContext, fetched: Fetched): DoneMessage {
  const moved = uniqueTags(fetched.movedTags);
  if (moved.length === 0) return `Fetched. ${fetched.summary}`;
  return { text: `Fetched. ${movedText(moved)}`, action: { label: "Review…", stays: true, run: () => void reviewMovedTags(ctx, moved) } };
}

const sideText = (s: TagSide | null, missing: string) => (s ? `${shortenOid(s.oid)}${s.subject ? `  ${s.subject}` : ""}` : missing);

function tagLines(m: TagMove): string {
  return [m.tag, `Yours: ${sideText(m.local, "gone")}`, `${m.remote}'s: ${sideText(m.server, "couldn't be checked")}`].join("\n");
}

/** Your commits that only the tag held: they go with it. */
function droppedNote(moves: TagMove[]): string {
  const dropped = moves.flatMap((m) => (!m.isKept && m.local ? [shortenOid(m.local.oid)] : []));
  if (dropped.length === 0) return "";
  const one = dropped.length === 1;
  return `\n\n${dropped.join(", ")} ${one ? "is" : "are"} on no branch or other tag here, so ${one ? "it" : "they"} won't be kept.`;
}

export function replaceRequest(moves: TagMove[]): ConfirmRequest {
  const one = moves.length === 1 ? moves[0] : null;
  const intro = one ? `${one.remote} has ${one.tag} on another commit than yours.` : "The server has these tags on other commits than yours.";
  const listed = moves.slice(0, MAX_LISTED).map(tagLines).join("\n\n");
  const more = moves.length > MAX_LISTED ? `\n\nand ${moves.length - MAX_LISTED} more` : "";
  return {
    title: one ? `Use ${one.remote}'s ${one.tag}?` : `Use the server's copy of ${moves.length} tags?`,
    message: `${intro} Fetch keeps a tag you already have, so yours stayed.\n\n${listed}${more}${droppedNote(moves)}`,
    confirmLabel: one ? `Use ${one.remote}'s tag` : "Use the server's tags",
    danger: moves.some((m) => !m.isKept),
  };
}

async function reviewMovedTags(ctx: CommandContext, moved: MovedTag[]) {
  const res = await write.describeMovedTags(ctx.root, moved);
  if (!res.success) return ctx.repoValue.notifyError(res.error, "Couldn't look at the tags");
  if (!(await ctx.confirm(replaceRequest(res.data)))) return;
  const done = moved.length === 1 ? `${moved[0].tag} now matches ${moved[0].remote}.` : `${moved.length} tags now match the server.`;
  await ctx.runTask("Updating tags", () => write.replaceMovedTags(ctx.root, moved), () => done);
}
