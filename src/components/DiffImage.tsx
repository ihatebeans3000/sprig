// Images in a diff: raster formats show the pictures before and after (there is no text to compare); an SVG keeps
// its text diff, with a switch to the pictures.
import { useState, type ReactNode } from "react";
import { ImageDiff } from "@/components/ImagePreview";
import type { ImageSides } from "@/lib/images";

export function DiffImage({ sides, isSvg, text }: { sides: ImageSides; isSvg: boolean; text: ReactNode }) {
  const [isPicture, setPicture] = useState(false);
  if (!isSvg) return <ImageDiff sides={sides} />;
  const seg = (on: boolean, label: string) => (
    <button type="button" role="tab" aria-selected={isPicture === on} className={isPicture === on ? "seg seg--active" : "seg"} onClick={() => setPicture(on)}>{label}</button>
  );
  return (
    <>
      <div className="imgtoggle" role="tablist" aria-label="Show">{seg(false, "Diff")}{seg(true, "Preview")}</div>
      {isPicture ? <ImageDiff sides={sides} /> : text}
    </>
  );
}
