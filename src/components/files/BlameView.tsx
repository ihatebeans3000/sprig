// Files view > blame: who and when per line group, beside the content (read-only). Clicking a group goes to that commit in history.
// Loads only when the tab opens, and drops results that arrive late after switching to another file.
import { useEffect, useMemo, useState } from "react";
import { blameGutter } from "@/components/files/blameGutter";
import { CodeEditor } from "@/components/files/CodeEditor";
import { useShowInHistory } from "@/components/sidebarMenus";
import { useRepo } from "@/context/RepoContext";
import type { ShownFile } from "@/hooks/useFileContent";
import { api } from "@/lib/api";
import { shortenOid } from "@/lib/format";
import type { BlameGroup } from "@/lib/types";

type BlameState = { key: string; groups: BlameGroup[] | null; error: string | null };

function useBlame(shown: ShownFile | null): BlameState | null {
  const { repo } = useRepo();
  const key = shown ? `${shown.key}\0${shown.generation}` : "";
  const [state, setState] = useState<BlameState | null>(null);
  useEffect(() => {
    if (!shown || shown.content.text === null) return;
    let isStale = false;
    void api.blameFile(repo.root, shown.path, shown.rev).then((res) => {
      if (!isStale) setState({ key, groups: res.success ? res.data : null, error: res.success ? null : res.error });
    });
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.root, key]);
  return state?.key === key ? state : null;
}

export function BlameView({ shown }: { shown: ShownFile | null }) {
  const blame = useBlame(shown);
  const show = useShowInHistory();
  const gutterExt = useMemo(() => (blame?.groups ? blameGutter(blame.groups, (g) => show(g.oid, shortenOid(g.oid))) : null), [blame, show]);
  if (!shown) return null;
  if (shown.content.text === null) return <p className="diff__notice">Blame needs a text file.</p>;
  if (!blame) return <p className="diff__notice">Reading blame…</p>;
  if (blame.error || !gutterExt) return <p className="diff__notice">{blame.error ?? "Couldn't read blame."}</p>;
  return <CodeEditor docKey={`blame\0${blame.key}`} path={shown.path} text={shown.content.text} isEditable={false} extensions={gutterExt} />;
}
