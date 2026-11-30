// Sidebar collapse/expand (⌘S). Collapsed state persists in settings, so it stays that way next launch.
// The button always sits right next to the traffic lights: top of the sidebar when expanded, start of the tab bar when collapsed.
import { useCallback } from "react";
import { Icon } from "@/components/Icon";
import { useSettings } from "@/context/SettingsContext";
import { keyLabel } from "@/lib/shortcuts";

export function useSidebarToggle() {
  const { settings, patchSettings } = useSettings();
  const toggle = useCallback(() => void patchSettings((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })), [patchSettings]);
  return { isCollapsed: settings.sidebarCollapsed, toggle };
}

export function SidebarToggle() {
  const { isCollapsed, toggle } = useSidebarToggle();
  const label = `${isCollapsed ? "Show" : "Hide"} sidebar (${keyLabel("toggle_sidebar")})`;
  return (
    <button className="icon-btn sidebar-toggle" onClick={toggle} title={label} aria-label={label} aria-pressed={!isCollapsed} data-keys={keyLabel("toggle_sidebar")}>
      <Icon name="sidebar" size={16} />
    </button>
  );
}
