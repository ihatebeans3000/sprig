// Matching for the palette. A substring match scores highest; otherwise each character must come right after the previous one
// or at a word start (after / - _ . or a space, a camelCase capital) to count as a match (IntelliJ style).
// e.g. "qsd" → queue_store.dart, "offsync" → feature/offline-sync. "retry" doesn't match "close repository".

const SEPARATORS = new Set(["/", "-", "_", ".", " ", "(", ")", "[", "]", "#", ":", "@"]);

function isBoundary(text: string, i: number): boolean {
  if (i === 0 || SEPARATORS.has(text[i - 1])) return true;
  const ch = text[i];
  const prev = text[i - 1];
  return ch !== ch.toLowerCase() && prev === prev.toLowerCase() && prev !== prev.toUpperCase();
}

/** Matches characters in order using the word-start/consecutive rule. null on failure. */
function matchWords(q: string, text: string, lower: string): number | null {
  let score = 0;
  let prev = -1;
  for (const ch of q) {
    let i = prev + 1;
    if (lower[i] !== ch) {
      i = lower.indexOf(ch, prev + 1);
      while (i >= 0 && !isBoundary(text, i)) i = lower.indexOf(ch, i + 1);
      if (i < 0) return null;
      score += 6;
    } else score += prev >= 0 && i === prev + 1 ? 4 : isBoundary(text, i) ? 6 : 1;
    prev = i;
  }
  return score;
}

/** null if no match. Higher scores sort first. Shorter text scores slightly higher. */
export function scoreMatch(query: string, text: string): number | null {
  const q = query.toLowerCase().replace(/\s+/g, "");
  if (!q) return 0;
  const lower = text.toLowerCase();
  const at = lower.indexOf(q);
  if (at >= 0) return 100 + (isBoundary(text, at) ? 20 : 0) + (at === 0 ? 10 : 0) - text.length * 0.01;
  const words = matchWords(q, text, lower);
  return words === null ? null : words - text.length * 0.01;
}

export function rankItems<T>(query: string, items: T[], textOf: (item: T) => string, limit: number): T[] {
  return items
    .map((item) => ({ item, score: scoreMatch(query, textOf(item)) }))
    .filter((x): x is { item: T; score: number } => x.score !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}
