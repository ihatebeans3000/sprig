// Dev server only: fakes the Files view commands (list, read, save, blame). Saved content is kept for this session.
// For measuring: set window.__mockDiskChange = "lib/main.dart" and the next read behaves as if that file changed on disk.
import { DEMO_COMMITS, REMOTE_HEADS } from "@/dev/demoHistory";
import { demoStatus, demoTracked } from "@/dev/fixtures";
import { matchRanges } from "@/lib/findMatch";
import type { BlameGroup, BranchStart, Definition, FileChange, FileContent, GrepHit, RepoFile } from "@/lib/types";

type Args = Record<string, unknown>;

const SAMPLE_DART = `import 'package:flutter/material.dart';

/// Keeps only one job per document (so stale edits aren't resent on a slow network).
class QueueStore {
  QueueStore(this._db);

  final Database _db;
  static const maxRetries = 5;

  Future<void> push(SyncJob job) async {
    await _db.delete('jobs', where: 'doc_id = ?', whereArgs: [job.docId]);
    await _db.insert('jobs', job.toMap());
  }

  Future<List<SyncJob>> pending() async {
    final rows = await _db.query('jobs', orderBy: 'created_at');
    return rows.map(SyncJob.fromMap).toList();
  }
}
`;

const EXTERNAL_FILE = "/Users/demo/flutter/packages/flutter/lib/src/widgets/framework.dart";
const EXTERNAL_TEXT = "// Copyright 2014 The Flutter Authors.\n\nabstract class Database {\n  Future<void> delete(String table);\n}\n\nabstract class BuildContext {\n  Widget get widget;\n}\n";

const texts = new Map<string, string>();
let version = 0;

const hashOf = (text: string) => `h${text.length}-${[...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)}`;

/** Before any save in this session. */
const startTextOf = (path: string) => (path.endsWith(".md") ? "# Field notes\n\nOffline-first notes app.\n" : path.endsWith(".yaml") ? "name: field_notes\nversion: 1.4.0\n" : SAMPLE_DART);

/** queue_store.dart (modified in the demo status) as committed: no doc comment yet, 3 retries, and a _notify() call since removed. */
const COMMITTED: Record<string, string> = {
  "lib/sync/queue_store.dart": SAMPLE_DART.replace(/\/\/\/ Keeps only one job.*\n/, "").replace("maxRetries = 5", "maxRetries = 3")
    .replace("    await _db.insert('jobs', job.toMap());\n", "    await _db.insert('jobs', job.toMap());\n    _notify();\n"),
};

/** Where feature/offline-sync left main: queue_store.dart had no pending() yet, main.dart retried twice, no retry_policy.dart. */
const BRANCH_START = REMOTE_HEADS["origin/main"];
const AT_BRANCH_START: Record<string, string> = {
  "lib/sync/queue_store.dart": (COMMITTED["lib/sync/queue_store.dart"] ?? "").replace(/\n  Future<List<SyncJob>> pending\(\)[\s\S]*?\n  }\n/, ""),
  "lib/main.dart": SAMPLE_DART.replace("maxRetries = 5", "maxRetries = 2"),
};
const NEW_ON_BRANCH = ["lib/sync/retry_policy.dart"];

/** The file at a commit, as git show would give it (an untracked file isn't in any commit). */
function committedTextOf(path: string, rev: string): string {
  const isMissing = !demoTracked.includes(path) || (rev === BRANCH_START && NEW_ON_BRANCH.includes(path));
  if (isMissing) throw new Error(`fatal: path '${path}' exists on disk, but not in '${rev}'`);
  return (rev === BRANCH_START ? AT_BRANCH_START[path] : undefined) ?? COMMITTED[path] ?? startTextOf(path);
}

/** What the branch changed since it left main: the working tree's changes plus main.dart, changed in a commit. */
function branchStart(base: unknown): BranchStart {
  const changed = [...demoStatus.staged, ...demoStatus.unstaged].filter((f) => f.kind !== "untracked");
  const committed: FileChange = { path: "lib/main.dart", origPath: null, kind: "modified", conflict: null };
  return { base: base ? String(base) : "origin/main", oid: BRANCH_START, files: [...changed, committed] };
}

function textOf(path: string): string {
  if (!texts.has(path)) texts.set(path, startTextOf(path));
  const changed = (window as unknown as { __mockDiskChange?: string }).__mockDiskChange;
  if (changed === path) {
    (window as unknown as { __mockDiskChange?: string }).__mockDiskChange = undefined;
    texts.set(path, `${texts.get(path) ?? ""}// changed by someone else\n`);
  }
  return texts.get(path) ?? "";
}

