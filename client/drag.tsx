import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  TouchSensor,
  useDndMonitor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  View,
  type GestureResponderEvent,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import type { GroupRef } from "../shared/preferences";
import { useSidebar } from "./context";
import { inside, landingOffset, nearestItem, slideOffsets, type Rect } from "./drag-over";
import { useGroupActions } from "./group-actions";
import { placeBefore, sortedDrop } from "./order";
import { useOrderActions, type ListSlot } from "./order-actions";
import { duration, easing, easingPoints, radius, ink } from "./ui/tokens";
import { prefersReducedMotion } from "./web";

/**
 * Drag ordering, like Paseo's own sidebar: a mouse drags after a short move, a finger after a
 * short hold (stock's numbers in DRAG). On web this is dnd-kit; in the native app (no DOM) it is
 * react-native's PanResponder and Animated (`NativeItem`). Both drop through `useDrop`. A `DragList` holds
 * the items of one list, a `DragItem` is one of them (a project or group moves with everything
 * under it), and the item's header spreads `useDragHandle()` to become the grip. While dragging,
 * the other items of the list slide out of the way and the dragged one lifts and follows the
 * pointer. Projects, workspaces and chats can also drop onto a group: its header or anywhere in it
 * (`GroupDropZone`).
 */

type DragKind = "machine" | "group" | "project" | "workspace" | "chat";

interface ItemData {
  type: "item";
  listId: string;
  itemKey: string;
  slot: ListSlot;
  moveRefs?: readonly GroupRef[];
  /** The group it sits in, also when that is through its project. */
  within: string | null;
}

interface GroupData {
  type: "group";
  groupId: string;
  /** The header, or everything in the group. */
  part: GroupPart;
}

type GroupPart = "header" | "all";

const itemData = (data: unknown) =>
  (data as { type?: string } | undefined)?.type === "item" ? (data as ItemData) : null;
const groupData = (data: unknown) =>
  (data as { type?: string } | undefined)?.type === "group" ? (data as GroupData) : null;

/**
 * Whether the item can drop there: never into its own group. A project's workspace may still go
 * onto the header of its project's group (it then sits in the group itself), but over the rest of
 * that group it is only moving within its project.
 */
const accepts = (group: Omit<GroupData, "type">, item: ItemData) =>
  item.moveRefs !== undefined &&
  group.groupId !== item.slot.groupId &&
  (group.part === "header" || group.groupId !== item.within);

/** Stock 0.18.2's numbers: a mouse drags after 6 px; a finger after a 180 ms hold within 8 px. */
const DRAG = { movementDistance: 6, touchHoldDelayMs: 180, touchHoldTolerance: 8 } as const;

/** Fingers go to the TouchSensor (a hold first); this one is for mouse and pen. */
class DeskPointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: (...args: Parameters<(typeof PointerSensor.activators)[0]["handler"]>) =>
        (args[0].nativeEvent as { pointerType?: string }).pointerType !== "touch" &&
        PointerSensor.activators[0].handler(...args),
    },
  ];
}

/**
 * Enter and Space open rows, so a keyboard drag starts with Alt+Enter or Alt+Space. Rows stop
 * those keys from bubbling, hence the capture phase; and the row lets go of focus so the drag's
 * own keys reach the document (dnd-kit gives focus back on drop).
 */
class AltKeyboardSensor extends KeyboardSensor {
  static activators = [
    {
      eventName: "onKeyDownCapture" as const,
      handler: (...args: Parameters<(typeof KeyboardSensor.activators)[0]["handler"]>) => {
        const [event] = args;
        if (!event.nativeEvent.altKey || !KeyboardSensor.activators[0].handler(...args))
          return false;
        event.stopPropagation();
        (event.target as { blur?: () => void }).blur?.();
        return true;
      },
    },
  ];
}

/**
 * Over a group that takes the item (`accepts`); otherwise the nearest item of its own list.
 * Lists nest, so other lists never count.
 */
const collide: CollisionDetection = (args) => {
  const active = itemData(args.active.data.current);
  if (!active) return [];
  if (active.moveRefs && args.pointerCoordinates) {
    const groups = args.droppableContainers.filter((container) => {
      const group = groupData(container.data.current);
      return group !== null && accepts(group, active);
    });
    const hit = pointerWithin({ ...args, droppableContainers: groups });
    if (hit.length > 0) return hit;
  }
  const same = args.droppableContainers.filter(
    (container) => itemData(container.data.current)?.listId === active.listId,
  );
  return closestCenter({ ...args, droppableContainers: same });
};

