// App shell: wraps settings, shortcuts, dialogs and menus around the open repository view (welcome screen if none, git setup on a machine without git). Repository tabs sit at the very top of the content (above the toolbar).
import { listen } from "@tauri-apps/api/event";
import { recoverApi } from "@/lib/apiRecover";
import { IS_TAURI, IS_WINDOWS_APP } from "@/lib/shortcuts";
import { confirmLeave } from "@/lib/unsavedGuard";
import { useEffect, useState, type ReactNode } from "react";
import { ChangesView } from "@/components/ChangesView";
import { FilesView } from "@/components/files/FilesView";
import { CloneDialog } from "@/components/CloneDialog";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { RebaseDialog } from "@/components/RebaseDialog";
import { BackupsDialog, BranchHistoryDialog } from "@/components/RecoverDialogs";
import { ScreenDialogsProvider } from "@/context/ScreenDialogs";
import { HistoryView } from "@/components/HistoryView";
import { ErrorBar } from "@/components/ErrorBar";
import { OperationBanner } from "@/components/OperationBanner";
import { StashConflictBanner } from "@/components/StashConflictBanner";
import { ErrorBarProvider, useErrorNotices } from "@/context/ErrorBarContext";
import { Palette } from "@/components/Palette";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { GitGate } from "@/components/GitSetup";
import { Sidebar } from "@/components/Sidebar";
import { TabBar } from "@/components/TabBar";
import { Toast } from "@/components/Toast";
import { Toolbar } from "@/components/Toolbar";
import { Welcome } from "@/components/Welcome";
import { WindowControls } from "@/components/WindowControls";
import { DialogProvider } from "@/context/DialogContext";
import { FilesCompareProvider } from "@/context/FilesCompareContext";
import { FilesProvider, useFiles } from "@/context/FilesContext";
import { MenuProvider } from "@/context/MenuContext";
import { RepoProvider, useRepo } from "@/context/RepoContext";
import { SettingsProvider, useSettings } from "@/context/SettingsContext";
import { ShortcutProvider, useCommandHandlers } from "@/context/ShortcutContext";
import { ShortcutHints } from "@/components/ShortcutHints";
import { useRepoCommandHandlers } from "@/hooks/useRepoCommandHandlers";
import type { CloneRequest } from "@/hooks/useCloneJob";
import { useRepoTabs, type RepoTabs } from "@/hooks/useRepoTabs";
import { useSidebarToggle } from "@/hooks/useSidebarToggle";
import { useRepoSync } from "@/hooks/useRepoSync";
import { useStashDropPrompt } from "@/hooks/useStashDropPrompt";
import { useToast } from "@/hooks/useToast";
import { useUpdates } from "@/hooks/useUpdates";

/** ⌘Q with unsaved edits: the backend asks the page ("quit-requested"); quit once the edits are saved or dropped. */
function useQuitGuard() {
  useEffect(() => {
    if (!IS_TAURI) return;
    const pending = listen("quit-requested", () => void confirmLeave().then((ok) => ok && void recoverApi.quitApp()));
    return () => void pending.then((stop) => stop()).catch(() => undefined);
  }, []);
}

export default function App() {
  useQuitGuard();
  return (
    <SettingsProvider>
      <ShortcutProvider>
        <DialogProvider>
          <MenuProvider>
            <GitGate><AppBody /></GitGate>
            <ShortcutHints />
          </MenuProvider>
        </DialogProvider>
      </ShortcutProvider>
    </SettingsProvider>
  );
}

/** Clone dialog. When done, remembers the destination folder and opens it in a new tab. */
function useCloneWindow(tabs: RepoTabs, showDone: (text: string) => void) {
  const { patchSettings } = useSettings();
  const [isOpen, setOpen] = useState(false);
  const onCloned = (path: string, request: CloneRequest) => {
    setOpen(false);
    void patchSettings({ cloneFolder: request.parent.trim() });
    void tabs.open(path).then(() => showDone(`Cloned ${request.name.trim()}.`));
  };
  return { isOpen, open: () => setOpen(true), close: () => setOpen(false), onCloned };
}

function useAppCommands(tabs: RepoTabs, openSettings: () => void, openClone: () => void) {
  useCommandHandlers({
    settings: openSettings, open_repo: () => void tabs.pick(), clone_repo: openClone, next_tab: () => tabs.cycle(1), prev_tab: () => tabs.cycle(-1),
    remove_repo: () => tabs.active && void tabs.removeAsking(tabs.active),
  });
}

function AppBody() {
  const { toast, showError: toastError, showDone, dismissToast } = useToast();
  const errors = useErrorNotices(toastError);
  const tabs = useRepoTabs(errors.show);
  useEffect(() => errors.clear(), [tabs.repo?.root, errors.clear]);
  const clone = useCloneWindow(tabs, showDone);
  useUpdates(showDone, toastError);
  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const openSettings = () => setSettingsOpen(true);
  useAppCommands(tabs, openSettings, clone.open);
  return (
    <ErrorBarProvider value={errors.value}><div className="app-frame">
      <RepoArea tabs={tabs} showError={errors.show} clearError={errors.clear} showDone={showDone} onOpenSettings={openSettings} />
      {clone.isOpen && <CloneDialog onClose={clone.close} onCloned={clone.onCloned} />}
      {isSettingsOpen && <SettingsDialog repoRoot={tabs.repo?.root ?? null} onClose={() => setSettingsOpen(false)} />}
      <Toast toast={toast} onDismiss={dismissToast} />
      {IS_WINDOWS_APP && <WindowControls />}
    </div></ErrorBarProvider>
  );
}

