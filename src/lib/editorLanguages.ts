// Editor (CodeMirror) languages. Picked by file name (same table as diff syntax highlighting), loaded on first use. Unknown languages show plain text.
import type { StreamParser } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { langOf } from "@/lib/highlight";

type Loader = () => Promise<Extension>;

/** Legacy CodeMirror 5 modes (Dart, Kotlin, Swift, etc.). */
const legacy = (load: () => Promise<StreamParser<unknown>>): Loader => async () => {
  const { StreamLanguage } = await import("@codemirror/language");
  return StreamLanguage.define(await load());
};
const clike = (name: "dart" | "kotlin" | "csharp" | "objectiveC") => legacy(async () => (await import("@codemirror/legacy-modes/mode/clike"))[name] as StreamParser<unknown>);
const js = (options: { typescript?: boolean; jsx?: boolean }): Loader => async () => (await import("@codemirror/lang-javascript")).javascript(options);

const LOADERS: Record<string, Loader> = {
  typescript: js({ typescript: true }), tsx: js({ typescript: true, jsx: true }), javascript: js({}), jsx: js({ jsx: true }),
  json: async () => (await import("@codemirror/lang-json")).json(),
  markdown: async () => (await import("@codemirror/lang-markdown")).markdown(),
  css: async () => (await import("@codemirror/lang-css")).css(), scss: async () => (await import("@codemirror/lang-css")).css(),
  html: async () => (await import("@codemirror/lang-html")).html(), vue: async () => (await import("@codemirror/lang-html")).html(),
  xml: async () => (await import("@codemirror/lang-xml")).xml(),
  yaml: async () => (await import("@codemirror/lang-yaml")).yaml(),
  python: async () => (await import("@codemirror/lang-python")).python(),
  rust: async () => (await import("@codemirror/lang-rust")).rust(),
  java: async () => (await import("@codemirror/lang-java")).java(),
  c: async () => (await import("@codemirror/lang-cpp")).cpp(), cpp: async () => (await import("@codemirror/lang-cpp")).cpp(),
  sql: async () => (await import("@codemirror/lang-sql")).sql(),
  php: async () => (await import("@codemirror/lang-php")).php(),
  go: async () => (await import("@codemirror/lang-go")).go(),
  dart: clike("dart"), kotlin: clike("kotlin"), csharp: clike("csharp"), "objective-c": clike("objectiveC"),
  swift: legacy(async () => (await import("@codemirror/legacy-modes/mode/swift")).swift),
  shellscript: legacy(async () => (await import("@codemirror/legacy-modes/mode/shell")).shell),
  ruby: legacy(async () => (await import("@codemirror/legacy-modes/mode/ruby")).ruby),
  groovy: legacy(async () => (await import("@codemirror/legacy-modes/mode/groovy")).groovy),
  toml: legacy(async () => (await import("@codemirror/legacy-modes/mode/toml")).toml),
  ini: legacy(async () => (await import("@codemirror/legacy-modes/mode/properties")).properties),
  docker: legacy(async () => (await import("@codemirror/legacy-modes/mode/dockerfile")).dockerFile),
  cmake: legacy(async () => (await import("@codemirror/legacy-modes/mode/cmake")).cmake),
  lua: legacy(async () => (await import("@codemirror/legacy-modes/mode/lua")).lua),
  proto: legacy(async () => (await import("@codemirror/legacy-modes/mode/protobuf")).protobuf),
};

/** This file's language. null if unknown, or if loading fails (plain text shows). */
export async function loadLanguage(path: string): Promise<Extension | null> {
  const id = langOf(path);
  const loader = id ? LOADERS[id] : undefined;
  if (!loader) return null;
  try {
    return await loader();
  } catch {
    return null;
  }
}
