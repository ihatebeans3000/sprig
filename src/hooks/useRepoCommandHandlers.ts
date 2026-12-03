// Shortcut and menu command handling while a repo is open.
import { useRepo, type RepoValue } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommandHandlers, type Handlers } from "@/context/ShortcutContext";
import { useBranchCommands } from "@/hooks/useBranchCommands";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
import { useSubmoduleCommands } from "@/hooks/submoduleFlows";
import { useCommandContext } from "@/hooks/commandContext";
import { applyPatch } from "@/hooks/patchFlow";
import { useFlowCommands } from "@/hooks/flowFlows";
import { flowKindOf } from "@/lib/flowTypes";
import { useWorkCommands } from "@/hooks/useWorkCommands";

function viewHandlers(repo: RepoValue): Handlers {
  const showHistory = (all: boolean) => {
    repo.setHistoryTarget({ all, rev: null, path: null });
    repo.setView("history");
  };
  return {
    // A second ⌘1 in the Changes view goes to the commit message.
    view_changes: () => (repo.view === "changes" ? document.querySelector<HTMLTextAreaElement>(".commitbox__input")?.focus() : repo.setView("changes")),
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
    fetch: idle(remote.fetchAll), pull: idle(remote.pull), push: idle(remote.push),
    pull_options: idle(remote.pullAsking), push_options: idle(remote.pushAsking),
    stage_all: idle(work.stageAll),
    stash: idle(work.saveStash),
    new_branch: idle(() => newBranch(null, repo.data.status?.head.branch ?? "HEAD")),
    add_submodule: idle(submodules.add),
    apply_patch: idle(() => applyPatch(ctx)),
    update_submodules: idle(submodules.updateAll),
  };
}

/** Git Flow from the palette and the menu bar. Finish takes the current branch when it is a feature, release or hotfix. */
function useFlowHandlers(repo: RepoValue): Handlers {
  const flow = useFlowCommands();
  const idle = (fn: () => unknown) => () => { if (!repo.busy && repo.data.status) void fn(); };
  const current = repo.data.status?.head.branch ?? "";
  const isFlowBranch = !!repo.data.flow && !!flowKindOf(repo.data.flow, current);
  return {
    flow_setup: idle(flow.setUp),
    flow_feature: idle(() => flow.start("feature")),
    flow_release: idle(() => flow.start("release")),
    flow_hotfix: idle(() => flow.start("hotfix")),
    flow_finish: idle(() => (isFlowBranch ? flow.finish(current) : repo.notifyError(`${current || "This"} isn't a feature, release or hotfix branch.`, "Can't finish"))),
  };
}

export function useRepoCommandHandlers(onClose: () => void, togglePalette: () => void) {
  const repo = useRepo();
  const { settings, saveSettings } = useSettings();
  const actions = useRepoActionHandlers(repo);
  const flow = useFlowHandlers(repo);
  useCommandHandlers({
    ...viewHandlers(repo),
    ...actions,
    ...flow,
    search: togglePalette,
    close_repo: onClose,
    toggle_tree: () => void saveSettings({ ...settings, treeView: !settings.treeView }),
  });
}