/** Arrow keys step through the dragged item's own list only. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const listId = itemData(args.context.active?.data.current)?.listId;
  const enabled = args.context.droppableContainers
    .getEnabled()
    .filter((container) => itemData(container.data.current)?.listId === listId);
  const containers = Object.assign(new Map(enabled.map((container) => [container.id, container])), {
    getEnabled: () => enabled,
  });
  return sortableKeyboardCoordinates(event, {
    ...args,
    context: { ...args.context, droppableContainers: containers as never },
  });
};

/** Spoken during a drag; dnd-kit's own lines would read out internal ids. */
const ACCESSIBILITY = {
  announcements: {
    onDragStart: () => "Picked up.",
    onDragOver: () => undefined,
    onDragEnd: ({ over }: { over: unknown }) => (over ? "Dropped." : "Dropped where it was."),
    onDragCancel: () => "Canceled.",
  },
  screenReaderInstructions: {
    draggable:
      "To pick up an item, press Alt+Enter. Use the arrow keys to move it, Enter to drop it, or Escape to cancel.",
  },
};

const EnabledContext = createContext(false);
const web = Platform.OS === "web";

/**
 * Drag for the sidebar. `onActive` hears when a native drag holds a row, so the list can stop
 * scrolling under the finger.
 */
export function DragProvider({
  enabled,
  onActive,
  children,
}: {
  enabled: boolean;
  onActive?: (active: boolean) => void;
  children: ReactNode;
}) {
  return (
    <EnabledContext.Provider value={enabled}>
      {!enabled ? (
        children
      ) : web ? (
        <DragContext>{children}</DragContext>
      ) : (
        <NativeDragContext onActive={onActive}>{children}</NativeDragContext>
      )}
    </EnabledContext.Provider>
  );
}

// A short move or hold first, so a press still opens or folds the row.
const POINTER_OPTIONS = { activationConstraint: { distance: DRAG.movementDistance } };
const TOUCH_OPTIONS = {
  activationConstraint: { delay: DRAG.touchHoldDelayMs, tolerance: DRAG.touchHoldTolerance },
};
const KEYBOARD_OPTIONS = { coordinateGetter: keyboardCoordinates };

type Over = { group: string } | { item: ItemData } | null;

/** One drop rule for every input: into a group (not its own), or before or after an item of its own list. */
function useDrop() {
  const { preferences } = useSidebar();
  const orderActions = useOrderActions(preferences);
  const groupActions = useGroupActions(preferences);
  return useCallback(
    (item: ItemData, over: Over) => {
      if (!over) return;
      if ("group" in over) {
        if (item.moveRefs && over.group !== item.slot.groupId) groupActions.moveTo(item.moveRefs, over.group);
        return;
      }
      const target = over.item;
      if (target.listId !== item.listId) return;
      const drop = sortedDrop(item.slot.keys, item.itemKey, target.itemKey);
      if (drop)
        orderActions.reorder(item.slot, placeBefore(item.slot.keys, item.itemKey, drop.before), item.itemKey);
    },
    [orderActions, groupActions],
  );
}

function DragContext({ children }: { children: ReactNode }) {
  const drop = useDrop();
  // Options are constants: new ones would give every row new drag listeners on each render.
  const sensors = useSensors(
    useSensor(DeskPointerSensor, POINTER_OPTIONS),
    useSensor(TouchSensor, TOUCH_OPTIONS),
    useSensor(AltKeyboardSensor, KEYBOARD_OPTIONS),
  );
  const onDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      const item = itemData(active.data.current);
      if (!item || !over) return;
      const group = groupData(over.data.current);
      const target = itemData(over.data.current);
      drop(item, group ? { group: group.groupId } : target ? { item: target } : null);
    },
    [drop],
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      onDragEnd={onDragEnd}
      accessibility={ACCESSIBILITY}
    >
      {children}
    </DndContext>
  );
}

interface ListApi {
  id: string;
  slot: ListSlot;
}

const ListContext = createContext<ListApi | null>(null);

interface ItemApi {
  handle: ViewProps;
}

const ItemContext = createContext<ItemApi | null>(null);

/** Nothing in it grips the item around it, such as a heading that must not drag its machine. */
export function NoGrip({ children }: { children: ReactNode }) {
  return <ItemContext.Provider value={null}>{children}</ItemContext.Provider>;
}

/** The group the rows below sit in. */
const WithinContext = createContext<string | null>(null);

