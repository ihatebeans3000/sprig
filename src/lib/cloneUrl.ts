// Clone URL helpers: guess the folder name, host, join paths.

/** https://github.com/owner/repo.git, git@github.com:owner/repo.git, ssh://…/repo → "repo". */
export function repoNameFromUrl(url: string): string {
  const path = url.trim().replace(/[/\\]+$/, "").replace(/\.git$/i, "");
  const last = path.split(/[/:\\]/).pop() ?? "";
  return last.replace(/[^\w.\-\uAC00-\uD7A3]/g, "-");
}

/** Host of a URL (for matching against accounts). "" if unknown. */
export function hostOfUrl(url: string): string {
  const u = url.trim();
  const scp = /^[\w.-]+@([^:/]+):/.exec(u);
  if (scp) return scp[1].toLowerCase();
  const full = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([^:/]+)/i.exec(u);
  return full ? full[1].toLowerCase() : "";
}

export function parentOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut > 0 ? path.slice(0, cut) : "";
}

export function joinPath(parent: string, name: string): string {
  const sep = parent.includes("\\") && !parent.includes("/") ? "\\" : "/";
  return parent ? `${parent.replace(/[/\\]+$/, "")}${sep}${name}` : name;
}
