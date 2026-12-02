// What the confirm dialogs say before git actions that change the repository or talk to a server (fetch, pull, push,
// applying a stash, cherry-pick, prune). Each says what will happen in this repository's terms: which branch, how
// many commits, what happens on a conflict. Automatic fetch never asks.
import type { ConfirmRequest } from "@/context/DialogContext";
import type { HeadState, Remote } from "@/lib/types";

export const commits = (n: number) => `${n} ${n === 1 ? "commit" : "commits"}`;

export function fetchRequest(remotes: Remote[]): ConfirmRequest {
  const from = remotes.length === 1 ? remotes[0].name : `${remotes.length} remotes`;
  return { title: `Fetch from ${from}?`, message: "Downloads new commits and branches. Your branches and files don't change.", confirmLabel: "Fetch" };
}

export function pullRequest(head: HeadState | undefined, isRebase: boolean): ConfirmRequest {
  const branch = head?.branch ?? "this branch";
  const from = head?.upstream ?? "its remote branch";
  const incoming = head?.behind ? `Brings ${commits(head.behind)} from ${from} into ${branch}.` : `Brings new commits from ${from} into ${branch}.`;
  const mine = !head?.ahead ? "" : isRebase
    ? ` Your ${commits(head.ahead)} not yet pushed are replayed on top of them (rebase).`
    : ` You have ${commits(head.ahead)} not yet pushed; if ${from} has new commits too, the two are joined with a merge commit.`;
  return { title: `Pull into ${branch}?`, message: incoming + mine, confirmLabel: "Pull" };
}

export function pushRequest(head: HeadState | undefined, remotes: Remote[]): ConfirmRequest {
  const branch = head?.branch ?? "this branch";
  const remote = remotes.find((r) => r.name === "origin")?.name ?? remotes[0]?.name ?? "the remote";
  const sends = !head?.upstream ? `Publishes ${branch} to ${remote} and tracks it.`
    : head.ahead ? `Sends ${commits(head.ahead)} to ${head.upstream}.` : `${head.upstream} already has everything; nothing new is sent.`;
  const behind = head?.upstream && head.behind ? ` ${head.upstream} also has ${commits(head.behind)} you don't have, so the push will be rejected until you pull.` : "";
  return { title: `Push ${branch}?`, message: sends + behind, confirmLabel: "Push" };
}

export function stashRequest(entry: { message: string }, pop: boolean): ConfirmRequest {
  const message = pop
    ? "Puts these changes back into your files and removes the stash. If they conflict with your files, the stash is kept, so nothing is lost."
    : "Puts these changes back into your files. The stash stays in the list.";
  return { title: `${pop ? "Pop" : "Apply"} “${entry.message}”?`, message, confirmLabel: pop ? "Pop" : "Apply" };
}

export function cherryPickRequest(subjects: string[], branch: string | null | undefined): ConfirmRequest {
  const onto = branch ?? "the current commit";
  const what = subjects.length === 1 ? `“${subjects[0]}”` : `${commits(subjects.length)} (oldest first)`;
  const made = subjects.length === 1 ? "a new commit" : "new commits";
  return { title: `Cherry-pick onto ${onto}?`, message: `Makes ${made} on ${onto} with the changes of ${what}.`, confirmLabel: "Cherry-pick" };
}

export function pushTagRequest(name: string, remote: string): ConfirmRequest {
  return { title: `Push tag ${name} to ${remote}?`, message: `Everyone who fetches from ${remote} gets the tag.`, confirmLabel: "Push tag" };
}

export function pruneRequest(remote: string): ConfirmRequest {
  const message = `Removes the copies of branches that were deleted on ${remote}. Branches on the server and your own branches aren't touched.`;
  return { title: `Prune ${remote}?`, message, confirmLabel: "Prune" };
}
