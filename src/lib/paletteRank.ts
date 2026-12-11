// What the palette (⌘T / Shift twice) lists. Each group shows its best few; a group with more matches ends in a
// "N more" row, which shows the next MORE_STEP of them in place. With a query, the group with the best match comes first.
import type { IconName } from "@/components/Icon";
import { rankItems, scoreMatch } from "@/lib/fuzzy";

export type PaletteGroup = "Actions" | "Branches" | "Files" | "Commits" | "Tags" | "Repositories";

export interface PaletteItem {
  key: string;
  group: PaletteGroup;
  title: string;
  detail?: string;
  hint?: string;
  icon: IconName;
  searchText?: string;
  run: () => void;
  /** Secondary action, run with ⌘↵ / Ctrl+↵. */
  alt?: { label: string; run: () => void };
  /** A group's "more" row: choosing it shows more of the group and keeps the palette open. */
  isMore?: boolean;
}

export type Sources = Record<PaletteGroup, PaletteItem[]>;
/** Rows each group's "more" row has added. */
export type Extra = Partial<Record<PaletteGroup, number>>;

export const MORE_STEP = 50;
/** Rows each group shows before its "more" row, with a query. */
export const LIMITS: Record<PaletteGroup, number> = { Actions: 5, Branches: 6, Files: 8, Commits: 6, Tags: 4, Repositories: 6 };
const ORDER: PaletteGroup[] = ["Actions", "Branches", "Files", "Commits", "Tags", "Repositories"];
/** Without a query: these groups, in this order, with these limits. */
const EMPTY: [PaletteGroup, number][] = [["Repositories", 6], ["Branches", 4], ["Actions", 5]];
const NOUNS: Record<PaletteGroup, [string, string]> = {
  Actions: ["action", "actions"], Branches: ["branch", "branches"], Files: ["file", "files"],
  Commits: ["commit", "commits"], Tags: ["tag", "tags"], Repositories: ["repository", "repositories"],
};

export interface RankOptions {
  extra: Extra;
  /** Groups whose list stopped at a limit, so there may be more than listed (commits, read from git up to a count). */
  capped?: Partial<Record<PaletteGroup, boolean>>;
  onMore: (group: PaletteGroup) => void;
}

function moreRow(group: PaletteGroup, hidden: number, isCapped: boolean, onMore: (group: PaletteGroup) => void): PaletteItem {
  const [one, many] = NOUNS[group];
  const noun = hidden === 1 && !isCapped ? one : many;
  const title = `${hidden.toLocaleString("en-US")}${isCapped ? "+" : ""} more ${noun}`;
  return { key: `more:${group}`, group, title, icon: "chevron", isMore: true, run: () => onMore(group) };
}

function shown(group: PaletteGroup, items: PaletteItem[], limit: number, o: RankOptions): PaletteItem[] {
  const count = limit + (o.extra[group] ?? 0);
  if (items.length <= count) return items;
  return [...items.slice(0, count), moreRow(group, items.length - count, o.capped?.[group] === true, o.onMore)];
}

/** Commits come already picked and ordered by the backend. */
export function rankPalette(query: string, sources: Sources, o: RankOptions): PaletteItem[] {
  const q = query.trim();
  if (!q) return EMPTY.flatMap(([group, limit]) => shown(group, sources[group], limit, o));
  const ranked = ORDER.map((group) => {
    const items = group === "Commits" ? sources.Commits : rankItems(q, sources[group], (i) => i.searchText ?? i.title, Infinity);
    const top = group === "Commits" ? 0 : scoreMatch(q, items[0]?.searchText ?? items[0]?.title ?? "") ?? 0;
    return { group, items, top };
  });
  return ranked.filter((g) => g.items.length > 0).sort((a, b) => b.top - a.top).flatMap((g) => shown(g.group, g.items, LIMITS[g.group], o));
}
