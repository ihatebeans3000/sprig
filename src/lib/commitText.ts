// Commit message prettifying: rejoins lines hard-wrapped at 72 chars into paragraphs (list and code lines kept), links issue numbers and URLs.
import { detectProvider, hostUrlOf, parseRemoteUrl } from "@/lib/provider";
import type { Account, Remote } from "@/lib/types";

export type Block = { kind: "para" | "list" | "pre"; lines: string[] };
export type Token = { text: string; href?: string };

const LIST_ITEM = /^\s*([-*•]|\d+[.)])\s+/;

/** Lists: a line without a bullet joins the previous item. */
function mergeListLines(lines: string[]): string[] {
  const items: string[] = [];
  for (const line of lines) {
    if (LIST_ITEM.test(line) || items.length === 0) items.push(line.trim());
    else items[items.length - 1] += ` ${line.trim()}`;
  }
  return items;
}

export function reflow(body: string): Block[] {
  const paragraphs = body.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => p.replace(/^\n+|\n+$/g, "")).filter((p) => p.trim());
  return paragraphs.map((p): Block => {
    const lines = p.split("\n");
    if (lines.every((l) => /^( {4}|\t)/.test(l))) return { kind: "pre", lines };
    if (lines.some((l) => LIST_ITEM.test(l))) return { kind: "list", lines: mergeListLines(lines) };
    return { kind: "para", lines: [lines.map((l) => l.trim()).join(" ")] };
  });
}

export type IssueLinker = (id: string, sign: "#" | "!") => string | null;

/** #123 uses the URL template from settings (else the GitHub remote's issues), !123 the GitLab remote's merge request. */
export function makeIssueLinker(template: string, remotes: Remote[], accounts: Account[]): IssueLinker {
  const remote = remotes.find((r) => r.name === "origin") ?? remotes[0];
  const parsed = remote ? parseRemoteUrl(hostUrlOf(remote)) : null;
  const provider = remote ? detectProvider(hostUrlOf(remote), accounts) : "git";
  const project = parsed?.path.replace(/\.git$/, "").replace(/\/$/, "");
  return (id, sign) => {
    if (sign === "#" && template.includes("{id}")) return template.replaceAll("{id}", id);
    if (!parsed || !project) return null;
    if (provider === "github" && sign === "#") return `https://${parsed.host}/${project}/issues/${id}`;
    if (provider === "gitlab" && sign === "!") return `https://${parsed.host}/${project}/-/merge_requests/${id}`;
    return null;
  };
}

const LINKS = /(https?:\/\/[^\s<>()"']*[^\s<>().,;:!?"'\]])|([#!])(\d{1,9})(?![\w-])/g;

/** Splits text into link and non-link pieces. Numbers attached to a word, like "abc#12" or "&#12;", aren't links. */
export function linkify(text: string, linker: IssueLinker): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(LINKS)) {
    const at = m.index ?? 0;
    const before = at > 0 ? text[at - 1] : "";
    const href = m[1] ? m[1] : /[\w&]/.test(before) ? null : linker(m[3], m[2] as "#" | "!");
    if (!href) continue;
    if (at > last) tokens.push({ text: text.slice(last, at) });
    tokens.push({ text: m[0], href });
    last = at + m[0].length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last) });
  return tokens;
}
