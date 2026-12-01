// Theme > Commit graph: lane color palette, line shape, width, lane gap, and preview.
import { useEffect, useState } from "react";
import { GraphCell, graphWidth } from "@/components/GraphCell";
import { RangeSetting, Row, Select } from "@/components/settings/fields";
import type { ThemeEdit } from "@/components/settings/ThemeTab";
import { layoutGraph } from "@/lib/graph";
import { GRAPH_PALETTES, GRAPH_STYLES, graphLookOf, LANE_GAP } from "@/lib/graphLook";
import type { Commit, Settings } from "@/lib/types";

/** For the preview: a short history where two branches split and merge. */
const SAMPLE: [string, string[]][] = [
  ["a", ["b", "e"]], ["b", ["c"]], ["e", ["f"]], ["c", ["d", "g"]], ["f", ["d"]], ["g", ["d"]], ["d", ["h"]], ["h", []],
];
const SAMPLE_GRAPH = layoutGraph(SAMPLE.map(([oid, parents]): Commit => ({
  oid, parents, refs: [], authorName: "", authorEmail: "", authorTime: 0, subject: "",
})));

function GraphPreview({ settings, laneGap }: { settings: Settings; laneGap: number }) {
  const look = graphLookOf({ ...settings, graphLaneGap: laneGap });
  const width = graphWidth(SAMPLE_GRAPH.width, look.laneGap);
  return (
    <div className="graph-preview" aria-hidden="true">
      {SAMPLE_GRAPH.rows.map((row, i) => (
        <GraphCell key={i} row={row} width={width} height={22} isHead={i === 0} look={look} />
      ))}
    </div>
  );
}

function PalettePicker({ edit }: { edit: ThemeEdit }) {
  return (
    <div className="graph-palettes" role="radiogroup" aria-label="Lane colors">
      {Object.entries(GRAPH_PALETTES).map(([id, p]) => (
        <button key={id} role="radio" aria-checked={edit.settings.graphPalette === id}
          className={edit.settings.graphPalette === id ? "graph-palette graph-palette--active" : "graph-palette"}
          onClick={() => edit.save({ graphPalette: id })}>
          <span className="graph-palette__dots">{p.colors.map((c) => <span key={c} style={{ background: c }} />)}</span>
          <span>{p.name}</span>
        </button>
      ))}
    </div>
  );
}

/** Lane gap is an SVG coordinate, so CSS can't preview it. While dragging, only this preview changes; saves on release. */
function useLaneGapDraft(saved: number) {
  const [draft, setDraft] = useState<number | null>(null);
  useEffect(() => { setDraft(null); }, [saved]);
  return [draft ?? saved, setDraft] as const;
}

function LaneSpacingRow({ value, onPreview, onSave }: { value: number; onPreview: (v: number) => void; onSave: (v: number) => void }) {
  return (
    <Row label="Lane spacing">
      <RangeSetting value={value} min={LANE_GAP.min} max={LANE_GAP.max} step={1} unit="px" label="Lane spacing" onPreview={onPreview} onSave={onSave} />
    </Row>
  );
}

const WEIGHTS: { value: Settings["graphThickness"]; label: string }[] = [{ value: "thin", label: "Thin" }, { value: "regular", label: "Regular" }, { value: "bold", label: "Bold" }];

/** History order, as git log sorts it. */
function OrderRow({ edit }: { edit: ThemeEdit }) {
  return (
    <Row label="Commit order" help="Date lists commits by time, so branches interleave. Topology keeps each branch's commits together, with fewer crossing lines; it reads the whole history first, so a very large repository opens a little slower.">
      <Select<Settings["graphOrder"]> value={edit.settings.graphOrder} label="Commit order" onChange={(graphOrder) => edit.save({ graphOrder })}
        options={[{ value: "date", label: "Date" }, { value: "topo", label: "Topology" }]} />
    </Row>
  );
}

export function GraphRows({ edit }: { edit: ThemeEdit }) {
  const { settings: s, save } = edit;
  const [laneGap, setLaneGap] = useLaneGapDraft(s.graphLaneGap);
  return (
    <div className="graph-theme">
      <div className="graph-theme__controls">
        <PalettePicker edit={edit} />
        <Row label="Line shape">
          <Select<Settings["graphStyle"]> value={s.graphStyle} label="Line shape" options={GRAPH_STYLES} onChange={(graphStyle) => save({ graphStyle })} />
        </Row>
        <Row label="Line weight">
          <Select<Settings["graphThickness"]> value={s.graphThickness} label="Line weight" options={WEIGHTS} onChange={(graphThickness) => save({ graphThickness })} />
        </Row>
        <LaneSpacingRow value={s.graphLaneGap} onPreview={setLaneGap} onSave={(graphLaneGap) => save({ graphLaneGap })} />
        <OrderRow edit={edit} />
      </div>
      <GraphPreview settings={s} laneGap={laneGap} />
    </div>
  );
}
