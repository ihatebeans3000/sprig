// Switch and stash results for the dev server. In the console: window.__mockBlocked = true makes checkouts refused
// (uncommitted changes in the way) until "Stash and switch"; window.__mockStashConflict = true makes applying a stash
// conflict (pair it with window.__mockConflict = true so the file shows under Conflicts).
type Args = Record<string, unknown>;
type Flags = { __mockBlocked?: boolean; __mockStashConflict?: boolean };

const flags = () => window as unknown as Flags;
const blocked = () => (flags().__mockBlocked ? { files: ["lib/sync/sync_service.dart", "lib/main.dart"], untracked: false } : null);

export const switchHandlers: Record<string, (args: Args) => unknown> = {
  checkout_branch: () => ({ blocked: blocked() }),
  checkout_commit: () => ({ blocked: blocked() }),
  stash_and_switch: () => {
    flags().__mockBlocked = false;
    return "5".repeat(40);
  },
  discard_and_switch: () => {
    flags().__mockBlocked = false;
    return { id: "1", time: 0, reason: "Before switching", files: [] };
  },
  stash_apply: () => ({ conflicts: flags().__mockStashConflict ? ["lib/sync/sync_service.dart"] : [] }),
};
