// Word-level emphasis for changed lines. A run of deleted lines followed straight away by added lines is paired
// line by line; within each pair, the words that differ are marked so a one-word edit doesn't read as a whole new line.
// Drawing only: diff lines and their text are never changed (line picking sends that text to the backend).

/** [start, end) character offsets within a line's text. */
export type Range = [number, number];

interface Token {
  text: string;
  start: number;
}

const TOKEN = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu;
/** Longer lines or token lists are left plain (cost grows with the product of the two lengths). */
const MAX_CHARS = 1000;
const MAX_TOKENS = 400;
/** Below this share of unchanged characters the lines are different statements; marking words would be noise. */
const MIN_SAME = 0.4;

function tokenize(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((m) => ({ text: m[0], start: m.index ?? 0 }));
}

/** For each token, whether it is part of the longest common subsequence of the two token lists. */
function commonTokens(a: Token[], b: Token[]): [boolean[], boolean[]] {
  const w = b.length + 1;
  const len = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      len[i * w + j] = a[i].text === b[j].text ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    }
  }
  const [keepA, keepB] = [a.map(() => false), b.map(() => false)];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i].text === b[j].text) { keepA[i++] = true; keepB[j++] = true; }
    else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++;
    else j++;
  }
  return [keepA, keepB];
}

/** Changed tokens as merged ranges. A whitespace-only gap between two changes is swallowed so the mark reads as one. */
function changedRanges(tokens: Token[], keep: boolean[]): Range[] {
  const out: Range[] = [];
  tokens.forEach((t, i) => {
    if (keep[i]) return;
    const end = t.start + t.text.length;
    const last = out[out.length - 1];
    const gap = last ? tokens.filter((x) => x.start >= last[1] && x.start < t.start) : [];
    if (last && gap.every((x) => /^\s+$/.test(x.text))) last[1] = end;
    else out.push([t.start, end]);
  });
  return out;
}

const sameChars = (tokens: Token[], keep: boolean[]) => tokens.reduce((n, t, i) => n + (keep[i] ? t.text.length : 0), 0);

/** Ranges to mark in an old/new line pair, or null when the lines are too long, too different or identical. */
export function emphasisFor(oldText: string, newText: string): { old: Range[]; new: Range[] } | null {
  if (oldText.length > MAX_CHARS || newText.length > MAX_CHARS) return null;
  const [a, b] = [tokenize(oldText), tokenize(newText)];
  if (a.length > MAX_TOKENS || b.length > MAX_TOKENS) return null;
  const [keepA, keepB] = commonTokens(a, b);
  const total = oldText.length + newText.length;
  if (total === 0 || (2 * sameChars(a, keepA)) / total < MIN_SAME) return null;
  const ranges = { old: changedRanges(a, keepA), new: changedRanges(b, keepB) };
  return ranges.old.length + ranges.new.length > 0 ? ranges : null;
}

/** Marks for one hunk, by line index: each run of deletions is paired with the additions right after it. */
export function hunkEmphasis(lines: { kind: string; text: string }[]): (Range[] | undefined)[] {
  const out: (Range[] | undefined)[] = lines.map(() => undefined);
  for (let i = 0; i < lines.length;) {
    if (lines[i].kind !== "del") { i++; continue; }
    const dels: number[] = [];
    while (i < lines.length && lines[i].kind === "del") dels.push(i++);
    const adds: number[] = [];
    while (i < lines.length && lines[i].kind === "add") adds.push(i++);
    for (let k = 0; k < Math.min(dels.length, adds.length); k++) {
      const marks = emphasisFor(lines[dels[k]].text, lines[adds[k]].text);
      if (marks) { out[dels[k]] = marks.old; out[adds[k]] = marks.new; }
    }
  }
  return out;
}
