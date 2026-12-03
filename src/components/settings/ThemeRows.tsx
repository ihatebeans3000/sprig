// Theme rows for type, layout and window.
import { NumberSetting, RangeSetting, Row, Select, TextSetting, Toggle } from "@/components/settings/fields";
import type { ThemeEdit } from "@/components/settings/ThemeTab";
import { IS_WINDOWS_APP } from "@/lib/shortcuts";
import { CODE_FONTS, UI_FONTS } from "@/lib/themePresets";
import type { Settings } from "@/lib/types";

const SAMPLE = "Aa Commit 0O1lI {}";

export function TypeRows({ edit }: { edit: ThemeEdit }) {
  return <><FontRows edit={edit} /><SizeRows edit={edit} /></>;
}

function FontRows({ edit }: { edit: ThemeEdit }) {
  const { settings: s, save } = edit;
  return (
    <>
      <datalist id="ui-fonts">{UI_FONTS.map((f) => <option key={f} value={f} />)}</datalist>
      <datalist id="code-fonts">{CODE_FONTS.map((f) => <option key={f} value={f} />)}</datalist>
      <Row label="Interface font" help={`Leave empty for the built-in Pretendard. ${SAMPLE}`}>
        <TextSetting value={s.uiFont} placeholder="Pretendard (built in)" label="Interface font" list="ui-fonts" onSave={(uiFont) => save({ uiFont })} />
      </Row>
      <Row label="Code font" help="Diffs, hashes and shortcuts. Leave empty for the built-in JetBrains Mono.">
        <TextSetting value={s.monoFont} placeholder="JetBrains Mono (built in)" label="Code font" list="code-fonts" onSave={(monoFont) => save({ monoFont })} />
      </Row>
      <p className="font-sample" style={{ fontFamily: "var(--mono)", fontSize: "var(--code-size)" }}>{SAMPLE}</p>
    </>
  );
}

function SizeRows({ edit }: { edit: ThemeEdit }) {
  const { settings: s, save } = edit;
  return (
    <>
      <Row label="Interface text size">
        <NumberSetting value={s.fontSize} min={11} max={18} label="Interface text size" onSave={(fontSize) => save({ fontSize })} />
      </Row>
      <Row label="Code text size">
        <NumberSetting value={s.codeFontSize} min={10} max={18} label="Code text size" onSave={(codeFontSize) => save({ codeFontSize })} />
      </Row>
      <Row label="Syntax highlighting in diffs" help="Colors code by language. Very large diffs stay plain.">
        <Toggle checked={s.syntaxHighlight} label="Syntax highlighting in diffs" onChange={(syntaxHighlight) => save({ syntaxHighlight })} />
      </Row>
      <Row label="Tab width in diffs">
        <Select value={String(s.tabSize)} label="Tab width" onChange={(v) => save({ tabSize: Number(v) })}
          options={[{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "8", label: "8 spaces" }]} />
      </Row>
    </>
  );
}

export function LayoutRows({ edit }: { edit: ThemeEdit }) {
  const { settings: s, save, preview } = edit;
  return (
    <>
      <Row label="Density" help="Row height in file lists, the sidebar and history. Drag the sidebar edge to change its width.">
        <Select<Settings["density"]> value={s.density} label="Density" onChange={(density) => save({ density })}
          options={[{ value: "compact", label: "Compact" }, { value: "regular", label: "Regular" }, { value: "comfortable", label: "Comfortable" }]} />
      </Row>
      <Row label="Corner radius">
        <RangeSetting value={s.cornerRadius} min={0} max={12} step={1} unit="px" label="Corner radius"
          onPreview={(cornerRadius) => preview({ cornerRadius })} onSave={(cornerRadius) => save({ cornerRadius })} />
      </Row>
    </>
  );
}

/** Windows 11 only: what is behind the window. */
function BackdropRow({ edit }: { edit: ThemeEdit }) {
  return (
    <Row label="Window background" help="Acrylic shows the desktop through, blurred. Mica tints the window with your wallpaper's colors. Windows 11 only.">
      <Select<Settings["windowBackdrop"]> value={edit.settings.windowBackdrop} label="Window background" onChange={(windowBackdrop) => edit.save({ windowBackdrop })}
        options={[{ value: "acrylic", label: "Acrylic" }, { value: "mica", label: "Mica" }, { value: "solid", label: "Solid" }]} />
    </Row>
  );
}

/** macOS only: blur radius behind the window. */
function BlurRow({ edit: { settings: s, save, preview } }: { edit: ThemeEdit }) {
  return (
    <Row label="Background blur" help="How strongly the desktop behind the window is blurred. 0 keeps it sharp. Only shows where opacity is below 100%.">
      <RangeSetting value={s.blurRadius} min={0} max={64} step={2} unit="px" label="Background blur"
        onPreview={(blurRadius) => preview({ blurRadius })} onSave={(blurRadius) => save({ blurRadius })} />
    </Row>
  );
}

/** macOS and Windows apps: opacity of the sidebar/toolbar and the main area (at 100% nothing shows through), macOS blur, Windows backdrop. */
export function WindowRows({ edit }: { edit: ThemeEdit }) {
  const { settings: s, save, preview } = edit;
  const isSeeThrough = !IS_WINDOWS_APP || s.windowBackdrop !== "solid";
  return (
    <>
      {IS_WINDOWS_APP && <BackdropRow edit={edit} />}
      {isSeeThrough && <Row label="Sidebar and toolbar opacity" help="Lower lets the desktop show through, blurred. Also applies to the start screen.">
        <RangeSetting value={s.chromeOpacity} min={0} max={100} label="Sidebar and toolbar opacity"
          onPreview={(chromeOpacity) => preview({ chromeOpacity })} onSave={(chromeOpacity) => save({ chromeOpacity })} />
      </Row>}
      {!IS_WINDOWS_APP && <BlurRow edit={edit} />}
      {isSeeThrough && <Row label="Content opacity" help="Changes, diffs, history and the start screen. Below about 70% diff colors get harder to read.">
        <RangeSetting value={s.contentOpacity} min={20} max={100} label="Content opacity"
          onPreview={(contentOpacity) => preview({ contentOpacity })} onSave={(contentOpacity) => save({ contentOpacity })} />
      </Row>}
    </>
  );
}
