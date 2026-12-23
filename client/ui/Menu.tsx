import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions, type LayoutRectangle } from "react-native";
import { useSidebar } from "../context";
import { FadeUp, SlideUp, menuIn } from "../motion";
import { asWebNode, webDocument, type WebEvent } from "../web";
import { Overlay } from "./overlay";
import { canPortal } from "./portal";
import { placeMenu } from "../model";
import { font, menu, menuShadow, radius, space, TYPE, ink } from "./tokens";

const noSelect = Platform.OS === "web" ? ({ userSelect: "none" } as object) : null;

/**
 * Where the last card of the open menu sat. A menu's pages (Labels, Add to group, Chats) are cards
 * of their own; one opened at the same anchor keeps this spot, so the card does not jump.
 */
type Spot = { left: number; maxHeight: number } & ({ top: number } | { bottom: number });
let lastSpot: { anchor: LayoutRectangle; spot: Spot } | null = null;

/** Arrow keys move through the menu's items; Tab and pointer use decide whether focus shows. */
let keyboardUse = false;
export const keyboardFocus = () => keyboardUse;

/**
 * Follows keyboard against pointer use while the sidebar is mounted (web), so a menu opened from
 * the keyboard (Shift+F10, the menu key, Enter on ⋯) appears at once: keyboard actions never
 * animate.
 */