/** Ids are per list: one workspace can show in Pinned and in its project. */
const sortableId = (listId: string, key: string) => `${listId}\u0000${key}`;

export function DragList({
  listKey,
  keys,
  groupId,
  hoisted,
  children,
}: {
  listKey: string;
  /** The items on screen, in their order there. */
  keys: readonly string[];
  groupId?: string;
  /** The open row, when it is drawn first although its place is further down. */
  hoisted?: string;
  children: ReactNode;
}) {
  const enabled = useContext(EnabledContext);
  const id = useId();
  const joined = keys.join("\u0000");
  const slot = useMemo<ListSlot>(
    () => ({ listKey, keys: joined === "" ? [] : joined.split("\u0000"), groupId, hoisted }),
    [listKey, joined, groupId, hoisted],
  );
  const list = useMemo(() => ({ id, slot }), [id, slot]);
  const items = useMemo(() => slot.keys.map((key) => sortableId(id, key)), [id, slot]);
  return (
    <ListContext.Provider value={list}>
      {!enabled ? (
        <View>{children}</View>
      ) : web ? (
        <View>
          <SortableContext id={id} items={items} strategy={verticalListSortingStrategy}>
            {children}
          </SortableContext>
        </View>
      ) : (
        <NativeList>{children}</NativeList>
      )}
    </ListContext.Provider>
  );
}

interface ItemProps {
  itemKey: string;
  kind: DragKind;
  /** Set for projects, workspaces and chats, which can also drop onto a group. */
  moveRefs?: readonly GroupRef[];
  children: ReactNode;
}

export function DragItem(props: ItemProps) {
  const list = useContext(ListContext);
  const enabled = useContext(EnabledContext);
  if (enabled && list) return web ? <SortableItem {...props} list={list} /> : <NativeItem {...props} list={list} />;
  return <PlainItem {...props} list={list} />;
}

const NO_HANDLE: ViewProps = {};

function PlainItem({ children }: ItemProps & { list: ListApi | null }) {
  return <View>{children}</View>;
}

/**
 * Rows sliding aside for a dragged one: on-screen movement, so the strong ease-in-out, 220 ms.
 * Under reduced motion they move without sliding.
 */
const SLIDE = prefersReducedMotion() ? null : { duration: duration.enter, easing: easing.inOut };

/** A dnd-kit sortable. Web only: it renders a DOM element so transforms go straight to CSS. */
function SortableItem({ itemKey, moveRefs, list, children }: ItemProps & { list: ListApi }) {
  const { palette } = useSidebar();
  const within = useContext(WithinContext);
  const data = useMemo<ItemData>(
    () => ({ type: "item", listId: list.id, itemKey, slot: list.slot, moveRefs, within }),
    [list, itemKey, moveRefs, within],
  );
  const id = sortableId(list.id, itemKey);
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id,
    data: data as never,
    transition: SLIDE,
  });
  // Over a group header the sortable drops its transform; the item still follows the pointer.
  const [delta, setDelta] = useState<{ x: number; y: number } | null>(null);
  const monitor = useMemo(
    () => ({
      onDragMove: (event: DragMoveEvent) => {
        if (event.active.id === id) setDelta(event.delta);
      },
      onDragEnd: () => setDelta(null),
      onDragCancel: () => setDelta(null),
    }),
    [id],
  );
  useDndMonitor(monitor);
  const handle = useMemo(() => (listeners ?? {}) as ViewProps, [listeners]);
  const item = useMemo<ItemApi>(() => ({ handle }), [handle]);
  // Only the move: a block's height changes as others pass it, and it must not stretch.
  const move = CSS.Translate.toString(
    transform ?? (isDragging && delta ? { ...delta, scaleX: 1, scaleY: 1 } : null),
  );
  return (
    <ItemContext.Provider value={item}>
      <div
        ref={setNodeRef}
        style={{
          // As a react-native-web View lays out, so the rows inside do not change.
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          minWidth: 0,
          position: "relative",
          zIndex: isDragging ? 10 : undefined,
          transform: isDragging ? `${move ?? ""} scale(1.02)`.trim() : move,
          transition: isDragging ? undefined : transition,
          cursor: isDragging ? "grabbing" : undefined,
          // Lifted: solid, so the rows it passes over do not show through.
          backgroundColor: isDragging ? palette.backdrop : undefined,
          borderRadius: isDragging ? 8 : undefined,
          boxShadow: isDragging ? `0 6px 16px ${ink.shadowSoft}` : undefined,
        }}
      >
        {children}
      </div>
    </ItemContext.Provider>
  );
}

