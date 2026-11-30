import { useCommandContext, type CommandContext } from "@/hooks/commandContext";
import { write } from "@/lib/apiWrite";

const ABORT_MESSAGE = "The repository returns to where it was before this operation started.";

async function abort(ctx: CommandContext) {
  const ok = await ctx.confirm({ title: "Abort and go back?", message: ABORT_MESSAGE, confirmLabel: "Abort", danger: true });
  return ok && ctx.runTask("Aborting", () => write.abortOperation(ctx.root), () => "Aborted.");
}

function continueOp(ctx: CommandContext) {
  return ctx.runTask("Continuing", () => write.continueOperation(ctx.root), () => "Done.");
}

function resolve(ctx: CommandContext, path: string, side: "ours" | "theirs") {
  const label = side === "ours" ? "our" : "their";
  return ctx.runTask("Resolving", () => write.resolveConflict(ctx.root, path, side), () => `Used ${label} version of ${path}.`);
}

/** Continue/abort an in-progress merge, rebase or cherry-pick, and handle conflicted files. */
export function useOperationCommands() {
  const ctx = useCommandContext();
  return {
    abort: () => abort(ctx),
    continueOp: () => continueOp(ctx),
    resolve: (path: string, side: "ours" | "theirs") => resolve(ctx, path, side),
  };
}
