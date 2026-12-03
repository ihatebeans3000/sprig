// Settings > General: which version this is, and updates from the release page.
import { useEffect, useState } from "react";
import { Row, Toggle, type useSettingPatch } from "@/components/settings/fields";
import { restartToUpdate, updateApi, type AppVersion, type UpdateStatus } from "@/lib/update";

type Patch = ReturnType<typeof useSettingPatch>;
type Shown = UpdateStatus | { state: "idle" } | { state: "checking" };

function describe(app: AppVersion | null, shown: Shown): string {
  const name = app ? `Sprig ${app.version}` : "Sprig";
  if (app && !app.releaseBuild) return `${name}, built on this computer. Only builds from the release page update themselves.`;
  switch (shown.state) {
    case "checking": return `${name}. Checking for updates…`;
    case "upToDate": return `${name} is up to date.`;
    case "ready": return `Sprig ${shown.version} is downloaded. It installs when Sprig restarts.`;
    case "failed": return `${name}. Couldn't check for updates: ${shown.reason}`;
    default: return name;
  }
}

/** The version, the update downloaded in the background if any, and a check on request. */
function useUpdateState() {
  const [app, setApp] = useState<AppVersion | null>(null);
  const [shown, setShown] = useState<Shown>({ state: "idle" });
  useEffect(() => {
    void updateApi.appVersion().then((res) => res.success && setApp(res.data));
    void updateApi.ready().then((res) => res.success && res.data && setShown({ state: "ready", ...res.data }));
  }, []);
  const checkNow = () => {
    setShown({ state: "checking" });
    void updateApi.check().then((res) => setShown(res.success ? res.data : { state: "failed", reason: res.error }));
  };
  const restart = () => void restartToUpdate().then((error) => error && setShown({ state: "failed", reason: error }));
  return { app, shown, checkNow, restart };
}

export function UpdateRows({ settings, patch }: Patch) {
  const { app, shown, checkNow, restart } = useUpdateState();
  const isRelease = app?.releaseBuild === true;
  return (
    <>
      <Row label="Updates" help={describe(app, shown)}>
        {shown.state === "ready" ? <button className="btn btn--primary" onClick={restart}>Restart to update</button>
          : isRelease && <button className="btn" disabled={shown.state === "checking"} onClick={checkNow}>Check now</button>}
      </Row>
      {isRelease && <Row label="Check for updates automatically" help="A little after launch, then every 6 hours. Updates install only when you restart.">
        <Toggle checked={settings.autoUpdate} label="Check for updates automatically" onChange={(autoUpdate) => void patch({ autoUpdate })} />
      </Row>}
    </>
  );
}
