// Image preview on a checkerboard: one version (Files view) or before and after (diffs). Shown only through <img>.
// A file that can't be drawn (a Git LFS pointer, a damaged file, a format this system lacks) gets a notice instead.
import { useEffect, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { readImage, type ImageData, type ImageSide, type ImageSides } from "@/lib/images";

const sizeText = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

type ReadState = { key: string; image: ImageData | null; error: string | null };

/** A version named by a commit hash can't change, so a repository reload doesn't read it again. */
const isFixed = (side: ImageSide) => side.at.kind === "commit" && /^[0-9a-f]{40,64}$/i.test(side.at.rev);

const isSame = (a: ReadState, b: ReadState) =>
  a.error === b.error && a.image?.mime === b.image?.mime && a.image?.size === b.image?.size && a.image?.data === b.image?.data;

/**
 * Reads one version. Every repository reload (file watcher, window focus, background fetch) reads the working tree and
 * index versions again, but the picture on screen stays while it does and is only replaced if the file really changed,
 * so it doesn't blink. Another file or version shows "Reading…" until its own read lands.
 */
function useImage(side: ImageSide): ReadState | null {
  const { repo, reloadKey } = useRepo();
  const [state, setState] = useState<ReadState | null>(null);
  const key = `${repo.root}\0${side.path}\0${JSON.stringify(side.at)}`;
  const reload = isFixed(side) ? 0 : reloadKey;
  useEffect(() => {
    let isStale = false;
    void readImage(repo.root, side).then((r) => {
      if (isStale) return;
      const next: ReadState = r.success ? { key, image: r.data, error: null } : { key, image: null, error: r.error };
      setState((prev) => (prev && prev.key === key && isSame(prev, next) ? prev : next));
    });
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload]);
  return state?.key === key ? state : null;
}

function Picture({ image }: { image: ImageData }) {
  const [drawn, setDrawn] = useState<{ w: number; h: number } | "failed" | null>(null);
  if (drawn === "failed") return <p className="imgview__notice">This image can't be drawn. It may be a Git LFS pointer, a damaged file or a format this system doesn't support.</p>;
  return (
    <>
      <div className="imgview__frame">
        <img className="imgview__img" alt="" src={`data:${image.mime};base64,${image.data}`}
          onLoad={(e) => setDrawn({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => setDrawn("failed")} />
      </div>
      <span className="imgview__meta">{drawn ? `${drawn.w} × ${drawn.h} · ` : ""}{sizeText(image.size)}</span>
    </>
  );
}

/** One version of an image. */
export function ImageView({ side }: { side: ImageSide }) {
  const state = useImage(side);
  if (!state) return <p className="imgview__notice">Reading…</p>;
  if (state.error || !state.image) return <p className="imgview__notice">{state.error ?? "This image can't be read."}</p>;
  if (state.image.data === null) return <p className="imgview__notice">This image is {sizeText(state.image.size)}, too large to preview here.</p>;
  return <div className="imgview"><Picture image={state.image} /></div>;
}

function Column({ label, side }: { label: string; side: ImageSide | null }) {
  return (
    <div className="imgdiff__col">
      <span className="imgdiff__label">{label}</span>
      {side ? <ImageView side={side} /> : <p className="imgview__notice">Not in this version.</p>}
    </div>
  );
}

/** Before and after, side by side. */
export function ImageDiff({ sides }: { sides: ImageSides }) {
  return (
    <div className="imgdiff">
      <Column label="Before" side={sides.before} />
      <Column label="After" side={sides.after} />
    </div>
  );
}
