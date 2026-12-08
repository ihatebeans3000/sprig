// Line icon set (24 grid, 1.6 stroke). Color follows the text color.
export type IconName =
  | "chevron" | "folder" | "branch" | "tag" | "stash" | "fetch" | "pull" | "push" | "plus"
  | "search" | "settings" | "close" | "list" | "tree" | "open" | "check" | "changes" | "history"
  | "command" | "file" | "commit" | "user" | "key" | "theme" | "worktree" | "copy" | "eye" | "eyeOff" | "top" | "sidebar" | "alert" | "repo" | "flow" | "more"
  | "arrowUp" | "arrowDown" | "undo";

const PATHS: Record<IconName, string> = {
  chevron: "M9 6l6 6-6 6",
  folder: "M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h9A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z",
  branch: "M6 3v12M18 9a9 9 0 0 1-9 9",
  tag: "M3 4.5A1.5 1.5 0 0 1 4.5 3h6.4a1.5 1.5 0 0 1 1 .4l8.7 8.7a1.5 1.5 0 0 1 0 2.1l-6.4 6.4a1.5 1.5 0 0 1-2.1 0L3.4 11.9a1.5 1.5 0 0 1-.4-1z",
  stash: "M3 4h18v4H3zM5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4",
  fetch: "M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5",
  pull: "M12 4v14M6 12l6 6 6-6",
  push: "M12 20V6M6 12l6-6 6 6",
  plus: "M12 5v14M5 12h14",
  search: "M20 20l-4.2-4.2",
  settings: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1",
  close: "M6 6l12 12M18 6L6 18",
  list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  tree: "M21 6H9M21 12h-8M21 18h-8M4 4v4a2 2 0 0 0 2 2h3M4 8v8a2 2 0 0 0 2 2h3",
  open: "M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  check: "M5 12.5l4.5 4.5L19 7",
  changes: "M12 3v6M9 6h6M9 15h6M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
  history: "M12 7v5l3 2M3.5 9A9 9 0 1 1 3 12M3 4v5h5",
  command: "M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3",
  file: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6",
  commit: "M3 12h6M15 12h6",
  user: "M5 20a7 7 0 0 1 14 0",
  key: "M10.6 13.4L20 4M17 7l3 3M14.5 9.5l2.5 2.5",
  worktree: "M9 9h11v11H9zM5 15H4V4h11v1",
  repo: "M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6",
  flow: "M6 3v18M6 8c0 4 12 2 12 7v6M6 15c0-3 6-3 6-6V3",
  more: "",
  copy: "M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1zM5 15V5a1 1 0 0 1 1-1h10",
  alert: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7.5v6M12 16.5v.5",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z",
  top: "M6 4h12M12 20V9M7 13l5-5 5 5",
  sidebar: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16",
  eyeOff: "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  arrowDown: "M12 5v14M6 13l6 6 6-6",
  undo: "M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  theme: "M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.4-4-7.8-9-7.8z",
};

const CIRCLES: Partial<Record<IconName, [number, number, number][]>> = {
  more: [[5.5, 12, 0.9], [12, 12, 0.9], [18.5, 12, 0.9]],
  branch: [[18, 6, 3], [6, 18, 3]],
  tag: [[8, 8, 1.2]],
  search: [[11, 11, 7]],
  settings: [[15, 6, 2], [9, 12, 2], [17, 18, 2]],
  commit: [[12, 12, 3]],
  user: [[12, 8, 4]],
  key: [[7.5, 16.5, 3.5]],
  eye: [[12, 12, 3]],
  theme: [[7.5, 11, 1], [10.5, 7, 1], [15, 7.5, 1]],
};

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className={`icon icon--${name}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
      {CIRCLES[name]?.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}
    </svg>
  );
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** The same icon as a DOM element, for editor widgets drawn outside React. */
export function iconElement(name: IconName, size = 16): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  const attrs = { class: `icon icon--${name}`, width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  Object.entries(attrs).forEach(([k, v]) => svg.setAttribute(k, String(v)));
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}
