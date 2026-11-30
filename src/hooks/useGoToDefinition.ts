// Go to definition (⌘+click): finds a name's definitions; one jumps straight to its line, several open a picker. None shows a notice.
// ⌘+click on the definition itself (going there would stay put) lists the name's usages, like VS Code and Android Studio.
// Stacks the prior position (current file and ⌘+clicked line) so ⌘[ goes back. Definitions may be outside the repo (packages, SDK).
import { useRef, useState } from "react";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { api } from "@/lib/api";
import type { Definition, GrepHit } from "@/lib/types";

export interface DefinitionChoice {
  name: string;
  /** definitions: definition candidates, usages: usages of that name. */
  mode: "definitions" | "usages";
  defs: Definition[];
}

/** Opens one definition (or usage), first pushing the current position for go back. For a usage, highlights every occurrence of the name in that file. */
function useOpenDefinition(from: string) {
  const files = useFiles();
  const origin = useRef(1);
  const open = (name: string, def: Definition) => {
    files.pushBack(from, origin.current);
    files.openAt(def.path, def.line, name, { caseSensitive: true, wholeWord: true, highlight: def.kind === "usage" });
  };
  return { open, origin };
}

const usageOf = (h: GrepHit): Definition => ({ path: h.path, line: h.line, kind: "usage", text: h.text.trim(), isExternal: false, label: h.path });

/** Usages of name (whole word, case-sensitive), excluding the definition itself (from:line). */
async function findUsages(root: string, name: string, rev: string | null, from: string, line: number) {
  const res = await api.grepFiles(root, name, rev, { wholeWord: true, caseSensitive: true });
  return res.success ? { uses: res.data.filter((h) => !(h.path === from && h.line === line)).map(usageOf), error: null } : { uses: [], error: res.error };
}

/** Shows results: usages list, or definitions (none: notice, one: open, several: picker). */
function useResultActions(from: string, rev: string | null, open: (name: string, def: Definition) => void) {
  const { repo, notifyDone, notifyError } = useRepo();
  const [choice, setChoice] = useState<DefinitionChoice | null>(null);
  const showUsages = async (name: string, line: number) => {
    const { uses, error } = await findUsages(repo.root, name, rev, from, line);
    if (error) return notifyError(error);
    if (uses.length === 0) return notifyDone(`${name} isn't used anywhere else.`);
    setChoice({ name, mode: "usages", defs: uses });
  };
  const pick = (name: string, defs: Definition[]) => {
    if (defs.length === 0) return notifyDone(`No definition found for ${name}.`);
    if (defs.length === 1) return open(name, defs[0]);
    setChoice({ name, mode: "definitions", defs });
  };
  return { choice, close: () => setChoice(null), showUsages, pick, notifyError };
}

export function useGoToDefinition(from: string, rev: string | null) {
  const { repo } = useRepo();
  const [looking, setLooking] = useState<string | null>(null);
  const { open, origin } = useOpenDefinition(from);
  const results = useResultActions(from, rev, open);
  const go = async (name: string, line = 1) => {
    origin.current = line;
    setLooking(name);
    const res = await api.findDefinitions(repo.root, name, rev, from);
    const isSelf = res.success && res.data.length > 0 && res.data.every((d) => d.path === from && d.line === line);
    if (isSelf) await results.showUsages(name, line);
    setLooking(null);
    if (!res.success) return results.notifyError(res.error);
    if (!isSelf) results.pick(name, res.data);
  };
  return { go, looking, choice: results.choice, close: results.close, open };
}
