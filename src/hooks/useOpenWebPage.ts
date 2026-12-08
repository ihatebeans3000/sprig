// Opens a web page in the browser; a failure shows in the error bar.
import { openUrl } from "@tauri-apps/plugin-opener";
import { useRepo } from "@/context/RepoContext";

export function useOpenWebPage() {
  const { notifyError } = useRepo();
  return (url: string) => void openUrl(url).catch((e: unknown) => notifyError(String(e)));
}
