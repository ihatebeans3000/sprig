// File tree right-click. File: open, this file's history, blame, open in editor, reveal in Finder, copy path. Folder: Finder, copy path, collapse all.
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { appApi } from "@/lib/apiApp";
import { IS_MAC } from "@/lib/shortcuts";

type Report = (p: Promise<{ success: boolean; error?: string }>) => void;

interface MenuDeps {
  root: string;
  editor: string;
  report: Report;
  copy: (text: string, what: string) => void;
  files: ReturnType<typeof useFiles>;
  showHistory: (path: string) => void;
}

function commonItems(path: string, d: MenuDeps): MenuEntry[] {
  return [
    { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => d.report(appApi.revealFile(d.root, path)) },
    { label: "Copy path", run: () => d.copy(path, "the path") },
  ];
}

function fileItems(path: string, d: MenuDeps): MenuEntry[] {
  return [
    { label: "Open", run: () => { d.files.openFile(path); d.files.setTab("content"); } },
    { label: "Show history of this file", run: () => d.showHistory(path) },
    { label: "Blame", run: () => { d.files.openFile(path); d.files.setTab("blame"); } },
    "separator",
    { label: d.editor ? `Open in ${d.editor}` : "Open in default app", run: () => d.report(appApi.openFile(d.root, path, d.editor)) },
    ...commonItems(path, d),
  ];
}

export function useFileTreeMenu() {
  const { openMenu } = useContextMenu();
  const repo = useRepo();
  const files = useFiles();
  const { settings } = useSettings();
  const { copyText } = useCommitCommands();
  const deps: MenuDeps = {
    root: repo.repo.root, editor: settings.editorCommand.trim(), files, copy: (text, what) => void copyText(text, what),
    report: (p) => void p.then((r) => !r.success && r.error && repo.notifyError(r.error)),
    showHistory: (path) => { repo.setHistoryTarget({ all: true, rev: null, path }); repo.setView("history"); },
  };
  const dirItems = (path: string): MenuEntry[] => [...commonItems(path, deps), "separator", { label: "Collapse all folders", run: () => files.setExpanded(new Set()) }];
  return (e: React.MouseEvent, path: string, isDir: boolean) => openMenu(e, isDir ? dirItems(path) : fileItems(path, deps));
}
