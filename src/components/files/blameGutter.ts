// Blame gutter beside the lines (CodeMirror gutter). Writes author and date on the first line of each run of lines from the same commit,
// and shows age by the intensity of the left bar color (stronger when more recent). Uncommitted lines read "Not committed".
import type { Extension } from "@codemirror/state";
import { gutter, GutterMarker } from "@codemirror/view";
import { formatRelativeTime, shortenOid } from "@/lib/format";
import type { BlameGroup } from "@/lib/types";

class BlameMarker extends GutterMarker {
  constructor(readonly group: BlameGroup, readonly isStart: boolean, readonly heat: number) {
    super();
  }

  eq(other: BlameMarker): boolean {
    return other.group === this.group && other.isStart === this.isStart;
  }

  toDOM(): Node {
    const el = document.createElement("div");
    el.className = this.isStart ? "cm-blame cm-blame--start" : "cm-blame";
    el.style.borderLeftColor = this.group.isUncommitted ? "var(--st-modified)" : `color-mix(in srgb, var(--accent) ${Math.round(15 + this.heat * 75)}%, transparent)`;
    if (!this.isStart) return el;
    const g = this.group;
    el.title = g.isUncommitted ? "Not committed yet" : `${g.summary}\n${g.author} · ${shortenOid(g.oid)}`;
    const who = document.createElement("span");
    who.className = "cm-blame__who";
    who.textContent = g.isUncommitted ? "Not committed" : g.author;
    const when = document.createElement("span");
    when.className = "cm-blame__when";
    when.textContent = g.isUncommitted ? "" : formatRelativeTime(g.authorTime);
    el.append(who, when);
    return el;
  }
}

/** Line number → marker. heat runs from 0 for the oldest to 1 for the newest. */
function markersByLine(groups: BlameGroup[]): Map<number, BlameMarker> {
  const times = groups.filter((g) => !g.isUncommitted).map((g) => g.authorTime);
  const [oldest, newest] = [Math.min(...times), Math.max(...times)];
  const heatOf = (g: BlameGroup) => (newest > oldest ? (g.authorTime - oldest) / (newest - oldest) : 1);
  const byLine = new Map<number, BlameMarker>();
  for (const g of groups) {
    for (let i = 0; i < g.count; i++) byLine.set(g.start + i, new BlameMarker(g, i === 0, heatOf(g)));
  }
  return byLine;
}

/** onPick: clicking a group goes to that commit (not called for uncommitted lines). */
export function blameGutter(groups: BlameGroup[], onPick: (group: BlameGroup) => void): Extension {
  const byLine = markersByLine(groups);
  const sample = new BlameMarker({ oid: "", author: "Someone Long Name", authorEmail: "", authorTime: 0, summary: "", start: 1, count: 1, isUncommitted: false }, true, 1);
  return gutter({
    class: "cm-blame-gutter",
    lineMarker: (view, line) => byLine.get(view.state.doc.lineAt(line.from).number) ?? null,
    initialSpacer: () => sample,
    domEventHandlers: {
      click: (view, line) => {
        const marker = byLine.get(view.state.doc.lineAt(line.from).number);
        if (marker && !marker.group.isUncommitted) onPick(marker.group);
        return true;
      },
    },
  });
}
