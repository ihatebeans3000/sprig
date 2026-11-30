// Bar on top while a merge, rebase, cherry-pick or revert is paused. Continue or abort.
import { useRepo } from "@/context/RepoContext";
import { useOperationCommands } from "@/hooks/useOperationCommands";
import type { Operation } from "@/lib/types";

const NAMES: Record<Operation, string> = {
  merge: "Merge",
  rebase: "Rebase",
  "cherry-pick": "Cherry-pick",
  revert: "Revert",
};

export function OperationBanner() {
  const { data, busy } = useRepo();
  const ops = useOperationCommands();
  const st = data.status;
  if (!st?.operation) return null;
  const conflicts = st.conflicted.length;
  const hint = conflicts > 0
    ? `${conflicts} conflicted ${conflicts === 1 ? "file" : "files"}. Resolve and stage them, then continue.`
    : "All conflicts are resolved. Continue to finish.";
  return (
    <div className="opbanner" role="status">
      <span className="opbanner__name">{NAMES[st.operation]} in progress</span>
      <span className="opbanner__hint">{hint}</span>
      <button className="btn btn--small" disabled={!!busy} onClick={() => void ops.abort()}>Abort</button>
      <button className="btn btn--small btn--primary" disabled={!!busy || conflicts > 0} onClick={() => void ops.continueOp()}>Continue</button>
    </div>
  );
}
