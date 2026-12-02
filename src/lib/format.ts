import type { ChangeKind } from "@/lib/types";

const KIND_MARK: Record<ChangeKind, string> = {
  modified: "M",
  added: "A",
  deleted: "D",
  renamed: "R",
  copied: "C",
  typechange: "T",
  untracked: "?",
  conflicted: "!",
};

const KIND_LABEL: Record<ChangeKind, string> = {
  modified: "Modified",
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
  copied: "Copied",
  typechange: "Type changed",
  untracked: "New file",
  conflicted: "Conflict",
};

export function markOfKind(kind: ChangeKind): string {
  return KIND_MARK[kind];
}

export function labelOfKind(kind: ChangeKind): string {
  return KIND_LABEL[kind];
}

/** "a/b/c.txt" → { dir: "a/b/", name: "c.txt" }. Also splits Windows paths (C:\\a\\b). */
export function splitPath(path: string): { dir: string; name: string } {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut < 0 ? { dir: "", name: path } : { dir: path.slice(0, cut + 1), name: path.slice(cut + 1) };
}

export function shortenOid(oid: string): string {
  return oid.slice(0, 8);
}

const RELATIVE_STEPS: [number, string][] = [
  [60, "s"],
  [60, "m"],
  [24, "h"],
  [7, "d"],
];

/** Unix seconds to a short relative time like "5m ago", "3d ago". Past a week, the date. */
export function formatRelativeTime(unixSeconds: number, now: number = Date.now()): string {
  let value = Math.max(0, Math.floor(now / 1000) - unixSeconds);
  if (value < 45) return "just now";
  for (const [size, unit] of RELATIVE_STEPS) {
    if (value < size) return `${value}${unit} ago`;
    value = Math.floor(value / size);
  }
  return formatDate(unixSeconds);
}

export function formatDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "/Users/me/dev/app" → "~/dev" (just a short hint of where the repo lives). */
export function shortParent(path: string): string {
  const { dir } = splitPath(path);
  return dir.replace(/^\/Users\/[^/]+/, "~").replace(/^[A-Za-z]:\\Users\\[^\\]+/, "~").replace(/[/\\]$/, "");
}

/** Commit time: 2026/11/27 05:19:42 (local time). Fixed digit count keeps the width even in lists. */
export function formatDateTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** A count out of a branch's track text ("ahead 2, behind 3"): trackCount(track, "behind") → 3. */
export const trackCount = (track: string | null | undefined, word: "ahead" | "behind"): number =>
  Number(new RegExp(`${word} (\\d+)`).exec(track ?? "")?.[1] ?? 0);
