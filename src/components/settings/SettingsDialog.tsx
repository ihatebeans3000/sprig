// Settings dialog (⌘,). Saves on every change.
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { AccountsTab } from "@/components/settings/AccountsTab";
import { GeneralTab, GitTab } from "@/components/settings/PreferenceTabs";
import { ShortcutsTab } from "@/components/settings/ShortcutsTab";
import { ThemeTab } from "@/components/settings/ThemeTab";

export type TabId = "general" | "theme" | "git" | "accounts" | "shortcuts";

const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: "general", label: "General", icon: "settings" },
  { id: "theme", label: "Theme", icon: "theme" },
  { id: "git", label: "Git", icon: "branch" },
  { id: "accounts", label: "Accounts", icon: "user" },
  { id: "shortcuts", label: "Shortcuts", icon: "command" },
];

interface SettingsDialogProps {
  /** With a repository open, its repository-only name and email can be edited too. */
  repoRoot: string | null;
  /** The tab shown first (the start screen opens Git when there's no git). */
  initialTab?: TabId;
  onClose: () => void;
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

function SettingsNav({ tab, onTab }: { tab: TabId; onTab: (tab: TabId) => void }) {
  return (
    <nav className="settings__nav">
      <div className="settings__heading">Settings</div>
      {TABS.map((t) => (
        <button key={t.id} className={tab === t.id ? "settings__tab settings__tab--active" : "settings__tab"} onClick={() => onTab(t.id)}>
          <Icon name={t.icon} size={15} />{t.label}
        </button>
      ))}
    </nav>
  );
}

export function SettingsDialog({ repoRoot, initialTab = "general", onClose }: SettingsDialogProps) {
  const [tab, setTab] = useState<TabId>(initialTab);
  useEscape(onClose);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="settings" role="dialog" aria-modal="true" aria-label="Settings" onMouseDown={(e) => e.stopPropagation()}>
        <SettingsNav tab={tab} onTab={setTab} />
        <div className="settings__body">
          <button className="icon-btn settings__close" onClick={onClose} aria-label="Close settings"><Icon name="close" size={14} /></button>
          {tab === "general" && <GeneralTab />}
          {tab === "theme" && <ThemeTab />}
          {tab === "git" && <GitTab />}
          {tab === "accounts" && <AccountsTab repoRoot={repoRoot} />}
          {tab === "shortcuts" && <ShortcutsTab />}
        </div>
      </div>
    </div>
  );
}