export function useInputModality() {
  useEffect(() => {
    if (!webDocument) return undefined;
    const onKey = () => void (keyboardUse = true);
    const onPointer = () => void (keyboardUse = false);
    webDocument.addEventListener("keydown", onKey, true);
    webDocument.addEventListener("pointerdown", onPointer, true);
    return () => {
      webDocument!.removeEventListener("keydown", onKey, true);
      webDocument!.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
}

type DomNode = {
  contains(other: unknown): boolean;
  focus?: (options?: { preventScroll?: boolean }) => void;
  click?: () => void;
  querySelectorAll?: (selector: string) => ArrayLike<DomNode>;
  dispatchEvent?: (event: unknown) => boolean;
};
const ITEMS = '[role="menuitem"]:not([aria-disabled="true"])';

function moveFocus(surface: DomNode | null, step: 1 | -1 | "first" | "last") {
  const items = Array.from(surface?.querySelectorAll?.(ITEMS) ?? []);
  if (items.length === 0) return;
  const active = (globalThis as { document?: { activeElement?: unknown } }).document?.activeElement;
  const at = items.findIndex((item) => item === active);
  const next =
    step === "first" ? 0 : step === "last" ? items.length - 1 : at < 0 ? (step === 1 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
  items[next]?.focus?.({ preventScroll: false });
}

/**
 * A floating menu over everything (`Overlay`, so the sidebar does not clip it): at the pointer or
 * under its trigger, flipped to stay in the window, growing in from that point. On touch it is a bottom sheet with 44 px rows. Closes on Escape, a press outside,
 * a wheel outside it and a window resize. Not on any scroll: the chat scrolling itself to a new
 * message would close it. Nothing in it is text-selectable.
 */
export function MenuPopover({
  anchor,
  heading,
  title,
  onDismiss,
  children,
}: {
  anchor: LayoutRectangle | null;
  /** Above the rows on desktop: what the menu is about (a workspace's tile, title and line 2). */
  heading?: ReactNode;
  /** The sheet's plain title line on touch, as stock's. */
  title?: string;
  /** `byPress`: closed by a press outside, which must not reopen the menu on its trigger. */
  onDismiss: (byPress: boolean) => void;
  children: ReactNode;
}) {
  const { theme, palette, touch } = useSidebar();
  const surface = useRef<View>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const window = useWindowDimensions();
  const opened = useRef(window);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const layer = useRef<View>(null);
  // A card that follows one at this anchor (an archive check): same spot, no grow-in.
  const kept = useRef(anchor && lastSpot?.anchor === anchor ? lastSpot.spot : null).current;
  // Opened from the keyboard: no grow-in.
  const grow = useRef(!keyboardUse).current ? menuIn : null;
  // Once placed, a card keeps its spot while its pages (Labels, Add to group) change its height.
  const spot = useRef<Spot | null>(kept);
  const origin = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (opened.current.width !== window.width || opened.current.height !== window.height) dismiss.current(false);
  }, [window.width, window.height]);
  useEffect(() => {
    if (!webDocument) return;
    const doc = webDocument as typeof webDocument & {
      addEventListener(type: string, listener: (event: WebEvent) => void, capture?: boolean): void;
    };
    const inside = (event: WebEvent) => !!asWebNode(surface.current)?.contains(event.target);
    const node = () => asWebNode(surface.current) as DomNode | null;
    const onKey = (event: WebEvent & { preventDefault?: () => void; stopPropagation?: () => void }) => {
      const key = event.key;
      if (key === "Escape") {
        event.stopPropagation?.();
        dismiss.current(false);
        return;
      }
      const step = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : key === "Home" ? "first" : key === "End" ? "last" : null;
      if (step !== null) {
        keyboardUse = true;
        event.preventDefault?.();
        moveFocus(node(), step);
      } else if (key === "Tab") keyboardUse = true;
    };
    const onPointer = (event: WebEvent) => {
      keyboardUse = false;
      if (!inside(event)) dismiss.current(true);
    };
    const onScroll = (event: WebEvent) => {
      if (!inside(event)) dismiss.current(false);
    };
    // Keys go to the menu: a fresh one takes the focus itself; a page keeps it on its first item.
    if (kept && keyboardUse) moveFocus(node(), "first");
    else node()?.focus?.({ preventScroll: true });
    // A page change drops the focused item: with the keyboard, focus the new page's first item.
    const onFocusOut = () =>
      setTimeout(() => {
        const active = (globalThis as { document?: { activeElement?: unknown; body?: unknown } }).document;
        if (keyboardUse && active?.activeElement === active?.body) moveFocus(node(), "first");
      }, 0);
    const surfaceNode = node() as (DomNode & { addEventListener?: (type: string, listener: () => void) => void; removeEventListener?: (type: string, listener: () => void) => void }) | null;
    surfaceNode?.addEventListener?.("focusout", onFocusOut);
    doc.addEventListener("keydown", onKey, true);
    doc.addEventListener("pointerdown", onPointer, true);
    doc.addEventListener("wheel", onScroll, true);
    return () => {
      surfaceNode?.removeEventListener?.("focusout", onFocusOut);
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("pointerdown", onPointer, true);
      doc.removeEventListener("wheel", onScroll, true);
    };
  }, []);
  const sheet = touch;
  const card = {
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: palette.borderAccent,
    borderRadius: radius.r3,
    paddingVertical: space.s1,
    overflow: "hidden" as const,
    ...menuShadow(palette.dark),
    ...noSelect,
  };
  const content = (
    <>
      {sheet ? (
        <>
          {/* Stock's sheet: a grabber, then one plain line. */}
          <View
            style={{
              alignSelf: "center",
              width: 30,
              height: 3,
              borderRadius: 2,
              marginTop: space.s1,
              marginBottom: space.s2,
              backgroundColor: theme.colors.foregroundMuted,
              opacity: 0.6,
            }}
          />
          {title ? (
            <Text
              numberOfLines={1}
              style={{ ...font("body"), fontSize: TYPE.row.size, color: theme.colors.foreground, paddingHorizontal: space.s3, paddingVertical: space.s3 }}
            >
              {title}
            </Text>
          ) : null}
        </>
      ) : (
        heading
      )}
      <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: space.s1 }}>{children}</View>
      </ScrollView>
    </>
  );
  let body: ReactNode;
  if (sheet) {
    body = (
      <View
        ref={surface}
        accessibilityRole="menu"
        {...({ tabIndex: -1 } as object)}
        style={[
          card,
          {
            position: "absolute",
            outlineStyle: "none",
            // Edge to edge, rounded at the top, as stock's phone sheet.
            left: 0,
            right: 0,
            bottom: 0,
            borderWidth: 0,
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
            borderTopLeftRadius: radius.r4,
            borderTopRightRadius: radius.r4,
            // Clear of the iPhone's home indicator.
            paddingBottom: Platform.OS === "ios" ? 32 : space.s4,
            maxHeight: Math.round(window.height * menu.sheetMaxHeight),
            transformOrigin: "50% 100%",
          } as object,
          grow,
        ]}
      >
        {content}
      </View>
    );
  } else {
    // A menu opened with no anchor (from code) sits at the top left, as if pointed there.
    const at = anchor ?? { x: menu.margin, y: menu.margin, width: 0, height: 0 };
    const place = !spot.current && size ? placeMenu(at, size, window) : null;
    if (place) {
      // Tied by the edge at the anchor; the room on that side bounds any later page.
      const bottom = window.height - place.top - Math.min(size!.height, place.maxHeight);
      spot.current = place.up
        ? { left: place.left, bottom, maxHeight: window.height - bottom - menu.margin }
        : { left: place.left, top: place.top, maxHeight: window.height - place.top - menu.margin };
      origin.current = `${Math.round(place.originX)}px ${Math.round(place.originY)}px`;
      if (anchor) lastSpot = { anchor, spot: spot.current };
    }
    const placed = spot.current;
    body = (
      <View
        ref={surface}
        accessibilityRole="menu"
        {...({ tabIndex: -1 } as object)}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setSize((before) => (before && before.width === width && before.height === height ? before : { width, height }));
        }}
        style={[
          card,
          placed
            ? ({
                position: "absolute",
                width: menu.width,
                ...placed,
                outlineStyle: "none",
                transformOrigin: origin.current,
              } as object)
            : ({ position: "absolute", width: menu.width, left: 0, top: 0, opacity: 0, outlineStyle: "none" } as object),
          placed && !kept ? grow : null,
        ]}
      >
        {content}
      </View>
    );
  }
  return (
    <Overlay onBack={() => dismiss.current(false)}>
      <View
        ref={layer}
        style={{
          position: (canPortal() ? "fixed" : "absolute") as "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 1000,
          ...noSelect,
        }}
      >
        {/* Dims on touch. */}
        {sheet ? <FadeUp style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: ink.scrim }} /> : null}
        {/* Takes the press that closes the menu, so it does not also land on a row. */}
        <Pressable
          accessibilityLabel="Close menu"
          focusable={false}
          onPress={() => dismiss.current(true)}
          {...({
            // A right-click elsewhere opens what is under the pointer at once (another row's menu).
            onContextMenu: (event: { preventDefault?: () => void; nativeEvent?: { clientX?: number; clientY?: number } }) => {
              event.preventDefault?.();
              dismiss.current(true);
              reopenUnder(asWebNode(layer.current) as DomNode | null, event.nativeEvent);
            },
          } as object)}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
          }}
        />
        {sheet && !canPortal() ? <SlideUp>{body}</SlideUp> : body}
      </View>
    </Overlay>
  );
}

/** Sends a right-click at the pointer to what lies under the menu's layer. */
function reopenUnder(layer: DomNode | null, point?: { clientX?: number; clientY?: number }) {
  const doc = (globalThis as { document?: { elementsFromPoint?: (x: number, y: number) => DomNode[] } }).document;
  const Mouse = (globalThis as { MouseEvent?: new (type: string, init: object) => unknown }).MouseEvent;
  if (!layer || !doc?.elementsFromPoint || !Mouse || point?.clientX === undefined || point.clientY === undefined) return;
  const { clientX, clientY } = point;
  const under = doc.elementsFromPoint(clientX, clientY).find((node) => !layer.contains(node));
  under?.dispatchEvent?.(new Mouse("contextmenu", { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
}
