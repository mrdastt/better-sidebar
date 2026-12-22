import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useSidebar } from "./context";
import { navResize } from "./ui/tokens";

/**
 * A grip that resizes Paseo's top area (Search, Schedules, plugin rows) above our list.
 *
 * Paseo draws that area as a ScrollView with testID `sidebar-nav-scroll` (`data-testid` on
 * web), styled `maxHeight: "50%"`, then a separator. Plugins have no way to change it, so this module,
 * the only place that touches it, adds one <style> element that sets its max-height, and removes it
 * when the sidebar view unmounts or the plugin unloads. Web only; when the element is missing the
 * grip does not show and nothing is added. The height is kept per device (localStorage), not in the
 * shared layout. `tests/host-runtime-check.mjs` checks an installed bundle still has the element.
 * Remove this once Paseo offers its own resize.
 */

const SELECTOR = '[data-testid="sidebar-nav-scroll"]';
const STYLE_ID = "better-sidebar-nav-resize";
const STORAGE_KEY = "better-sidebar:nav-height";

type El = {
  getBoundingClientRect(): { top: number; height: number };
  parentElement: El | null;
  setAttribute?: (name: string, value: string) => void;
  remove?: () => void;
  textContent?: string | null;
  id?: string;
};
type Doc = {
  querySelector(selector: string): El | null;
  getElementById(id: string): El | null;
  createElement(tag: string): El;
  head: { appendChild(node: El): void };
  addEventListener(type: string, listener: (event: { clientY: number }) => void): void;
  removeEventListener(type: string, listener: (event: { clientY: number }) => void): void;
};
type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };

const doc = (): Doc | null =>
  Platform.OS === "web" ? ((globalThis as { document?: Doc }).document ?? null) : null;
const store = (): Store | null => (globalThis as { localStorage?: Store }).localStorage ?? null;

function navArea(): El | null {
  try {
    return doc()?.querySelector(SELECTOR) ?? null;
  } catch {
    return null;
  }
}

/** Sets the top area's max height (px), or back to Paseo's own (null). */
function apply(height: number | null) {
  try {
    const d = doc();
    if (!d) return;
    let style = d.getElementById(STYLE_ID);
    if (height === null) {
      style?.remove?.();
      return;
    }
    if (!style) {
      style = d.createElement("style");
      style.id = STYLE_ID;
      d.head.appendChild(style);
    }
    // min(): the cap follows the sidebar when the window shrinks.
    style.textContent = `${SELECTOR}{max-height:min(${Math.round(height)}px,${navResize.maxShare * 100}%) !important}`;
  } catch {
    // Never throw into the UI.
  }
}

function saved(): number | null {
  try {
    const value = Number(store()?.getItem(STORAGE_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function save(height: number | null) {
  try {
    if (height === null) store()?.removeItem(STORAGE_KEY);
    else store()?.setItem(STORAGE_KEY, String(Math.round(height)));
  } catch {
    // A full or blocked storage only loses the size.
  }
}

/** For the plugin's unload: back to Paseo's own top area. */
export function removeNavResize() {
  apply(null);
}

/** From one row to 70% of the sidebar that holds the area. */
function clamp(height: number, area: El): number {
  const sidebar = area.parentElement?.getBoundingClientRect().height ?? 0;
  const max = sidebar > 0 ? sidebar * navResize.maxShare : height;
  return Math.max(navResize.row, Math.min(max, height));
}

/** The grip on the line above our list (desktop web only). */
export function NavResizeGrip() {
  const { theme, palette } = useSidebar();
  const grip = useRef<View>(null);
  const [found, setFound] = useState(false);
  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!navArea()) return;
    setFound(true);
    apply(saved());
    return () => apply(null);
  }, []);
  // react-native-web passes neither a title nor a double-click through its props: set them on the node.
  useEffect(() => {
    const node = grip.current as unknown as (El & { addEventListener?: (type: string, listener: () => void) => void; removeEventListener?: (type: string, listener: () => void) => void }) | null;
    if (!node) return;
    node.setAttribute?.("title", "Drag to resize, double-click to reset");
    const reset = () => {
      apply(null);
      save(null);
    };
    node.addEventListener?.("dblclick", reset);
    return () => node.removeEventListener?.("dblclick", reset);
  }, [found]);
  if (!found) return null;

  const set = (height: number) => {
    const area = navArea();
    if (!area) return;
    const next = clamp(height, area);
    apply(next);
    save(next);
  };
  const startDrag = (event: { nativeEvent: { clientY?: number; pageY?: number } }) => {
    const area = navArea();
    const d = doc();
    if (!area || !d) return;
    const startY = event.nativeEvent.clientY ?? event.nativeEvent.pageY ?? 0;
    const startHeight = area.getBoundingClientRect().height;
    setActive(true);
    const move = (moved: { clientY: number }) => set(startHeight + moved.clientY - startY);
    const up = () => {
      setActive(false);
      d.removeEventListener("pointermove", move);
      d.removeEventListener("pointerup", up);
    };
    d.addEventListener("pointermove", move);
    d.addEventListener("pointerup", up);
  };
  const lit = active || hovered;
  return (
    <View
      ref={grip}
      accessibilityRole="adjustable"
      accessibilityLabel="Resize the top area"
      focusable
      {...({
        onPointerDown: (event: { preventDefault?: () => void; nativeEvent: { clientY?: number } }) => {
          event.preventDefault?.();
          startDrag(event);
        },
        onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
          const step = event.key === "ArrowUp" ? -navResize.row : event.key === "ArrowDown" ? navResize.row : 0;
          const area = navArea();
          if (!step || !area) return;
          event.preventDefault?.();
          set(area.getBoundingClientRect().height + step);
        },
        onPointerEnter: () => setHovered(true),
        onPointerLeave: () => setHovered(false),
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
      } as object)}
      style={
        {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: navResize.hit,
          zIndex: 20,
          cursor: "row-resize",
          outlineStyle: "none",
        } as object
      }
    >
      <View
        style={{
          height: navResize.line,
          // Keyboard focus shows the line in the accent.
          backgroundColor: focused ? theme.colors.accent : lit ? palette.borderAccent : "transparent",
          borderRadius: 1,
          marginHorizontal: 8,
        }}
      />
    </View>
  );
}