interface RepoAreaProps {
  tabs: RepoTabs;
  showError: (text: string, title?: string) => void;
  clearError: () => void;
  showDone: (text: string) => void;
  onOpenSettings: () => void;
}

/** Open repository view. Welcome screen if none; blank background while opening (startup, tab switch) so the welcome screen doesn't flash. */
function RepoArea({ tabs, showError, clearError, showDone, onOpenSettings }: RepoAreaProps) {
  const { settings } = useSettings();
  const { repo } = tabs;
  const open = (p: string) => void tabs.open(p);
  const pick = () => void tabs.pick();
  const closeActive = () => tabs.active && tabs.close([tabs.active]);
  if (!repo) return tabs.isBusy ? <div className="app-frame__blank" /> : <Welcome onOpen={open} onPick={pick} onOpenSettings={onOpenSettings} listVersion={tabs.listVersion} />;
  return (
    <RepoProvider key={repo.root} repo={repo} initialScope={settings.historyScope} notifyError={showError} notifyDone={showDone} clearError={clearError} openRepo={open} pickRepo={pick}>
      <FilesProvider>
        <FilesCompareProvider>
          <RepoScreen onClose={closeActive} onOpenRepo={open} onPickRepo={pick} onOpenSettings={onOpenSettings}
            tabBar={<TabBar tabs={tabs} showDone={showDone} showError={showError} />} />
        </FilesCompareProvider>
      </FilesProvider>
    </RepoProvider>
  );
}

/** ⌘S collapses the sidebar; ⌘⇧F from any view goes to the Files view and opens the Find in Files dialog with Project scope (inside the Files view, that screen handles it itself). */
function useScreenCommands(toggleSidebar: () => void) {
  const { setView } = useRepo();
  const files = useFiles();
  useCommandHandlers({ toggle_sidebar: toggleSidebar, find: () => { files.requestFind("project"); setView("files"); } });
}

interface RepoScreenProps {
  onClose: () => void;
  onOpenRepo: (path: string) => void;
  onPickRepo: () => void;
  onOpenSettings: () => void;
  /** Repository tab bar at the very top of the content. */
  tabBar: ReactNode;
}

type ScreenDialog = { kind: "backups" } | { kind: "branch" } | { kind: "rebase"; from: string } | null;

/** Dialogs of the repository screen: recovery (menu, palette, the changes list) and "Edit history" (a commit's menu). */
function useScreenDialogState() {
  const [open, setOpen] = useState<ScreenDialog>(null);
  useCommandHandlers({ restore_discarded: () => setOpen({ kind: "backups" }), branch_history: () => setOpen({ kind: "branch" }) });
  const close = () => setOpen(null);
  const node = open?.kind === "backups" ? <BackupsDialog onClose={close} /> : open?.kind === "branch" ? <BranchHistoryDialog onClose={close} />
    : open?.kind === "rebase" ? <RebaseDialog from={open.from} onClose={close} /> : null;
  return { node, value: { openRebase: (from: string) => setOpen({ kind: "rebase", from }) } };
}

/** Sidebar state, repo syncing and the screen's command handlers. */
function useScreenSetup(onClose: () => void, togglePalette: () => void) {
  const sidebar = useSidebarToggle();
  useRepoSync();
  useStashDropPrompt();
  useRepoCommandHandlers(onClose, togglePalette);
  useScreenCommands(sidebar.toggle);
  return sidebar;
}

/** Bars under the toolbar: the last error, a paused merge or rebase, a stash pop stopped at conflicts. */
function ScreenBanners() {
  return <><ErrorBar /><OperationBanner /><StashConflictBanner /></>;
}

function RepoScreen({ onClose, onOpenRepo, onPickRepo, onOpenSettings, tabBar }: RepoScreenProps) {
  const { view } = useRepo();
  const [isPaletteOpen, setPaletteOpen] = useState(false);
  const dialogs = useScreenDialogState();
  const sidebar = useScreenSetup(onClose, () => setPaletteOpen((open) => !open));
  return (
    <ScreenDialogsProvider value={dialogs.value}><div className={sidebar.isCollapsed ? "shell shell--collapsed" : "shell"}>
      {!sidebar.isCollapsed && <Sidebar onClose={onClose} onOpenRepo={onOpenRepo} onPickRepo={onPickRepo} />}
      <main className="main">
        {tabBar}
        <Toolbar onOpenPalette={() => setPaletteOpen(true)} onOpenSettings={onOpenSettings} />
        <ScreenBanners />
        <ErrorBoundary resetKey={view}>{view === "changes" ? <ChangesView /> : view === "files" ? <FilesView /> : <HistoryView />}</ErrorBoundary>
      </main>
      {isPaletteOpen && <Palette onClose={() => setPaletteOpen(false)} onOpenRepo={onOpenRepo} />}
      {dialogs.node}
    </div></ScreenDialogsProvider>
  );
}
