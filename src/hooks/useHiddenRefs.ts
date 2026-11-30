// Branches hidden from history (saved per repo in settings). A branch as refs/heads/x, a folder as a pattern like refs/heads/feature/*.
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import type { Branch } from "@/lib/types";

export const refOfBranch = (b: Branch) => (b.remote ? `refs/remotes/${b.name}` : `refs/heads/${b.name}`);
/** Folder key ("local:feature/x" · "remote:origin/feature") → pattern covering everything under it. */
export const refOfFolder = (key: string) => {
  const [kind, path] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  return `${kind === "remote" ? "refs/remotes" : "refs/heads"}/${path}/*`;
};

/** Hidden if the exact pattern is hidden or it sits under a hidden folder pattern. */
export function isRefHidden(list: string[], ref: string): boolean {
  return list.includes(ref) || list.some((p) => p.endsWith("/*") && ref.startsWith(p.slice(0, -1)));
}

export function useHiddenRefs() {
  const { repo } = useRepo();
  const { settings, saveSettings } = useSettings();
  const list = settings.hiddenRefs?.[repo.root] ?? [];
  const store = (next: string[]) => void saveSettings({ ...settings, hiddenRefs: { ...settings.hiddenRefs, [repo.root]: next } });
  return {
    list,
    isHidden: (ref: string) => isRefHidden(list, ref),
    /** Unhides an already hidden pattern, else hides it (hiding a folder clears the individual entries inside it). */
    toggle: (ref: string) => store(list.includes(ref) ? list.filter((r) => r !== ref)
      : [...list.filter((r) => !(ref.endsWith("/*") && r.startsWith(ref.slice(0, -1)))), ref]),
    showAll: () => store([]),
  };
}
