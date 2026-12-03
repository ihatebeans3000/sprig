// No repository open yet: recent repositories and open folder.
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { SprigMark } from "@/components/SprigMark";
import { useRunCommand } from "@/context/ShortcutContext";
import { useMissingRepos } from "@/hooks/useRepoList";
import { api } from "@/lib/api";
import { appApi } from "@/lib/apiApp";
import { splitPath } from "@/lib/format";
import { keyLabel } from "@/lib/shortcuts";

interface WelcomeProps {
  onOpen: (path: string) => void;
  onPick: () => void;
  onOpenSettings: () => void;
  /** Changes when a repository was removed or located elsewhere: the list reloads. */
  listVersion: number;
}

/** The recent list, which of them are gone, and removing one or every gone one. */
function useRecentRepos(listVersion: number) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    void api.fetchRecentRepos().then((res) => res.success && setRecent(res.data));
  }, [listVersion]);
  const { missing, recheck } = useMissingRepos(recent);
  const forget = async (paths: string[]) => {
    for (const path of paths) {
      const res = await api.forgetRepo(path);
      if (res.success) setRecent(res.data);
    }
    recheck();
  };
  return { recent, missing, forget };
}

/** Asks git for its version once. When git can't run, the start screen says so before the first clone or open. */
function useGitProblem(): string | null {
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void appApi.fetchGitVersion().then((res) => setProblem(res.success ? null : res.error));
  }, []);
  return problem;
}

export function Welcome({ onOpen, onPick, onOpenSettings, listVersion }: WelcomeProps) {
  const { recent, missing, forget } = useRecentRepos(listVersion);
  const gitProblem = useGitProblem();
  const run = useRunCommand();
  return (
    <main className="welcome">
      <div className="titlebar-drag" data-tauri-drag-region />
      <div className="welcome__inner">
        <Wordmark onOpenSettings={onOpenSettings} />
        {gitProblem && <p className="welcome__notice" role="alert">{gitProblem}</p>}
        <div className="welcome__head">
          <span className="welcome__label">Recent repositories</span>
          <WelcomeActions missing={missing.size} onRemoveMissing={() => void forget([...missing])} onClone={() => run("clone_repo")} onPick={onPick} />
        </div>
        <RecentList paths={recent} missing={missing} onOpen={onOpen} onForget={(p) => void forget([p])} />
      </div>
    </main>
  );
}

function WelcomeActions({ missing, onRemoveMissing, onClone, onPick }: { missing: number; onRemoveMissing: () => void; onClone: () => void; onPick: () => void }) {
  return (
    <span className="welcome__actions">
      {missing > 0 && <button className="btn btn--ghost" onClick={onRemoveMissing} title="Removes the repositories whose folder is gone from this list">Remove missing ({missing})</button>}
      <button className="btn" onClick={onClone}>Clone…</button>
      <button className="btn btn--primary" onClick={onPick}>Open repository… <kbd className="kbd kbd--on-primary">{keyLabel("open_repo")}</kbd></button>
    </span>
  );
}

function Wordmark({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <div className="wordmark">
      <SprigMark size={36} />
      <span className="wordmark__name">sprig</span>
      <button className="icon-btn wordmark__settings" onClick={onOpenSettings} title={`Settings (${keyLabel("settings")})`} aria-label="Settings">
        <Icon name="settings" />
      </button>
    </div>
  );
}

interface RecentListProps {
  paths: string[];
  missing: Set<string>;
  onOpen: (path: string) => void;
  onForget: (path: string) => void;
}

function RecentList({ paths, missing, onOpen, onForget }: RecentListProps) {
  if (paths.length === 0) {
    return <p className="welcome__empty">Open a folder that has a git repository to get started.</p>;
  }
  return (
    <ul className="recent">
      {paths.map((path) => <RecentItem key={path} path={path} isMissing={missing.has(path)} onOpen={onOpen} onForget={onForget} />)}
    </ul>
  );
}

function RecentItem({ path, isMissing, onOpen, onForget }: { path: string; isMissing: boolean } & Omit<RecentListProps, "paths" | "missing">) {
  const forgetOnly = (e: React.MouseEvent) => {
    e.stopPropagation();
    onForget(path);
  };
  return (
    <li className={isMissing ? "recent__item recent__item--missing" : "recent__item"} onClick={() => onOpen(path)}
      title={isMissing ? `${path}\nThe folder isn't there anymore. Click to remove it or locate it.` : path}>
      <Icon name={isMissing ? "alert" : "folder"} />
      <div className="recent__text">
        <div className="recent__name">{splitPath(path).name}{isMissing && <span className="recent__missing">missing</span>}</div>
        <div className="recent__path">{path}</div>
      </div>
      <button className="btn btn--ghost btn--small recent__forget" onClick={forgetOnly}>Remove</button>
    </li>
  );
}
