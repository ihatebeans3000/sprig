// Looks for a newer release a little after launch and then every few hours, while the setting is on. Once one is
// downloaded, a toast offers the restart and stays until pressed or closed (the offer comes back with the next look).
// Failures stay quiet here; Settings > General says why when asked.
import { useEffect } from "react";
import { useSettings } from "@/context/SettingsContext";
import type { ToastAction } from "@/hooks/useToast";
import { restartToUpdate, updateApi } from "@/lib/update";

const FIRST_LOOK_MS = 5_000;
const LOOK_EVERY_MS = 6 * 60 * 60 * 1000;

export function useUpdates(showDone: (text: string, action?: ToastAction) => void, showError: (text: string) => void) {
  const { settings } = useSettings();
  useEffect(() => {
    if (!settings.autoUpdate) return;
    const restart = () => void restartToUpdate().then((error) => error && showError(error));
    const look = () => void updateApi.check().then((res) => {
      if (res.success && res.data.state === "ready") showDone(`Sprig ${res.data.version} is ready.`, { label: "Restart to update", run: restart, stays: true });
    });
    const first = window.setTimeout(look, FIRST_LOOK_MS);
    const every = window.setInterval(look, LOOK_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [settings.autoUpdate, showDone, showError]);
}
