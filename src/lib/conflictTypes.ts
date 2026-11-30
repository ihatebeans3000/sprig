// Values for the conflict screen: the conflicted file as plain parts and conflicts, and a resolution per conflict.

export type ConflictPart =
  | { kind: "text"; text: string }
  | { kind: "conflict"; ours: string; base: string | null; theirs: string; oursLabel: string; theirsLabel: string };

export type Resolution =
  | { use: "ours" } | { use: "theirs" } | { use: "oursThenTheirs" } | { use: "theirsThenOurs" }
  | { use: "custom"; text: string };
