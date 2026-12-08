// A machine without git: at launch this screen stands in for the app and says how to get git. The app goes on by
// itself once git is there (useGitGate looks again every few seconds).
import { useEffect, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { Wordmark } from "@/components/Welcome";
import { WindowControls } from "@/components/WindowControls";
import { useCommandHandlers } from "@/context/ShortcutContext";
import { useGitGate } from "@/hooks/useGitGate";
import { appApi } from "@/lib/apiApp";
import type { GitInfo } from "@/lib/gitInfo";
import { IS_WINDOWS_APP } from "@/lib/shortcuts";

const DOWNLOAD_URL = "https://git-scm.com/downloads";
const NEEDS = "Sprig needs git to open and clone repositories.";
const FROM_APPLE = `${NEEDS} Apple's Command Line Tools include it, and macOS keeps them up to date.`;
const FROM_WEB = `${NEEDS} Download it from git-scm.com and run the installer.`;
const WAITING = "Sprig goes on by itself once git is installed.";
const INSTALLER_OPEN = `Finish in Apple's installer window (it may be behind this one). ${WAITING}`;
const INSTALLER_CLOSED = "Apple's installer closed before git was installed. Open it again with the button above.";
const INSTALLER_LOOK_MS = 2000;

/** The app once this machine is known to have git. Until then the setup screen, or a blank frame for the moment it takes to look. */
export function GitGate({ children }: { children: ReactNode }) {
  const { gate, check } = useGitGate();
  if (gate.state === "ready") return <>{children}</>;
  return (
    <div className="app-frame">
      {gate.state === "missing" ? <GitSetup info={gate.info} onCheck={check} /> : <div className="app-frame__blank" />}
      {IS_WINDOWS_APP && <WindowControls />}
    </div>
  );
}

/** Once Apple's installer has been seen open, notices it closing while git is still missing (cancelled, or it failed). */
function useInstallerWatch(watching: boolean, setNote: (note: string) => void) {
  useEffect(() => {
    if (!watching) return;
    let seen = false;
    const look = () => void appApi.installerOpen().then((res) => {
      if (res.success && res.data) seen = true;
      else if (res.success && seen) setNote(INSTALLER_CLOSED);
    });
    const timer = window.setInterval(look, INSTALLER_LOOK_MS);
    return () => window.clearInterval(timer);
  }, [watching, setNote]);
}

/** Opens Apple's installer, or the download page where there is none, and says what happens next. */
function useInstall(canInstallTools: boolean) {
  const [note, setNote] = useState(WAITING);
  useInstallerWatch(note === INSTALLER_OPEN, setNote);
  const install = async () => {
    if (!canInstallTools) return void openUrl(DOWNLOAD_URL).catch((e: unknown) => setNote(String(e)));
    const res = await appApi.installCommandLineTools();
    setNote(res.success ? INSTALLER_OPEN : res.error);
  };
  return { note, install };
}

function GitSetup({ info, onCheck }: { info: GitInfo; onCheck: () => void }) {
  const [settingsTab, setSettingsTab] = useState<"general" | "git" | null>(null);
  useCommandHandlers({ settings: () => setSettingsTab("general") });
  const closeSettings = () => {
    setSettingsTab(null);
    onCheck();
  };
  return (
    <main className="welcome">
      <div className="titlebar-drag" data-tauri-drag-region />
      <div className="welcome__inner">
        <Wordmark onOpenSettings={() => setSettingsTab("general")} />
        <SetupCard canInstallTools={info.canInstallTools} onSetPath={() => setSettingsTab("git")} />
      </div>
      {settingsTab && <SettingsDialog repoRoot={null} initialTab={settingsTab} onClose={closeSettings} />}
    </main>
  );
}

function SetupCard({ canInstallTools, onSetPath }: { canInstallTools: boolean; onSetPath: () => void }) {
  const { note, install } = useInstall(canInstallTools);
  return (
    <section className="gitmissing" aria-label="Git isn't installed">
      <h2 className="gitmissing__title">Git isn't installed</h2>
      <p className="gitmissing__text">{canInstallTools ? FROM_APPLE : FROM_WEB}</p>
      <div className="gitmissing__actions">
        <button className="btn btn--primary" onClick={() => void install()}>{canInstallTools ? "Install Apple's Command Line Tools" : "Download Git"}</button>
        <button className="btn btn--ghost" onClick={onSetPath}>Set where git is…</button>
      </div>
      <p className="gitmissing__note" role="status">{note}</p>
    </section>
  );
}
