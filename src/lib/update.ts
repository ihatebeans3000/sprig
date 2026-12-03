// Updates from the release page (src-tauri/src/update.rs). Only release builds look; the others say so.
import { invoke } from "@tauri-apps/api/core";
import { runSafely } from "@/lib/result";
import { confirmLeave } from "@/lib/unsavedGuard";

export interface AppVersion {
  version: string;
  /** Built by the release workflow (only those update themselves). */
  releaseBuild: boolean;
}

export interface ReadyUpdate {
  version: string;
  notes: string | null;
}

export type UpdateStatus =
  | { state: "localBuild" }
  | { state: "upToDate" }
  | ({ state: "ready" } & ReadyUpdate)
  | { state: "failed"; reason: string };

const call = <T>(cmd: string) => runSafely(() => invoke<T>(cmd));

export const updateApi = {
  appVersion: () => call<AppVersion>("app_version"),
  /** The update downloaded earlier, if any (doesn't go online). */
  ready: () => call<ReadyUpdate | null>("ready_update"),
  /** Looks for a newer release and downloads it. */
  check: () => call<UpdateStatus>("check_update"),
};

/** Installs the downloaded update and restarts, after unsaved edits are dealt with. null when it went ahead or was called off. */
export async function restartToUpdate(): Promise<string | null> {
  if (!(await confirmLeave())) return null;
  const res = await runSafely(() => invoke<void>("install_update"));
  return res.success ? null : res.error;
}
