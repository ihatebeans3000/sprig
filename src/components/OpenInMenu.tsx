// The toolbar's ⋯: open the repository in a developer app installed here (with the app's icon), the current branch on the
// remote's web page, the folder in Finder, or copy its path.
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Icon } from "@/components/Icon";
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { appApi } from "@/lib/apiApp";
import { remoteWebPage, type Launcher } from "@/lib/launch";
import { IS_MAC } from "@/lib/shortcuts";

let installedOnce: Promise<Launcher[]> | null = null;

/** The installed apps, read once per run (icons are converted the first time and kept on disk). */
function useLaunchers(): Launcher[] {
  const [list, setList] = useState<Launcher[]>([]);
  useEffect(() => {
    installedOnce ??= appApi.listLaunchers().then((r) => (r.success ? r.data : []));
    let isLive = true;
    void installedOnce.then((l) => isLive && setList(l));
    return () => { isLive = false; };
  }, []);
  return list;
}

function useOpenInItems(): () => MenuEntry[] {
  const { repo, data, notifyError } = useRepo();
  const launchers = useLaunchers();
  const { copyText } = useCommitCommands();
  const report = (p: Promise<{ success: boolean; error?: string }>) => void p.then((r) => !r.success && r.error && notifyError(r.error));
  return () => {
    const web = remoteWebPage(data.remotes, data.status?.head, data.accounts);
    return [
      ...launchers.map((l): MenuEntry => ({ label: `Open in ${l.name}`, image: l.icon ?? undefined, run: () => report(appApi.openWith(repo.root, l.id)) })),
      ...(launchers.length ? ["separator" as const] : []),
      ...(web ? [{ label: web.label, run: () => void openUrl(web.url).catch((e) => notifyError(String(e))) }] : []),
      { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => report(appApi.revealFile(repo.root, "")) },
      { label: "Copy path", run: () => void copyText(repo.root, "the path") },
    ];
  };
}

export function OpenInButton() {
  const { openMenuAt } = useContextMenu();
  const items = useOpenInItems();
  const open = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenuAt(r.left, r.bottom + 4, items());
  };
  return (
    <button className="icon-btn" onClick={open} title="Open this repository in…" aria-label="Open this repository in…">
      <Icon name="more" />
    </button>
  );
}