/** Pointer and key handlers to spread on the part of an item that grips it; empty where nothing drags. */
export function useDragHandle(): ViewProps {
  return useContext(ItemContext)?.handle ?? NO_HANDLE;
}

/**
 * A group that projects, workspaces and chats can drop onto: `part` says whether this is its
 * header or everything in it. It takes the theme's selected fill while a dragged item is over it.
 */
export function GroupDropZone({ part, ...props }: ZoneProps) {
  const enabled = useContext(EnabledContext);
  const zone = !enabled ? (
    <View style={props.style}>{props.children}</View>
  ) : web ? (
    <DroppableGroup part={part} {...props} />
  ) : (
    <NativeGroupZone part={part} {...props} />
  );
  return part === "all" ? <WithinContext.Provider value={props.groupId}>{zone}</WithinContext.Provider> : zone;
}

interface ZoneProps {
  groupId: string;
  part: GroupPart;
  style?: ViewStyle;
  children: ReactNode;
}

function DroppableGroup({ groupId, part, style, children }: ZoneProps) {
  const { palette } = useSidebar();
  const id = useId();
  const data = useMemo<GroupData>(() => ({ type: "group", groupId, part }), [groupId, part]);
  const { setNodeRef, isOver } = useDroppable({ id: `group\u0000${id}`, data: data as never });
  return (
    <View
      ref={setNodeRef as never}
      style={[style, isOver ? { backgroundColor: palette.selected, borderRadius: radius.r2 } : null]}
    >
      {children}
    </View>
  );
}

// ——— Native (the phone and tablet apps): no DOM, so no dnd-kit. ———

type Measurable = RefObject<View | null>;

type SetAbove = (above: boolean) => void;
/** Where the finger is: how far down from where it started, and in the window. */
interface Point {
  dy: number;
  y: number;
}
/** A row on screen; `offset` is how far it is from its place, held or slid aside. */
interface NativeRow {
  ref: Measurable;
  offset: Animated.Value;
}
interface NativeZone extends Omit<GroupData, "type"> {
  ref: Measurable;
  setOver(over: boolean): void;
}

interface NativeDrag {
  row(listId: string, itemKey: string, row: NativeRow): () => void;
  zone(zone: NativeZone): () => void;
  /** Rows nest and a touch reaches all of them, the innermost first: only that one may pick up. */
  claim(touch: object): boolean;
  /** What that row sits in draws above its neighbors while the row is held, or they would cover it. */
  around(touch: object, setAbove: SetAbove): void;
  /** The row is picked up, still in its place. */
  hold(item: ItemData): void;
  move(at: Point): void;
  /** Drops it where the finger let go or, with null, puts it back; `rest` once it lies still. */
  letGo(at: Point | null, rest: () => void): void;
  /** The list shows its new order: every row is in its place again. */
  landed(listId: string): boolean;
}

const NativeContext = createContext<NativeDrag | null>(null);

const measureRef = (ref: Measurable) =>
  new Promise<Rect | null>((resolve) => {
    const node = ref.current;
    if (!node) return resolve(null);
    node.measureInWindow((_x, y, _width, height) => resolve({ y, height }));
  });

const EASE = Easing.bezier(...easingPoints.inOut);
const SETTLE_MS = 160;
/** A drop whose list doesn't redraw (nothing changed) puts the rows back after this long. */
const LANDED_MS = 400;

const slideTo = (offset: Animated.Value, toValue: number, ms: number, done?: () => void) => {
  if (SLIDE) Animated.timing(offset, { toValue, duration: ms, easing: EASE, useNativeDriver: true }).start(done);
  else {
    offset.setValue(toValue);
    done?.();
  }
};

interface NativeSession {
  item: ItemData;
  /** Null until measured, a frame or two after the pick-up. */
  rects: Map<string, Rect> | null;
  zones: { zone: NativeZone; rect: Rect }[];
  at: Point | null;
  over: NativeZone | string;
  lower(): void;
}

function NativeDragContext({
  onActive,
  children,
}: {
  onActive?: (active: boolean) => void;
  children: ReactNode;
}) {
  const drop = useDrop();
  const latest = useRef({ drop, onActive });
  latest.current = { drop, onActive };
  const [value] = useState(() => nativeDrag(latest));
  return <NativeContext.Provider value={value}>{children}</NativeContext.Provider>;
}

