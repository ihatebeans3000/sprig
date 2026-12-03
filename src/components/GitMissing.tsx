// The start screen's question when this machine has no git: the one included with Sprig, Apple's tools, or a path.
import { useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { appApi } from "@/lib/apiApp";
import type { GitInfo } from "@/lib/gitInfo";

interface GitMissingProps {
  info: GitInfo;
  /** After a choice: look again. */
  onChanged: () => void;
  onOpenGitSettings: () => void;
}

const INSTALLER_OPEN = "Finish in Apple's installer window (it may be behind this one), then come back here.";

/** The two choices that act right away, and what to tell the user after one. */
function useGitChoices(onChanged: () => void) {
  const { settings, saveSettings } = useSettings();
  const [note, setNote] = useState<string | null>(null);
  const useIncluded = async () => {
    const error = await saveSettings({ ...settings, useBundledGit: true });
    if (error) setNote(error);
    onChanged();
  };
  const installTools = async () => {
    const res = await appApi.installCommandLineTools();
    setNote(res.success ? INSTALLER_OPEN : res.error);
  };
  return { note, useIncluded, installTools };
}

export function GitMissing({ info, onChanged, onOpenGitSettings }: GitMissingProps) {
  const { note, useIncluded, installTools } = useGitChoices(onChanged);
  return (
    <section className="gitmissing" role="alert" aria-label="Git isn't installed">
      <h2 className="gitmissing__title">Git isn't installed</h2>
      <p className="gitmissing__text">Sprig needs git to open and clone repositories.{info.bundledAvailable && info.canInstallTools && " Apple's tools are updated by macOS; the included git stays at the version this Sprig was built with."}</p>
      <div className="gitmissing__actions">
        {info.bundledAvailable && <button className="btn btn--primary" onClick={() => void useIncluded()}>Use the git included with Sprig</button>}
        {info.canInstallTools && <button className="btn" onClick={() => void installTools()}>Install Apple's Command Line Tools</button>}
        <button className="btn btn--ghost" onClick={onOpenGitSettings}>Set where git is…</button>
      </div>
      {note && <p className="gitmissing__note">{note}</p>}
    </section>
  );
}
