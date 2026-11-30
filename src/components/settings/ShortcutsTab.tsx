// Keyboard shortcut list.
import { COMMANDS, formatKeys, IS_MAC, tabKeyLabel, type CommandSpec } from "@/lib/shortcuts";

const MOD = IS_MAC ? "⌘" : "Ctrl+";

const EXTRAS: { label: string; keys: string }[] = [
  { label: "Search everywhere", keys: "Shift Shift" },
  { label: "Go to tab 1–9", keys: `${tabKeyLabel(1)}–9` },
  { label: "Next or previous tab", keys: IS_MAC ? "⌃Tab ⌃⇧Tab" : "Ctrl+Tab Ctrl+Shift+Tab" },
  { label: "Commit", keys: `${MOD}↵` },
  { label: "Move between commits", keys: "↑ ↓" },
  { label: "Second action in search (check out, open in editor)", keys: `${MOD}↵` },
];

function Line({ label, keys }: { label: string; keys: string }) {
  return (
    <div className="shortcut">
      <span>{label}</span>
      <span className="shortcut__keys">{keys.split(" ").map((k, i) => <kbd key={i} className="kbd">{k}</kbd>)}</span>
    </div>
  );
}

function Group({ title, items }: { title: string; items: CommandSpec[] }) {
  return (
    <div className="shortcut-group">
      <h3 className="settings__subtitle">{title}</h3>
      {items.map((c) => <Line key={c.id} label={c.label} keys={formatKeys(c.key ?? "", c.shift, c.alt)} />)}
    </div>
  );
}

export function ShortcutsTab() {
  const keyed = COMMANDS.filter((c) => c.key);
  return (
    <section>
      <h2 className="settings__title">Shortcuts</h2>
      {(["App", "View", "Repository"] as const).map((g) => <Group key={g} title={g} items={keyed.filter((c) => c.group === g)} />)}
      <div className="shortcut-group">
        <h3 className="settings__subtitle">More</h3>
        {EXTRAS.map((e) => <Line key={e.label} label={e.label} keys={e.keys} />)}
      </div>
    </section>
  );
}
