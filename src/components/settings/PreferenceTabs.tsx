// General and Git tabs in settings.
import { NumberSetting, Row, Select, TextSetting, Toggle, useSettingPatch } from "@/components/settings/fields";
import { describeGit, useGitInfo } from "@/hooks/useGitInfo";

type Patch = ReturnType<typeof useSettingPatch>;

export function GeneralTab() {
  const pref = useSettingPatch();
  return (
    <section>
      <h2 className="settings__title">General</h2>
      <AppearanceRows {...pref} />
      <BehaviorRows {...pref} />
      {pref.error && <p className="pref__error">{pref.error}</p>}
    </section>
  );
}

function AppearanceRows({ settings, patch }: Patch) {
  return (
    <>
      <Row label="History opens with" help="Which commits the History view shows first.">
        <Select value={settings.historyScope} label="History opens with" onChange={(historyScope) => void patch({ historyScope })}
          options={[{ value: "all", label: "All branches" }, { value: "current", label: "Current branch" }]} />
      </Row>
      <Row label="Show changed files as a tree">
        <Toggle checked={settings.treeView} label="Show changed files as a tree" onChange={(treeView) => void patch({ treeView })} />
      </Row>
    </>
  );
}

function BehaviorRows({ settings, patch }: Patch) {
  return (
    <>
      <Row label="Ask before discarding changes">
        <Toggle checked={settings.confirmDiscard} label="Ask before discarding changes" onChange={(confirmDiscard) => void patch({ confirmDiscard })} />
      </Row>
      <Row label="Ask before fetch, pull and push" help="Also before applying or popping a stash, cherry-pick and prune. Automatic fetch never asks.">
        <Toggle checked={settings.confirmGitActions} label="Ask before fetch, pull and push" onChange={(confirmGitActions) => void patch({ confirmGitActions })} />
      </Row>
      <Row label="Issue links" help="Turns #123 in commit messages into links. Use {id} for the number, for example https://redmine.example.com/issues/{id}. Empty: GitHub remotes only.">
        <TextSetting value={settings.issueUrl} placeholder="https://tracker/issues/{id}" label="Issue link" onSave={(issueUrl) => void patch({ issueUrl })} />
      </Row>
      <Row label="Editor command" help="Used by Open in editor, for example code or idea. Leave empty to use the system default app.">
        <TextSetting value={settings.editorCommand} placeholder="code" label="Editor command" onSave={(editorCommand) => void patch({ editorCommand })} />
      </Row>
    </>
  );
}

export function GitTab() {
  const pref = useSettingPatch();
  return (
    <section>
      <h2 className="settings__title">Git</h2>
      <GitRows {...pref} />
      <DiffRows {...pref} />
      {pref.error && <p className="pref__error">{pref.error}</p>}
    </section>
  );
}

function GitRows({ settings, patch }: Patch) {
  const { info } = useGitInfo(`${settings.gitPath}\n${settings.useBundledGit}`);
  return (
    <>
      <Row label="Git executable" help={describeGit(info)}>
        <TextSetting value={settings.gitPath} placeholder="git (from PATH)" label="Git executable" onSave={(gitPath) => void patch({ gitPath })} />
      </Row>
      {info?.bundledAvailable && <IncludedGitRow settings={settings} patch={patch} />}
      <Row label="Pull with rebase" help="Replays your local commits on top of the remote instead of creating a merge commit.">
        <Toggle checked={settings.pullRebase} label="Pull with rebase" onChange={(pullRebase) => void patch({ pullRebase })} />
      </Row>
      <Row label="Fetch in the background" help="Minutes between automatic fetches. 0 turns it off.">
        <NumberSetting value={settings.autoFetchMinutes} min={0} max={120} label="Minutes between fetches" onSave={(autoFetchMinutes) => void patch({ autoFetchMinutes })} />
      </Row>
    </>
  );
}

/** Shown when this build carries a git of its own. */
function IncludedGitRow({ settings, patch }: Pick<Patch, "settings" | "patch">) {
  return (
    <Row label="Use the git included with Sprig" help="Only when this machine has no git of its own. Once it has one, Sprig uses that instead.">
      <Toggle checked={settings.useBundledGit} label="Use the git included with Sprig" onChange={(useBundledGit) => void patch({ useBundledGit })} />
    </Row>
  );
}

function DiffRows({ settings, patch }: Patch) {
  return (
    <>
      <Row label="Context lines in diffs">
        <NumberSetting value={settings.diffContext} min={0} max={20} label="Context lines" onSave={(diffContext) => void patch({ diffContext })} />
      </Row>
      <Row label="Ignore whitespace in diffs" help="Hunk staging is turned off while this is on.">
        <Toggle checked={settings.ignoreWhitespace} label="Ignore whitespace in diffs" onChange={(ignoreWhitespace) => void patch({ ignoreWhitespace })} />
      </Row>
    </>
  );
}
