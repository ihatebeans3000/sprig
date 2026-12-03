// Next to the sidebar filter: the pinned apps as icons (a click opens the repository in it), and ⋯ with every installed
// app, the remote's web page, Finder, Copy path, and the choice of pinned apps.
import { useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Icon } from "@/components/Icon";
import { isOn, useDialogs } from "@/context/DialogContext";
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { appApi } from "@/lib/apiApp";
import { defaultPins, remoteWebPage, type Launcher } from "@/lib/launch";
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

function useOpenIn() {
  const { repo, notifyError } = useRepo();
  return (l: Launcher) => void appApi.openWith(repo.root, l.id).then((r) => !r.success && notifyError(r.error, `Can't open ${l.name}`));
}

/** ⋯: every app, the web page, Finder, Copy path, Choose pinned apps. */
function useMoreItems(launchers: Launcher[], choosePins: () => void): () => MenuEntry[] {
  const { repo, data, notifyError } = useRepo();
  const openIn = useOpenIn();
  const { copyText } = useCommitCommands();
  return () => {
    const web = remoteWebPage(data.remotes, data.status?.head, data.accounts);
    return [
      ...launchers.map((l): MenuEntry => ({ label: `Open in ${l.name}`, run: () => openIn(l) })),
      ...(launchers.length ? ["separator" as const] : []),
      ...(web ? [{ label: web.label, run: () => void openUrl(web.url).catch((e) => notifyError(String(e))) }] : []),
      { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => void appApi.revealFile(repo.root, "").then((r) => !r.success && notifyError(r.error)) },
      { label: "Copy path", run: () => void copyText(repo.root, "the path") },
      ...(launchers.length ? ["separator" as const, { label: "Choose pinned apps…", run: choosePins }] : []),
    ];
  };
}

function useChoosePins(launchers: Launcher[], pinned: string[]) {
  const { form } = useDialogs();
  const { patchSettings } = useSettings();
  return async () => {
    const values = await form({
      title: "Pinned apps", confirmLabel: "Save",
      message: "These sit as icons next to the filter; every app is also in ⋯.",
      fields: launchers.map((l) => ({ kind: "check", key: l.id, label: l.name })),
      initial: Object.fromEntries(launchers.map((l) => [l.id, pinned.includes(l.id)])),
    });
    if (values) void patchSettings({ launcherPins: launchers.filter((l) => isOn(values, l.id)).map((l) => l.id) });
  };
}

function AppButton({ launcher, onOpen }: { launcher: Launcher; onOpen: () => void }) {
  return (
    <button className="icon-btn quick__app" onClick={onOpen} title={`Open in ${launcher.name}`} aria-label={`Open in ${launcher.name}`}>
      {launcher.icon ? <img src={launcher.icon} alt="" /> : <span className="quick__letter">{launcher.name[0]}</span>}
    </button>
  );
}

export function QuickLaunch() {
  const { settings } = useSettings();
  const { openMenu } = useContextMenu();
  const launchers = useLaunchers();
  const pinned = settings.launcherPins ?? defaultPins(launchers);
  const openIn = useOpenIn();
  const moreItems = useMoreItems(launchers, () => void choosePins());
  const choosePins = useChoosePins(launchers, pinned);
  return (
    <div className="quick">
      {pinned.map((id) => launchers.find((l) => l.id === id)).filter((l): l is Launcher => !!l)
        .map((l) => <AppButton key={l.id} launcher={l} onOpen={() => openIn(l)} />)}
      <button className="icon-btn quick__more" onClick={(e) => openMenu(e, moreItems())} title="Open this repository in…" aria-label="Open this repository in…">
        <Icon name="more" size={14} />
      </button>
    </div>
  );
}
