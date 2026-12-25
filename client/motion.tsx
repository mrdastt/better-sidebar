import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "@getpaseo/plugin/client/ui";
import { prefersReducedMotion } from "./web";
import { duration, easing, easingPoints, hoverCard, runningArc } from "./ui/tokens";

/**
 * Motion: short, eased, off under `prefers-reduced-motion: reduce`. On web it is
 * CSS (react-native-web passes transition and keyframe styles through), so 300 rows cost the
 * browser's compositor and no JavaScript per frame; Paseo's own sidebar animates with Reanimated,
 * which plugins cannot import. Native apps get the same timings through Animated.
 */
const web = Platform.OS === "web";
const EASE_CSS = easing.out;
const EASE = Easing.bezier(...easingPoints.out);
const FOLD_MS = duration.quick;
const FADE_MS = duration.pop;
const SLIDE_MS = 240;
const SLIDE_FROM = 240;

const still = prefersReducedMotion();

/** Web-only style keys that React Native's types do not know. */
const css = (style: Record<string, unknown>) => (web && !still ? (style as object) : {});

/** The 80 ms linear background change of a hovered row. */
export const hoverTransition = css({
  transitionProperty: "background-color",
  transitionDuration: `${duration.hover}ms`,
  transitionTimingFunction: "linear",
});

/** A 12 px right chevron that turns to point down while open (160 ms). */
export function Chevron({ open, color, size = 12 }: { open: boolean; color: string; size?: number }) {
  if (web)
    return (
      <View
        style={{
          transform: [{ rotate: open ? "90deg" : "0deg" }],
          ...css({
            transitionProperty: "transform",
            transitionDuration: `${FOLD_MS}ms`,
            transitionTimingFunction: EASE_CSS,
          }),
        }}
      >
        <Icon name="ChevronRight" size={size} color={color} />
      </View>
    );
  return <NativeChevron open={open} color={color} size={size} />;
}

function NativeChevron({ open, color, size }: { open: boolean; color: string; size: number }) {
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(turn, {
      toValue: open ? 1 : 0,
      duration: still ? 0 : FOLD_MS,
      easing: EASE,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [turn, open]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="ChevronRight" size={size} color={color} />
    </Animated.View>
  );
}

/**
 * Keyframes compile to CSS classes only through StyleSheet.create (react-native-web ignores them
 * inline). One turn class serves every running arc, whatever its colour.
 */
const KEYFRAMES = StyleSheet.create({
  rowIn: css({
    animationKeyframes: [
      { from: { opacity: 0, transform: "translateY(-2px)" }, to: { opacity: 1, transform: "none" } },
    ],
    animationDuration: `${FADE_MS}ms`,
    animationTimingFunction: EASE_CSS,
    animationFillMode: "both",
  }),
  // A menu grows in from its pointer or trigger (the element's transform-origin): 0.96 to 1 and a fade.
  menuIn: css({
    animationKeyframes: [{ from: { opacity: 0, transform: "scale(0.96)" }, to: { opacity: 1, transform: "scale(1)" } }],
    animationDuration: `${duration.quick}ms`,
    animationTimingFunction: EASE_CSS,
    animationFillMode: "both",
  }),
  // One class turns every running arc: the compositor runs it, no JavaScript per frame.
  turn: css({
    animationKeyframes: [{ from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } }],
    animationDuration: `${runningArc.turnMs}ms`,
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  }),
});

type FoldPhase = "open" | "opening" | "closing" | "closed";

/**
 * Folded content. On web, opening and closing animate the height (grid rows 0fr to 1fr) and the
 * opacity in 160 ms; the clipping wrapper is there only while it moves, so sticky headers and
 * menus inside work once it rests. Closed content unmounts after the close. Native apps and
 * reduced motion get the content at once (native fades it in).
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [phase, setPhase] = useState<FoldPhase>(open ? "open" : "closed");
  const [wide, setWide] = useState(open);
  const animate = web && !still;
  const mounted = useRef(false);
  useEffect(() => {
    // The first render already shows the resting state.
    if (!mounted.current) return void (mounted.current = true);
    if (!animate) return setPhase(open ? "open" : "closed");
    setPhase((current) => {
      if (open) return current === "open" ? current : "opening";
      return current === "closed" ? current : "closing";
    });
    // One frame at the start size, then the end size, so the transition has two values.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setWide(open));
    });
    const settle = setTimeout(() => setPhase(open ? "open" : "closed"), FOLD_MS + 40);
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
      clearTimeout(settle);
    };
  }, [open, animate]);
  if (phase === "closed" || (!animate && !open)) return null;
  if (!web) return <NativeFade>{children}</NativeFade>;
  const moving = phase === "opening" || phase === "closing";
  return (
    <View
      style={
        moving
          ? css({
              display: "grid",
              gridTemplateRows: wide ? "1fr" : "0fr",
              opacity: wide ? 1 : 0,
              transitionProperty: "grid-template-rows, opacity",
              transitionDuration: `${FOLD_MS}ms`,
              transitionTimingFunction: EASE_CSS,
            })
          : undefined
      }
    >
      <View style={moving ? css({ overflow: "hidden", minHeight: 0 }) : undefined}>
        {children}
      </View>
    </View>
  );
}

function NativeFade({ children }: { children: ReactNode }) {
  const shown = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(shown, {
      toValue: 1,
      duration: still ? 0 : FADE_MS,
      easing: EASE,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [shown]);
  return <Animated.View style={{ opacity: shown }}>{children}</Animated.View>;
}

/**
 * The hover bubble's life: mounted unseen at its tail (`from`), `open`, then `closing` until it
 * unmounts. Web only; the app shows and hides it at once.
 */
