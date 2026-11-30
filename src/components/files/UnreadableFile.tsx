// Files that can't be shown as text: binary, too large, not UTF-8, symbolic link, submodule, missing from the working tree. The reason and what you can do.
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { appApi } from "@/lib/apiApp";
import type { FileContent } from "@/lib/types";

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function reasonText(content: FileContent): string {
  switch (content.reason) {
    case "binary": return "This is a binary file, so there is no text to show.";
    case "too-large": return `This file is ${mb(content.size)}, too large to show here.`;
    case "not-utf8": return "This file isn't UTF-8 text, so it can't be shown or edited here.";
    case "link": return `This is a symbolic link to ${content.linkTarget ?? "another path"}.`;
    case "submodule": return "This is a submodule. Open it as its own repository to browse it.";
    case "missing": return "This file isn't in the working tree. It may have been deleted.";
    default: return "This file can't be shown here.";
  }
}

export function UnreadableFile({ path, content }: { path: string; content: FileContent }) {
  const { repo, openRepo, notifyError } = useRepo();
  const { settings } = useSettings();
  const openOutside = () => void appApi.openFile(repo.root, path, settings.editorCommand).then((r) => !r.success && notifyError(r.error));
  const canOpen = content.reason === "binary" || content.reason === "too-large" || content.reason === "not-utf8";
  return (
    <div className="filepane__unreadable">
      <p>{reasonText(content)}</p>
      {canOpen && <button className="btn btn--small" onClick={openOutside}>Open outside Sprig</button>}
      {content.reason === "submodule" && <button className="btn btn--small" onClick={() => openRepo(`${repo.root}/${path}`)}>Open submodule</button>}
    </div>
  );
}
