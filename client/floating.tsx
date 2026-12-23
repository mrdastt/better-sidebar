import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from "react";
import { Platform, View, useWindowDimensions, type LayoutRectangle } from "react-native";
import { bubbleHeight, bubblePath, placeBubble, tailPath, type Placement } from "./bubble";
import { useSidebar } from "./context";
import { bubbleFade, bubbleGrow, type BubblePhase } from "./motion";
import { withAlpha } from "./palette";
import { canPortal, portal } from "./ui/portal";
import { hoverCard, ink, menuShadow } from "./ui/tokens";
import { asWebNode } from "./web";

const web = Platform.OS === "web";

const measure = (node: View | null) =>
  new Promise<LayoutRectangle | null>((resolve) => {
    if (!node) return resolve(null);
    node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });

/**
 * The hover callout layer. Drawn into the page body on web (like menus) so it sits beside the
 * sidebar without clipping; falls back to above/below inside the sidebar when there is no room
 * on the right. Every open waits the full rest delay; moving to another row, leaving, scrolling,
 * wheeling, pressing or resizing closes it immediately. It takes no presses.
 */
interface HoverCards {
  /** Pointer entered or moved on row `key`: open after `hoverCard.delay` of rest. */
  enter(key: string, row: View | null, x: number, render: () => ReactNode): void;
  /** Pointer left row `key`: cancel its pending wait and close its card immediately. */
  leave(key: string): void;
  /** Close immediately and cancel any pending wait. */
  hide(): void;
}

const HoverContext = createContext<HoverCards | null>(null);

export const useHoverCards = () => useContext(HoverContext);

interface Shown {
  key: string;
  place: Placement;
  card: ReactNode;
}

interface Pending {
  key: string;
  row: View | null;
  x: number;
  render: () => ReactNode;
  timer: ReturnType<typeof setTimeout>;
}

export function HoverLayer({
  root,
  hideRef,
  children,
}: {
  root: RefObject<View | null>;
  /** Lets the sidebar's ScrollView close the card directly on scroll. */
  hideRef?: MutableRefObject<(() => void) | null>;
  children: ReactNode;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [phase, setPhase] = useState<BubblePhase>("from");
  const window = useWindowDimensions();
  const windowRef = useRef(window);
  windowRef.current = window;
  // Mirrors for callbacks so their identities stay stable.
  const live = useRef<{ key: string | null; open: boolean }>({ key: null, open: false });
  const pending = useRef<Pending | null>(null);
  // The row whose card is being measured: neither pending nor open yet.
  const opening = useRef<string | null>(null);
  // Bumped by every open and hide so a stale measurement is dropped.
  const turn = useRef(0);
  const timers = useRef<{ close?: ReturnType<typeof setTimeout>; frame?: number }>({});

  const clearPending = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    pending.current = null;
  }, []);

  const clearClose = () => {
    if (timers.current.close) clearTimeout(timers.current.close);
    timers.current.close = undefined;
  };

  const clearFrame = () => {
    if (timers.current.frame !== undefined) cancelAnimationFrame(timers.current.frame);
    timers.current.frame = undefined;
  };

  useEffect(
    () => () => {
      clearPending();
      clearClose();
      clearFrame();
    },
    [clearPending],
  );

  const hide = useCallback(() => {
    turn.current += 1;
    opening.current = null;
    clearPending();
    clearFrame();
    if (!live.current.key) return;
    live.current = { key: null, open: false };
    setPhase("closing");
    clearClose();
    timers.current.close = setTimeout(() => setShown(null), web ? hoverCard.exit : 0);
  }, [clearPending]);

  useEffect(() => {
    if (!hideRef) return;
    hideRef.current = hide;
    return () => {
      hideRef.current = null;
    };
  }, [hideRef, hide]);

  // Close immediately on any scroll or wheel inside the sidebar (web).
  useEffect(() => {
    const node = asWebNode(root.current);
    if (!node?.addEventListener) return;
    const onScroll = () => hide();
    node.addEventListener("wheel", onScroll, true);
    node.addEventListener("scroll", onScroll, true);
    return () => {
      node.removeEventListener?.("wheel", onScroll, true);
      node.removeEventListener?.("scroll", onScroll, true);
    };
  }, [root, hide]);

  // Close when the window resizes so the callout never drifts from its row.
  const prevWindow = useRef(window);
  useEffect(() => {
    if (prevWindow.current.width !== window.width || prevWindow.current.height !== window.height) {
      prevWindow.current = window;
      hide();
    }
  }, [window, hide]);

  const open = useCallback(
    (key: string, row: View | null, x: number, render: () => ReactNode) => {
      const mine = ++turn.current;
      opening.current = key;
      const portaled = canPortal();
      void Promise.all([measure(root.current), measure(row)]).then(([box, rect]) => {
        if (turn.current !== mine) return undefined;
        opening.current = null;
        if (!box || !rect) return undefined;
        const place = placeBubble({
          row: portaled
            ? { top: rect.y, bottom: rect.y + rect.height }
            : { top: rect.y - box.y, bottom: rect.y - box.y + rect.height },
          x: portaled ? x : x - box.x,
          sidebar: portaled ? box : { x: 0, y: 0, width: box.width, height: box.height },
          viewport: portaled ? windowRef.current : { width: box.width, height: box.height },
          height: bubbleHeight(),
        });
        live.current = { key, open: true };
        clearClose();
        setShown({ key, place, card: render() });
        setPhase("from");
        clearFrame();
        timers.current.frame = requestAnimationFrame(() => {
          timers.current.frame = requestAnimationFrame(() => {
            timers.current.frame = undefined;
            if (live.current.open && turn.current === mine) setPhase("open");
          });
        });
        return undefined;
      });
    },
    [root],
  );

  const enter = useCallback(
    (key: string, row: View | null, x: number, render: () => ReactNode) => {
      if ((live.current.open && live.current.key === key) || opening.current === key) return;
      if (pending.current && pending.current.key === key) {
        pending.current.row = row;
        pending.current.x = x;
        pending.current.render = render;
        return;
      }
      if (live.current.open || opening.current) hide();
      else clearPending();
      const timer = setTimeout(() => {
        const current = pending.current;
        if (!current || current.key !== key) return;
        pending.current = null;
        open(current.key, current.row, current.x, current.render);
      }, hoverCard.delay);
      pending.current = { key, row, x, render, timer };
    },
    [clearPending, hide, open],
  );

  const leave = useCallback(
    (key: string) => {
      if (pending.current?.key === key) clearPending();
      if (live.current.key === key || opening.current === key) hide();
    },
    [clearPending, hide],
  );

  const value = useMemo(() => ({ enter, leave, hide }), [enter, leave, hide]);

  const bubble = shown ? <Bubble shown={shown} phase={phase} /> : null;
  return (
    <HoverContext.Provider value={value}>
      {children}
      {bubble ? (canPortal() ? portal(bubble) : bubble) : null}
    </HoverContext.Provider>
  );
}