export type BubblePhase = "from" | "open" | "closing";

/**
 * Growing from the tail tip (`origin`): from `hoverCard.scale` to 1 in `hoverCard.enter` on
 * ease-out; stays at 1 while fading out. None under reduced motion.
 */
export function bubbleGrow(phase: BubblePhase, origin: string): object {
  if (!web || still) return {};
  return {
    transform: `scale(${phase === "from" ? hoverCard.scale : 1})`,
    transformOrigin: origin,
    ...(phase === "open" ? bubbleTransition("transform", hoverCard.enter, EASE_CSS) : {}),
  };
}

/**
 * The fade of each of the bubble's layers. It sits on the layers, not on a parent, because a
 * parent's opacity would cut the surface off from the blur behind it.
 */
export function bubbleFade(phase: BubblePhase): object {
  const opacity = phase === "open" ? 1 : 0;
  if (!web) return { opacity };
  return {
    opacity,
    ...(phase === "open"
      ? bubbleTransition("opacity", hoverCard.enter, EASE_CSS)
      : phase === "closing"
        ? bubbleTransition("opacity", hoverCard.exit, EASE_CSS)
        : {}),
  };
}

const bubbleTransition = (property: string, ms: number, curve: string) => ({
  transitionProperty: property,
  transitionDuration: `${ms}ms`,
  transitionTimingFunction: curve,
});

/** The grow-in of a floating menu (web; nothing under reduced motion or in the app). */
export const menuIn = web ? KEYFRAMES.menuIn : null;

/** A view that fades in when it appears, in the app (the web shows it at once). */
export function FadeUp({ style }: { style: StyleProp<ViewStyle> }) {
  const shown = useRef(new Animated.Value(web || still ? 1 : 0)).current;
  useEffect(() => {
    if (web) return;
    const animation = Animated.timing(shown, { toValue: 1, duration: SLIDE_MS, easing: EASE, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [shown]);
  return <Animated.View style={[style, { opacity: shown }]} />;
}

/** The app's sheet, sliding up into place (the web's menus grow in instead, `menuIn`). */
export function SlideUp({ children }: { children: ReactNode }) {
  const away = useRef(new Animated.Value(still ? 0 : 1)).current;
  useEffect(() => {
    const animation = Animated.timing(away, { toValue: 0, duration: SLIDE_MS, easing: EASE, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [away]);
  const translateY = away.interpolate({ inputRange: [0, 1], outputRange: [0, SLIDE_FROM] });
  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/** Children that fade in and drop 2 px into place when they appear, such as the Inbox strip. */
export function FadeIn({ children }: { children: ReactNode }) {
  if (web) return <View style={KEYFRAMES.rowIn}>{children}</View>;
  return <>{children}</>;
}

/** Running marks below stand still: their machine is away. */
export const StillContext = createContext(false);

/**
 * The running mark: the dot inside a faint ring, with a brighter half arc turning round it once
 * every 1.4 s. Web turns it in CSS; the app turns every arc on one shared native-driver loop.
 * Under reduced motion, and on a machine that is away, the arc stands still.
 */
export function RunningArc({ color, size }: { color: string; size: number }) {
  const stands = useContext(StillContext);
  const outer = Math.round(size * runningArc.ring);
  const dot = Math.max(2, Math.round(size * runningArc.dot));
  const ring = {
    position: "absolute" as const,
    width: outer,
    height: outer,
    borderRadius: outer / 2,
    borderWidth: runningArc.stroke,
  };
  const arc = { ...ring, borderColor: "transparent", borderTopColor: color, borderRightColor: color };
  return (
    <View
      accessibilityLabel="Running"
      style={{ width: outer, height: outer, alignItems: "center", justifyContent: "center" }}
    >
      <View style={{ ...ring, borderColor: color, opacity: runningArc.track }} />
      {stands ? <View style={arc} /> : web ? <View style={[arc, KEYFRAMES.turn]} /> : <NativeArc style={arc} />}
      <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
    </View>
  );
}

/** One loop for every native arc, so they turn in phase on one timer. */
const turn = new Animated.Value(0);
const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
let turnUsers = 0;
let turnLoop: Animated.CompositeAnimation | null = null;

function NativeArc({ style }: { style: object }) {
  useEffect(() => {
    if (still) return;
    turnUsers += 1;
    if (!turnLoop) {
      turn.setValue(0);
      turnLoop = Animated.loop(
        Animated.timing(turn, {
          toValue: 1,
          duration: runningArc.turnMs,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
      turnLoop.start();
    }
    return () => {
      turnUsers -= 1;
      if (turnUsers === 0 && turnLoop) {
        turnLoop.stop();
        turnLoop = null;
      }
    };
  }, []);
  return <Animated.View style={[style, still ? null : { transform: [{ rotate }] }]} />;
}
