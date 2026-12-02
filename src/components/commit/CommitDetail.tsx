// Detail of the selected commit(s): info band on top, changed files and diff below.
// When the selection changes, prepares the whole new view and swaps it in at once (useDetailSnapshot). The previous view stays until then.
import { useRef } from "react";
import { CommitFiles } from "@/components/commit/CommitFiles";
import { CommitMessage, CommitPeople } from "@/components/commit/CommitInfo";
import { placeholderMeta, statsOf, useDetailSource, type DetailMeta } from "@/components/commit/detailSources";
import { MultiInfo } from "@/components/commit/MultiCommitInfo";
import { DiffHeader } from "@/components/DiffPanel";
import { DiffView } from "@/components/DiffView";
import { Icon } from "@/components/Icon";
import { InfoGrip, useDetailInfoHeight } from "@/hooks/useDetailInfoHeight";
import { useDetailSnapshot, type DetailSnapshot } from "@/hooks/useDetailSnapshot";
import { labelOfKind } from "@/lib/format";
import type { Commit, FileChange } from "@/lib/types";

/** Diff of the prepared view. Empty diff (loading) if there's no view yet. */
function SnapshotDiff<M>({ snap, describe }: { snap: DetailSnapshot<M> | null; describe: (file: FileChange) => string }) {
  if (!snap) return <DiffView header={null} state={{ phase: "loading" }} />;
  if (!snap.picked) return <div className="empty-state" />;
  const picked = snap.picked;
  return <DiffView header={<DiffHeader path={picked.path} meta={describe(picked)} />} state={snap.diff} scrollKey={`${snap.key}\0${picked.path}`} images={(d) => snap.imageSides(picked, d)} />;
}

interface SelectionDetailProps {
  /** List order (newest first). At least one. */
  picked: Commit[];
  childOidsOf: (oid: string) => string[];
  onJump: (oid: string) => void;
  onClose: () => void;
}

export function SelectionDetail({ picked, childOidsOf, onJump, onClose }: SelectionDetailProps) {
  const { snap, pick, pickedInList } = useDetailSnapshot(useDetailSource(picked));
  const meta = snap?.meta ?? placeholderMeta(picked);
  const isMany = meta.kind === "many";
  const section = useRef<HTMLElement>(null);
  const infoSize = useDetailInfoHeight(section);
  return (
    <section className="cdetail" ref={section} style={infoSize.style}>
      <InfoBand meta={meta} childOidsOf={childOidsOf} onJump={onJump} onClose={onClose} />
      <InfoGrip onDrag={infoSize.startDrag} onReset={infoSize.reset} />
      <div className="cdetail__body">
        <CommitFiles files={snap?.files ?? null} stats={statsOf(meta)} picked={snap ? pickedInList : null} onPick={pick} scrollKey={snap?.key} />
        <SnapshotDiff snap={snap} describe={(f) => (isMany ? `${labelOfKind(f.kind)} · combined` : labelOfKind(f.kind))} />
      </div>
    </section>
  );
}

/**
 * Top info band: for one, people, SHA, parents/children | subject, body; for several, summary, actions, list.
 * The close button sits on the band's frame, not in the part that scrolls, so it stays at the top right.
 */
function InfoBand({ meta, childOidsOf, onJump, onClose }: Omit<SelectionDetailProps, "picked"> & { meta: DetailMeta }) {
  const label = meta.kind === "many" ? "Clear selection" : "Close details";
  return (
    <div className="info-band">
      <div className="info">
        {meta.kind === "one"
          ? <><CommitPeople commit={meta.commit} details={meta.details} childOids={childOidsOf(meta.commit.oid)} onJump={onJump} /><CommitMessage commit={meta.commit} details={meta.details} /></>
          : <MultiInfo picked={meta.picked} />}
      </div>
      <button className="icon-btn info__close" onClick={onClose} aria-label={label} title={label}><Icon name="close" size={14} /></button>
    </div>
  );
}
