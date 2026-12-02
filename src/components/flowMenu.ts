// Git Flow's menu (the toolbar's Git Flow button, the Branches section): start a feature, release or hotfix, finish one
// of the flow branches here (the current one first), the branch rules. Before it is set up: just "Set up Git Flow…".
import type { MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useFlowCommands } from "@/hooks/flowFlows";
import { flowKindOf } from "@/lib/flowTypes";

const MAX_FINISH = 8;

export function useFlowMenuItems(): MenuEntry[] {
  const { data, busy } = useRepo();
  const flow = useFlowCommands();
  const c = data.flow;
  if (!c) return [{ label: "Set up Git Flow…", run: () => void flow.setUp(), disabled: !!busy }];
  const current = data.status?.head.branch ?? null;
  const flowBranches = data.branches.filter((b) => !b.remote && flowKindOf(c, b.name)).map((b) => b.name)
    .sort((a, b) => (a === current ? -1 : b === current ? 1 : a.localeCompare(b))).slice(0, MAX_FINISH);
  return [
    { label: "Start feature…", run: () => void flow.start("feature"), disabled: !!busy },
    { label: "Start release…", run: () => void flow.start("release"), disabled: !!busy },
    { label: "Start hotfix…", run: () => void flow.start("hotfix"), disabled: !!busy },
    ...(flowBranches.length ? ["separator" as const] : []),
    ...flowBranches.map((name) => ({ label: `Finish ${name}…`, run: () => void flow.finish(name), disabled: !!busy })),
    "separator",
    { label: "Git Flow settings…", run: () => void flow.setUp(), disabled: !!busy },
  ];
}
