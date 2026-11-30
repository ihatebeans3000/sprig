// Ranges to highlight in find results. Mimics the backend git grep options (case, whole word, regex) with JS regexes.

export interface MatchOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Global (g) regex for the find options. null if empty or invalid. */
export function termRegExp(query: string, opts: MatchOptions = {}): RegExp | null {
  if (!query) return null;
  const body = opts.regex ? query : escapeRegex(query);
  try {
    return new RegExp(opts.wholeWord ? `\\b(?:${body})\\b` : body, opts.caseSensitive ? "g" : "gi");
  } catch {
    return null;
  }
}

/** List of [start, end) matches. Empty if the regex is invalid. */
export function matchRanges(text: string, query: string, opts: MatchOptions = {}): [number, number][] {
  const re = termRegExp(query, opts);
  if (!re) return [];
  const out: [number, number][] = [];
  for (let m = re.exec(text); m && out.length < 50; m = re.exec(text)) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}
