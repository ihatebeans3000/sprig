// Shortcut and menu command handling while a repo is open.
import { useRepo, type RepoValue } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommandHandlers, type Handlers } from "@/context/ShortcutContext";
import { useBranchCommands } from "@/hooks/useBranchCommands";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
import { useSubmoduleCommands } from "@/hooks/submoduleFlows";
import { useCommandContext } from "@/hooks/commandContext";
import { applyPatch } from "@/hooks/patchFlow";
import { useWorkCommands } from "@/hooks/useWorkCommands";

function viewHandlers(repo: RepoValue): Handlers {
  const showHistory = (all: boolean) => {
    repo.setHistoryTarget({ all, rev: null, path: null });
    repo.setView("history");
  };
  return {
    view_changes: () => repo.setView("changes"),
    view_history: () => repo.setView("history"),
    view_files: () => repo.setView("files"),
    history_all: () => showHistory(true),
    history_current: () => showHistory(false),
    refresh: () => void repo.reloadAll(true),
  };
}

/** Refuses new tasks while one is running (same as a disabled button). */
function useRepoActionHandlers(repo: RepoValue): Handlers {
  const remote = useRemoteCommands();
  const work = useWorkCommands();
  const { newBranch } = useBranchCommands();
  const submodules = useSubmoduleCommands();
  const ctx = useCommandContext();
  const idle = (fn: () => unknown) => () => { if (!repo.busy && repo.data.status) void fn(); };
  return {
    fetch: idle(remote.fetchAll),
    pull: idle(remote.pull),
    push: idle(remote.push),
    stage_all: idle(work.stageAll),
    stash: idle(work.saveStash),
    new_branch: idle(() => newBranch(null, repo.data.status?.head.branch ?? "HEAD")),
    add_submodule: idle(submodules.add),
    apply_patch: idle(() => applyPatch(ctx)),
    update_submodules: idle(submodules.updateAll),
  };
}

export function useRepoCommandHandlers(onClose: () => void, togglePalette: () => void) {
  const repo = useRepo();
  const { settings, saveSettings } = useSettings();
  const actions = useRepoActionHandlers(repo);
  useCommandHandlers({
    ...viewHandlers(repo),
    ...actions,
    search: togglePalette,
    close_repo: onClose,
    toggle_tree: () => void saveSettings({ ...settings, treeView: !settings.treeView }),
  });
}