/**
 * The callout: a frosted body (the theme's popover, translucent, blurring behind it on web),
 * a tail of the same surface, and one hairline round both. The app draws a plain card.
 */
function Bubble({ shown, phase }: { shown: Shown; phase: BubblePhase }) {
  const { palette } = useSidebar();
  const id = useId();
  const { place } = shown;
  const { glass, shadow } = hoverCard;
  const surface = withAlpha(palette.popover, palette.dark ? glass.dark : glass.light);
  const fade = bubbleFade(phase);
  const portaled = canPortal();
  const body = (
    <View
      style={[
        {
          position: "absolute",
          left: place.bodyX,
          top: place.bodyY,
          width: place.width,
          height: place.height,
          borderRadius: hoverCard.radius,
        },
        web
          ? ({
              backgroundColor: surface,
              backdropFilter: `blur(${glass.blur}px) saturate(${glass.saturate})`,
              boxShadow: [shadow.near, shadow.far]
                .map(
                  (layer) =>
                    `0 ${layer.y}px ${layer.blur}px ${withAlpha(ink.shadow, palette.dark ? layer.dark : layer.light)}`,
                )
                .join(", "),
            } as object)
          : {
              backgroundColor: palette.popover,
              borderWidth: 1,
              borderColor: palette.borderStrong,
              ...menuShadow(palette.dark),
            },
        fade,
      ]}
    />
  );
  const outline = web
    ? createElement(
        "svg",
        {
          key: `${id}-outline`,
          width: place.boxWidth,
          height: place.boxHeight,
          style: { position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none", ...fade },
        },
        createElement("path", {
          d: tailPath(place),
          fill: surface,
        }),
        createElement("path", {
          d: bubblePath(place, 0.5),
          fill: "none",
          stroke: palette.borderStrong,
          strokeWidth: 1,
        }),
      )
    : null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: (portaled ? "fixed" : "absolute") as "absolute",
        left: place.left,
        top: place.top,
        width: place.boxWidth,
        height: place.boxHeight,
        zIndex: portaled ? 900 : 40,
      }}
    >
      <View
        style={[
          { position: "absolute", left: 0, top: 0, width: place.boxWidth, height: place.boxHeight },
          bubbleGrow(phase, `${place.tipX}px ${place.tipY}px`),
        ]}
      >
        {body}
        {outline}
        <View
          style={[
            {
              position: "absolute",
              left: place.bodyX,
              top: place.bodyY,
              width: place.width,
              height: place.height,
            },
            fade,
          ]}
        >
          {shown.card}
        </View>
      </View>
    </View>
  );
}