function nativeDrag(
  latest: RefObject<{ drop: ReturnType<typeof useDrop>; onActive?: (active: boolean) => void }>,
): NativeDrag {
  const lists = new Map<string, Map<string, NativeRow>>();
  const zones = new Set<NativeZone>();
  let touch: object | null = null;
  let parents: SetAbove[] = [];
  let session: NativeSession | null = null;
  let landing: { listId: string; timer: ReturnType<typeof setTimeout> } | null = null;

  const rowsOf = (listId: string) => lists.get(listId) ?? new Map<string, NativeRow>();
  /** The rows slide to open the gap at `over`; back to their places when it is none of them. */
  const slide = (now: NativeSession, over: string | null) => {
    const { itemKey, listId } = now.item;
    const offsets = slideOffsets(now.rects ?? new Map(), itemKey, over ?? itemKey);
    for (const [key, row] of rowsOf(listId))
      if (key !== itemKey) slideTo(row.offset, offsets.get(key) ?? 0, duration.enter);
  };
  const look = () => {
    const now = session;
    if (!now?.rects || !now.at) return;
    const { dy, y } = now.at;
    const zone = now.zones.find(({ rect }) => inside(rect, y))?.zone;
    const over = zone ?? nearestItem(now.rects, now.item.itemKey, dy);
    if (over === now.over) return;
    if (typeof now.over !== "string") now.over.setOver(false);
    if (typeof over !== "string") over.setOver(true);
    now.over = over;
    slide(now, typeof over === "string" ? over : null);
  };
  return {
    row: (listId, itemKey, row) => {
      const list = rowsOf(listId);
      lists.set(listId, list.set(itemKey, row));
      return () => {
        if (list.get(itemKey) === row) list.delete(itemKey);
        if (list.size === 0) lists.delete(listId);
      };
    },
    zone: (zone) => {
      zones.add(zone);
      return () => void zones.delete(zone);
    },
    claim: (next) => {
      if (touch === next) return false;
      touch = next;
      parents = [];
      return true;
    },
    around: (same, setAbove) => {
      if (touch === same) parents.push(setAbove);
    },
    hold: (item) => {
      const now: NativeSession = { item, rects: null, zones: [], at: null, over: item.itemKey, lower: () => undefined };
      session = now;
      latest.current.onActive?.(true);
      const raised = parents;
      for (const setAbove of raised) setAbove(true);
      now.lower = () => {
        for (const setAbove of raised) setAbove(false);
      };
      const rows = [...rowsOf(item.listId)].filter(([key]) => item.slot.keys.includes(key));
      const open = [...zones].filter((zone) => accepts(zone, item));
      void Promise.all([
        Promise.all(rows.map(([, row]) => measureRef(row.ref))),
        Promise.all(open.map((zone) => measureRef(zone.ref))),
      ]).then(([rowRects, zoneRects]) => {
        now.rects = new Map(rows.flatMap(([key], index) => {
          const rect = rowRects[index];
          return rect ? [[key, rect] as const] : [];
        }));
        now.zones = open.flatMap((zone, index) => {
          const rect = zoneRects[index];
          return rect ? [{ zone, rect }] : [];
        });
        look();
      });
    },
    move: (at) => {
      if (!session) return;
      session.at = at;
      look();
    },
    letGo: (at, done) => {
      const now = session;
      session = null;
      latest.current.onActive?.(false);
      if (!now) return done();
      const rest = () => {
        now.lower();
        done();
      };
      const { item, over, rects } = now;
      const own = rowsOf(item.listId).get(item.itemKey);
      if (typeof over !== "string") over.setOver(false);
      if (at && typeof over !== "string") latest.current.drop(item, { group: over.groupId });
      if (!own) return rest();
      if (!at || !rects || typeof over !== "string" || over === item.itemKey) {
        slide(now, null);
        return slideTo(own.offset, 0, SETTLE_MS, rest);
      }
      // It comes to rest in the gap, and only then the list takes the new order (`landed`).
      slideTo(own.offset, landingOffset(rects, item.itemKey, over), SETTLE_MS, () => {
        rest();
        const back = () => {
          landing = null;
          for (const [, row] of rowsOf(item.listId)) slideTo(row.offset, 0, SETTLE_MS);
        };
        landing = { listId: item.listId, timer: setTimeout(back, LANDED_MS) };
        latest.current.drop(item, { item: { ...item, itemKey: over } });
      });
    },
    landed: (listId) => {
      if (landing?.listId !== listId) return false;
      const { timer } = landing;
      clearTimeout(timer);
      // The list's other rows hear of the new order in this same pass; the next pass is another one.
      queueMicrotask(() => {
        if (landing?.timer === timer) landing = null;
      });
      return true;
    },
  };
}

