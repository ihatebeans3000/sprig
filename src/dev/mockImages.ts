// Image previews for the dev server: read_image answers a small picture whose color tells the version apart
// (index blue, working tree green with a dot, a commit grey), and diff_file answers a binary diff for image paths.
type Args = Record<string, unknown>;

const PNG = {
  index: "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAgElEQVR42u3cMRWAIBRA0f89RnBEIjoRg8mKFqEAMjDfF+EGeHnVEvrvjIinfyCmve0+KKwDBAgQIECAAAECJECAAAECBAgQIAECBAgQIECAAAkQIECAAAECBAiQAAECBAgQIECABAgQIECAAAECJECAAAECBAgQIEACtFfa46wbW+gEHVVvLM0AAAAASUVORK5CYII=",
  worktree: "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAABE0lEQVR42u3cwa1BURAG4ONECZYvmlGARAEaeA0oQQMaUIBEAXqzkNjweLhmzuH7l5e7mO/OcZOZxGgy/Snyd8allN/DDsTVbGaLSuF2AAECBAgQIECAAAkgQIAAAQJUPm9g1kJW++3lxfV8+e1AV10uP02Uqs3qPPfND+mgJwo+3RLfSrULncRWqh3ppBh5zbcENNTDj2yi2p1OsJEjBqgLoHeciJhTpoMAAQIECBCgO3nHmCJm9KGDAPUCNOyJCBsthnbQUFVFDl4dscaAXn/4wXP7hA56pcL4rUbO2udU50PziqzdYeZv0P9rTtysJq+ez5XbzbfbI17zgAABAgQIECABBAgQIECAAH1VRv4e53aOUsc+Xla+oFwAAAAASUVORK5CYII=",
  commit: "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAgElEQVR42u3csRGAIBAAwX/HEgwZ62QMCAgcy6YBJCDeK2ELuLzuEvrvjIheHxDT2vceFNYBAgQIECBAgAABEiBAgAABAgQIkAABAgQIECBAgAQIECBAgAABAgRIgAABAgQIECBAAgQIECBAgAABEiBAgAABAgQIECAB2ivtcdYN6C8EHQbpk90AAAAASUVORK5CYII=",
};
const SVG = "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCI+PGNpcmNsZSBjeD0iMzIiIGN5PSIzMiIgcj0iMjgiIGZpbGw9IiNjNzkyZWEiLz48L3N2Zz4=";

const isImage = (path: string) => /\.(png|jpe?g|gif|webp|bmp|ico|svg|avif)$/i.test(path);

export const imageHandlers: Record<string, (args: Args) => unknown> = {
  read_image: (a) => {
    const path = String(a.path);
    if (path.toLowerCase().endsWith(".svg")) return { mime: "image/svg+xml", size: 120, data: SVG };
    const kind = (a.at as { kind: keyof typeof PNG }).kind;
    return { mime: "image/png", size: Math.round(PNG[kind].length * 0.75), data: PNG[kind] };
  },
};

/** diff_file for an image path: binary (the fixture's legacy_banner.png is deleted). Else undefined: the normal mock answers. */
export function imageDiffFor(args: Args): unknown {
  const path = String(args.path ?? "");
  if (!isImage(path)) return undefined;
  return { path, binary: true, newFile: false, deletedFile: path === "assets/legacy_banner.png", truncated: false, hunks: [] };
}
