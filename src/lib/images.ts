// Image preview: which files are images (by extension, the same list as src-tauri/src/image.rs) and how to read one
// version of a file. The bytes come back base64 and are only ever shown through <img>, never as markup.
import { invoke } from "@tauri-apps/api/core";
import { runSafely, type Result } from "@/lib/result";

const EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg", "avif"];

const extensionOf = (path: string) => path.slice(path.lastIndexOf(".") + 1).toLowerCase();

export const isImagePath = (path: string) => path.includes(".") && EXTENSIONS.includes(extensionOf(path));
export const isSvgPath = (path: string) => extensionOf(path) === "svg";

/** Which version: the working tree, the index (staged) or a commit. */
export type ImageAt = { kind: "worktree" } | { kind: "index" } | { kind: "commit"; rev: string };

export interface ImageSide {
  path: string;
  at: ImageAt;
}

/** Before and after for a diff; null where the file doesn't exist (added or deleted). */
export interface ImageSides {
  before: ImageSide | null;
  after: ImageSide | null;
}

export interface ImageData {
  mime: string;
  size: number;
  /** Base64; null when the file is too large to preview. */
  data: string | null;
}

export const readImage = (repo: string, side: ImageSide): Promise<Result<ImageData>> =>
  runSafely(() => invoke<ImageData>("read_image", { repo, path: side.path, at: side.at }));

/** Sides of a commit's change: its first parent (none for a root commit or an added file) and the commit itself. */
export function commitSides(path: string, origPath: string | null, parent: string | null, rev: string, diff: { newFile: boolean; deletedFile: boolean }): ImageSides {
  return {
    before: parent && !diff.newFile ? { path: origPath ?? path, at: { kind: "commit", rev: parent } } : null,
    after: diff.deletedFile ? null : { path, at: { kind: "commit", rev } },
  };
}

/** Sides in the changes view: unstaged is index → working tree, staged is HEAD → index, untracked has only the working tree. */
export function changesSides(source: "unstaged" | "staged" | "untracked", path: string, origPath: string | null, diff: { newFile: boolean; deletedFile: boolean }): ImageSides {
  if (source === "untracked") return { before: null, after: { path, at: { kind: "worktree" } } };
  const [before, after]: [ImageAt, ImageAt] = source === "staged" ? [{ kind: "commit", rev: "HEAD" }, { kind: "index" }] : [{ kind: "index" }, { kind: "worktree" }];
  return {
    before: diff.newFile ? null : { path: origPath ?? path, at: before },
    after: diff.deletedFile ? null : { path, at: after },
  };
}
