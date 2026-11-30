// Bar under the toolbar after a stash Pop stopped at conflicts (git keeps the stash then). It stays while conflicts
// remain; once they are resolved the app asks whether to drop the stash. "Keep the stash" stops tracking it.
import { useRepo } from "@/context/RepoContext";
import { awaitingDrop, useAwaitingDrop } from "@/hooks/stashFlows";

export function StashConflictBanner() {
  const { repo, data, view, setView } = useRepo();
  const entry = useAwaitingDrop(repo.root);
  const conflicts = data.status?.conflicted.length ?? 0;
  if (!entry || conflicts === 0 || data.status?.operation) return null;
  return (
    <div className="opbanner" role="status">
      <span className="opbanner__name">Stash conflicts</span>
      <span className="opbanner__hint">
        “{entry.message}” conflicts with your files in {conflicts} {conflicts === 1 ? "file" : "files"}. Resolve them; the stash is kept and you'll be asked whether to drop it.
      </span>
      {view !== "changes" && <button className="btn btn--small" onClick={() => setView("changes")}>Show conflicts</button>}
      <button className="btn btn--small" onClick={() => awaitingDrop.delete(repo.root)} title="Don't ask to drop this stash">Keep the stash</button>
    </div>
  );
}
