// Diff syntax highlighting (Shiki, JS regex engine — no WASM). Language grammars load on first use.
// Each hunk's old side (context + deletions) and new side (context + additions) is highlighted as one block each, so multi-line comments and strings come out right.
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import type { ThemeKind } from "@/lib/themePresets";
import type { FileDiff } from "@/lib/types";

export interface Token {
  content: string;
  color?: string;
  fontStyle?: number;
}
export type LineTokens = Token[];

type Loader = () => Promise<unknown>;
const LANGS: Record<string, Loader> = {
  dart: () => import("shiki/langs/dart.mjs"), typescript: () => import("shiki/langs/typescript.mjs"), tsx: () => import("shiki/langs/tsx.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"), jsx: () => import("shiki/langs/jsx.mjs"), json: () => import("shiki/langs/json.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"), markdown: () => import("shiki/langs/markdown.mjs"), rust: () => import("shiki/langs/rust.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"), swift: () => import("shiki/langs/swift.mjs"), java: () => import("shiki/langs/java.mjs"),
  python: () => import("shiki/langs/python.mjs"), go: () => import("shiki/langs/go.mjs"), ruby: () => import("shiki/langs/ruby.mjs"),
  shellscript: () => import("shiki/langs/shellscript.mjs"), css: () => import("shiki/langs/css.mjs"), scss: () => import("shiki/langs/scss.mjs"),
  html: () => import("shiki/langs/html.mjs"), vue: () => import("shiki/langs/vue.mjs"), xml: () => import("shiki/langs/xml.mjs"),
  groovy: () => import("shiki/langs/groovy.mjs"), c: () => import("shiki/langs/c.mjs"), cpp: () => import("shiki/langs/cpp.mjs"),
  "objective-c": () => import("shiki/langs/objective-c.mjs"), csharp: () => import("shiki/langs/csharp.mjs"), sql: () => import("shiki/langs/sql.mjs"),
  toml: () => import("shiki/langs/toml.mjs"), ini: () => import("shiki/langs/ini.mjs"), php: () => import("shiki/langs/php.mjs"),
  lua: () => import("shiki/langs/lua.mjs"), docker: () => import("shiki/langs/docker.mjs"), make: () => import("shiki/langs/make.mjs"),
  cmake: () => import("shiki/langs/cmake.mjs"), proto: () => import("shiki/langs/proto.mjs"),
};

const BY_EXT: Record<string, string> = {
  dart: "dart", ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx", js: "javascript", mjs: "javascript", cjs: "javascript",
  jsx: "jsx", json: "json", arb: "json", yaml: "yaml", yml: "yaml", md: "markdown", rs: "rust", kt: "kotlin", kts: "kotlin", swift: "swift",
  java: "java", py: "python", go: "go", rb: "ruby", sh: "shellscript", bash: "shellscript", zsh: "shellscript", css: "css", scss: "scss",
  html: "html", htm: "html", vue: "vue", xml: "xml", plist: "xml", xib: "xml", storyboard: "xml", gradle: "groovy", c: "c", h: "c",
  cc: "cpp", cpp: "cpp", hpp: "cpp", m: "objective-c", cs: "csharp", sql: "sql", toml: "toml", ini: "ini", properties: "ini",
  php: "php", lua: "lua", proto: "proto", cmake: "cmake",
};
const BY_NAME: Record<string, string> = { Dockerfile: "docker", Makefile: "make", "CMakeLists.txt": "cmake", Podfile: "ruby", Gemfile: "ruby", Fastfile: "ruby" };

/** Larger than this isn't highlighted (to avoid holding the main thread long). */
const MAX_LINES = 4000;
const MAX_LINE_LENGTH = 1000;

export function langOf(path: string): string | null {
  const name = path.split("/").pop() ?? path;
  return BY_NAME[name] ?? BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

let core: Promise<HighlighterCore> | null = null;
const ready = new Map<string, Promise<boolean>>();

function highlighter(): Promise<HighlighterCore> {
  core ??= createHighlighterCore({
    themes: [import("shiki/themes/night-owl.mjs"), import("shiki/themes/github-light.mjs")],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  return core;
}

function ensureLang(h: HighlighterCore, lang: string): Promise<boolean> {
  const cached = ready.get(lang);
  if (cached) return cached;
  const loader = LANGS[lang];
  const pending = loader ? h.loadLanguage(loader() as never).then(() => true, () => false) : Promise.resolve(false);
  ready.set(lang, pending);
  return pending;
}

function tokenize(h: HighlighterCore, lines: string[], lang: string, kind: ThemeKind): LineTokens[] {
  if (lines.length === 0) return [];
  const theme = kind === "light" ? "github-light" : "night-owl";
  return h.codeToTokensBase(lines.join("\n"), { lang, theme }).map((line) => line.map((t) => ({ content: t.content, color: t.color, fontStyle: t.fontStyle })));
}

const painted = new WeakMap<FileDiff, Map<ThemeKind, Promise<LineTokens[][] | null>>>();

/** Tokens per hunk and line. null for unknown languages or oversized diffs (drawn as plain text). Each diff is highlighted once. */
export function highlightDiff(diff: FileDiff, kind: ThemeKind): Promise<LineTokens[][] | null> {
  const byKind = painted.get(diff) ?? new Map<ThemeKind, Promise<LineTokens[][] | null>>();
  painted.set(diff, byKind);
  const pending = byKind.get(kind) ?? paintDiff(diff, kind);
  byKind.set(kind, pending);
  return pending;
}

async function paintDiff(diff: FileDiff, kind: ThemeKind): Promise<LineTokens[][] | null> {
  const lang = langOf(diff.path);
  const lines = diff.hunks.flatMap((h) => h.lines);
  if (!lang || lines.length > MAX_LINES || lines.some((l) => l.text.length > MAX_LINE_LENGTH)) return null;
  const h = await highlighter();
  if (!(await ensureLang(h, lang))) return null;
  return diff.hunks.map((hunk) => {
    const fresh = tokenize(h, hunk.lines.filter((l) => l.kind !== "del").map((l) => l.text), lang, kind);
    const old = tokenize(h, hunk.lines.filter((l) => l.kind !== "add").map((l) => l.text), lang, kind);
    let [n, o] = [0, 0];
    return hunk.lines.map((l) => (l.kind === "add" ? fresh[n++] : l.kind === "del" ? old[o++] : (o++, fresh[n++])) ?? []);
  });
}
