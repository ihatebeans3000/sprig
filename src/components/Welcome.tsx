// No repository open yet: recent repositories and open folder.
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { SprigMark } from "@/components/SprigMark";
import { useRunCommand } from "@/context/ShortcutContext";
import { api } from "@/lib/api";
import { splitPath } from "@/lib/format";
import { keyLabel } from "@/lib/shortcuts";

interface WelcomeProps {
  onOpen: (path: string) => void;
  onPick: () => void;
  onOpenSettings: () => void;
}

function useRecentRepos() {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    void api.fetchRecentRepos().then((res) => res.success && setRecent(res.data));
  }, []);
  const forget = async (path: string) => {
    const res = await api.forgetRepo(path);
    if (res.success) setRecent(res.data);
  };
  return { recent, forget };
}

export function Welcome({ onOpen, onPick, onOpenSettings }: WelcomeProps) {
  const { recent, forget } = useRecentRepos();
  const run = useRunCommand();
  return (
    <main className="welcome">
      <div className="titlebar-drag" data-tauri-drag-region />
      <div className="welcome__inner">
        <Wordmark onOpenSettings={onOpenSettings} />
        <div className="welcome__head">
          <span className="welcome__label">Recent repositories</span>
          <span className="welcome__actions">
            <button className="btn" onClick={() => run("clone_repo")}>Clone…</button>
            <button className="btn btn--primary" onClick={onPick}>Open repository… <kbd className="kbd kbd--on-primary">{keyLabel("open_repo")}</kbd></button>
          </span>
        </div>
        <RecentList paths={recent} onOpen={onOpen} onForget={forget} />
      </div>
    </main>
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
  onOpen: (path: string) => void;
  onForget: (path: string) => void;
}

function RecentList({ paths, onOpen, onForget }: RecentListProps) {
  if (paths.length === 0) {
    return <p className="welcome__empty">Open a folder that has a git repository to get started.</p>;
  }
  return (
    <ul className="recent">
      {paths.map((path) => <RecentItem key={path} path={path} onOpen={onOpen} onForget={onForget} />)}
    </ul>
  );
}

function RecentItem({ path, onOpen, onForget }: { path: string } & Omit<RecentListProps, "paths">) {
  const forgetOnly = (e: React.MouseEvent) => {
    e.stopPropagation();
    onForget(path);
  };
  return (
    <li className="recent__item" onClick={() => onOpen(path)} title={path}>
      <Icon name="folder" />
      <div className="recent__text">
        <div className="recent__name">{splitPath(path).name}</div>
        <div className="recent__path">{path}</div>
      </div>
      <button className="btn btn--ghost btn--small recent__forget" onClick={forgetOnly}>Remove</button>
    </li>
  );
}
