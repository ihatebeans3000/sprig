// What the commit detail loads. For one, that commit (info, files, diff); for several, the combined change (oldest commit's parent → newest commit).
// Both feed the same detail view, so switching from one to several keeps the previous view until the new one is ready.
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import type { DetailSource } from "@/hooks/useDetailSnapshot";
import { api } from "@/lib/api";
import { commitSides } from "@/lib/images";
import type { Commit, CommitDetails, DiffOptions, FileStat } from "@/lib/types";

/** Empty tree to diff a root commit (no parent) against. */
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

export type DetailMeta =
  | { kind: "one"; commit: Commit; details: CommitDetails | null }
  | { kind: "many"; picked: Commit[]; stats: FileStat[] };

/** What to show before loading (on first open or when slow). Uses only info already in the list. */
export function placeholderMeta(picked: Commit[]): DetailMeta {
  return picked.length > 1 ? { kind: "many", picked, stats: [] } : { kind: "one", commit: picked[0], details: null };
}

export const statsOf = (meta: DetailMeta): FileStat[] => (meta.kind === "one" ? meta.details?.stats ?? [] : meta.stats);

function commitSource(root: string, commit: Commit, options: DiffOptions): DetailSource<DetailMeta> {
  return {
    key: ["one", root, commit.oid, options.context, options.ignoreWhitespace].join("\0"),
    loadMeta: async () => {
      const [d, f] = await Promise.all([api.fetchCommitDetails(root, commit.oid), api.fetchCommitFiles(root, commit.oid)]);
      return { meta: { kind: "one", commit, details: d.success ? d.data : null }, files: f.success ? f.data : [] };
    },
    loadDiff: (file) => api.fetchCommitDiff(root, commit.oid, file, options),
    imageSides: (file, diff) => commitSides(file.path, file.origPath, commit.parents[0] ?? null, commit.oid, diff),
  };
}

function rangeSource(root: string, picked: Commit[], options: DiffOptions): DetailSource<DetailMeta> {
  const [from, to] = [picked[picked.length - 1].parents[0] ?? EMPTY_TREE, picked[0].oid];
  return {
    key: ["many", root, ...picked.map((c) => c.oid), options.context, options.ignoreWhitespace].join("\0"),
    loadMeta: async () => {
      const [f, s] = await Promise.all([api.fetchRangeFiles(root, from, to), api.fetchRangeStats(root, from, to)]);
      return { meta: { kind: "many", picked, stats: s.success ? s.data : [] }, files: f.success ? f.data : [] };
    },
    loadDiff: (file) => api.fetchRangeDiff(root, from, to, file, options),
    imageSides: (file, diff) => commitSides(file.path, file.origPath, from === EMPTY_TREE ? null : from, to, diff),
  };
}

/** picked is in list order (newest first). Must hold at least one. */
export function useDetailSource(picked: Commit[]): DetailSource<DetailMeta> {
  const { repo } = useRepo();
  const { diffOptions } = useSettings();
  return picked.length > 1 ? rangeSource(repo.root, picked, diffOptions) : commitSource(repo.root, picked[0], diffOptions);
}