function contentOf(path: string, rev: unknown): FileContent {
  if (path.endsWith(".plist")) return { text: null, reason: "binary", size: 2048, hash: "bin", lineEnding: "none", bom: false, isEditable: false, linkTarget: null };
  const text = rev ? committedTextOf(path, String(rev)) : textOf(path);
  return { text, reason: null, size: text.length, hash: hashOf(text), lineEnding: "lf", bom: false, isEditable: !rev, linkTarget: null };
}

export const fileHandlers: Record<string, (args: Args) => unknown> = {
  list_files: (a): RepoFile[] => [
    ...demoTracked.map((path) => ({ path, kind: "file" as const, isUntracked: false })),
    ...(a.rev ? [] : [{ path: "lib/sync/notes.md", kind: "file" as const, isUntracked: true }]),
  ],
  read_file: (a) => contentOf(String(a.path), a.rev),
  branch_start: (a) => branchStart(a.base),
  save_file: (a) => {
    const path = String(a.path);
    if (hashOf(textOf(path)) !== a.expectedHash) throw new Error("The file changed on disk after you opened it.");
    texts.set(path, String(a.text));
    version++;
    return contentOf(path, null);
  },
  grep_files: (a): GrepHit[] => {
    const q = String(a.query ?? "").trim();
    if (q.length < 2) return [];
    if (a.regex) { try { new RegExp(q); } catch { throw new Error(`fatal: invalid regular expression: ${q}`); } }
    const opts = { caseSensitive: !!a.caseSensitive, wholeWord: !!a.wholeWord, regex: !!a.regex };
    const paths = a.path ? [String(a.path)] : demoTracked;
    return paths.flatMap((path) => contentOf(path, a.rev).text?.split("\n").map((text, i) => ({ path, line: i + 1, text })) ?? [])
      .filter((h) => matchRanges(h.text, q, opts).length > 0).slice(0, 1000);
  },
  find_definitions: (a): Definition[] => {
    const name = String(a.name ?? "");
    const def = new RegExp(`(class|enum|mixin)\\s+${name}\\b|^\\s*${name}\\(|\\b(final|var|const|late)\\b[^=;(]*\\b${name}\\s*[;=]|^\\s*[\\w<>?]+\\s+${name}\\s*\\(`);
    const scan = (paths: string[]) => paths.flatMap((path) => (contentOf(path, a.rev).text ?? "").split("\n")
      .map((text, i) => ({ path, line: i + 1, text: text.trim(), kind: /class|enum|mixin/.test(text) ? "class" : text.includes("(") ? "method" : "field", isExternal: false, label: path }))
      .filter((d) => def.test(d.text)));
    // Like the backend, drop constructors (same-named methods) in files that declare the class.
    const tidy = (defs: Definition[]) => defs.filter((d) => d.kind !== "method" || !defs.some((c) => c.kind === "class" && c.path === d.path));
    const here = a.from ? tidy(scan([String(a.from)])) : [];
    const inRepo = here.length ? here : scan(demoTracked).slice(0, 100);
    if (inRepo.length || !/^[A-Z]/.test(name)) return inRepo;
    // Types not in the repository resolve as if in the Flutter package (external file, read-only).
    return [{ path: EXTERNAL_FILE, line: 3, kind: "class", text: `abstract class ${name} {`, isExternal: true, label: "package:flutter/src/widgets/framework.dart" }];
  },
  read_external_file: () => ({ content: { text: EXTERNAL_TEXT, reason: null, size: EXTERNAL_TEXT.length, hash: "ext", lineEnding: "lf", bom: false, isEditable: false, linkTarget: null }, label: "package:flutter/src/widgets/framework.dart" }),
  warm_definitions: () => null,
  blame_file: (a): BlameGroup[] => {
    const lines = contentOf(String(a.path), a.rev).text?.split("\n").length ?? 1;
    const groups: BlameGroup[] = [];
    for (let start = 1, i = 0; start <= lines; i++) {
      const c = DEMO_COMMITS[i % DEMO_COMMITS.length];
      const count = Math.min(lines - start + 1, 2 + (i % 4));
      groups.push({ oid: c.oid, author: c.authorName, authorEmail: c.authorEmail, authorTime: c.authorTime, summary: c.subject, start, count, isUncommitted: version > 0 && i === 1 });
      start += count;
    }
    return groups;
  },
};