function NativeList({ children }: { children: ReactNode }) {
  const drag = useContext(NativeContext);
  const [above, setAbove] = useState(false);
  return (
    <View
      onTouchStart={(event) => drag?.around(event.nativeEvent, setAbove)}
      style={above ? { zIndex: 10 } : null}
    >
      {children}
    </View>
  );
}

/** Hold, then drag: the row lifts (as on desktop) and follows the finger; release drops it. */
function NativeItem({ itemKey, moveRefs, list, children }: ItemProps & { list: ListApi }) {
  const drag = useContext(NativeContext);
  const within = useContext(WithinContext);
  const { palette } = useSidebar();
  const ref = useRef<View>(null);
  const lift = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(0)).current;
  const [held, setHeld] = useState(false);
  const [above, setAbove] = useState(false);
  const phase = useRef<"idle" | "armed" | "dragging">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const data = useRef<ItemData>({ type: "item", listId: list.id, itemKey, slot: list.slot, moveRefs, within });
  data.current = { type: "item", listId: list.id, itemKey, slot: list.slot, moveRefs, within };
  useEffect(() => drag?.row(list.id, itemKey, { ref, offset }), [drag, list.id, itemKey, offset]);
  // The new order is laid out: what it slid by is now its place.
  useLayoutEffect(() => {
    if (drag?.landed(list.id)) offset.setValue(0);
  }, [drag, list, offset]);

  const letGo = useCallback(
    (at: Point | null) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (phase.current === "idle") return;
      phase.current = "idle";
      const rest = () => {
        Animated.timing(lift, { toValue: 0, duration: 120, useNativeDriver: true }).start();
        setHeld(false);
      };
      drag?.letGo(at, rest);
    },
    [drag, lift],
  );
  const responder = useMemo(
    () =>
      PanResponder.create({
        // Only after the hold: before it, the list scrolls and the row's press works as usual.
        onMoveShouldSetPanResponderCapture: () => phase.current === "armed",
        onPanResponderGrant: () => {
          phase.current = "dragging";
        },
        onPanResponderMove: (_event, gesture) => {
          offset.setValue(gesture.dy);
          drag?.move({ dy: gesture.dy, y: gesture.moveY });
        },
        onPanResponderRelease: (_event, gesture) => letGo({ dy: gesture.dy, y: gesture.moveY }),
        onPanResponderTerminate: () => letGo(null),
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [drag, offset, letGo],
  );
  const point = (event: GestureResponderEvent) => ({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  // Lifted without a drag: put it down. A drag ends through the responder.
  const touchEnd = () => {
    if (phase.current !== "dragging") letGo(null);
  };
  return (
    <Animated.View
      ref={ref}
      {...responder.panHandlers}
      onTouchStart={(event) => {
        if (phase.current !== "idle" || !drag) return;
        if (!drag.claim(event.nativeEvent)) return drag.around(event.nativeEvent, setAbove);
        start.current = point(event);
        timer.current = setTimeout(() => {
          timer.current = null;
          phase.current = "armed";
          setHeld(true);
          drag.hold(data.current);
          Animated.timing(lift, { toValue: 1, duration: 120, useNativeDriver: true }).start();
        }, DRAG.touchHoldDelayMs);
      }}
      onTouchMove={(event) => {
        if (!timer.current) return;
        const now = point(event);
        if (Math.hypot(now.x - start.current.x, now.y - start.current.y) > DRAG.touchHoldTolerance) {
          clearTimeout(timer.current);
          timer.current = null;
        }
      }}
      onTouchEnd={touchEnd}
      onTouchCancel={touchEnd}
      style={[
        {
          zIndex: held || above ? 10 : undefined,
          transform: [
            { translateY: offset },
            { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) },
          ],
        },
        held
          ? {
              backgroundColor: palette.backdrop,
              borderRadius: radius.r2,
              shadowColor: ink.shadow,
              shadowOpacity: 0.16,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
            }
          : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** A group a native drag can drop onto. */
function NativeGroupZone({ groupId, part, style, children }: ZoneProps) {
  const drag = useContext(NativeContext);
  const { palette } = useSidebar();
  const ref = useRef<View>(null);
  const [over, setOver] = useState(false);
  useEffect(() => drag?.zone({ groupId, part, ref, setOver }), [drag, groupId, part]);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[style, over ? { backgroundColor: palette.selected, borderRadius: radius.r2 } : null]}
    >
      {children}
    </View>
  );
}
