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
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Animated,
  PanResponder,
  Platform,
  View,
  type GestureResponderEvent,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import type { GroupRef } from "../shared/preferences";
import { useSidebar } from "./context";
import { useGroupActions } from "./group-actions";
import { placeBefore, sortedDrop } from "./order";
import { useOrderActions, type ListSlot } from "./order-actions";
import { duration, easing, radius, ink } from "./ui/tokens";
import { prefersReducedMotion } from "./web";

/**
 * Drag ordering, like Paseo's own sidebar: a mouse drags after a short move, a finger after a
 * short hold (stock's numbers in DRAG). On web this is dnd-kit; in the native app (no DOM) it is
 * react-native's PanResponder and Animated (`NativeItem`). Both drop through `useDrop`. A `DragList` holds
 * the items of one list, a `DragItem` is one of them (a project or group moves with everything
 * under it), and the item's header spreads `useDragHandle()` to become the grip. While dragging,
 * the other items of the list slide out of the way and the dragged one lifts and follows the
 * pointer. Projects, workspaces and chats can also drop onto a group header (`GroupDropZone`).
 */

type DragKind = "machine" | "group" | "project" | "workspace" | "chat";

interface ItemData {
  type: "item";
  listId: string;
  itemKey: string;
  slot: ListSlot;
  moveRef?: GroupRef;
}

interface GroupData {
  type: "group";
  groupId: string;
}

const itemData = (data: unknown) =>
  (data as { type?: string } | undefined)?.type === "item" ? (data as ItemData) : null;
const groupData = (data: unknown) =>
  (data as { type?: string } | undefined)?.type === "group" ? (data as GroupData) : null;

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
 * Over a group header (other than its own group) when the item can go into groups; otherwise
 * the nearest item of its own list. Lists nest, so other lists never count.
 */
const collide: CollisionDetection = (args) => {
  const active = itemData(args.active.data.current);
  if (!active) return [];
  if (active.moveRef && args.pointerCoordinates) {
    const groups = args.droppableContainers.filter((container) => {
      const group = groupData(container.data.current);
      return group !== null && group.groupId !== active.slot.groupId;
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
    onDragCancel: () => "Cancelled.",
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

/** One drop rule for every input: into a group header (not its own), or before or after an item of its own list. */
function useDrop() {
  const { preferences } = useSidebar();
  const orderActions = useOrderActions(preferences);
  const groupActions = useGroupActions(preferences);
  return useCallback(
    (item: ItemData, over: Over) => {
      if (!over) return;
      if ("group" in over) {
        if (item.moveRef && over.group !== item.slot.groupId) groupActions.moveTo([item.moveRef], over.group);
        return;
      }
      const target = over.item;
      if (target.listId !== item.listId) return;
      const drop = sortedDrop(item.slot.keys, item.itemKey, target.itemKey);
      if (drop)
        orderActions.reorder(item.slot, placeBefore(item.slot.keys, item.itemKey, drop.before));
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

/** Ids are per list: one workspace can show in Pinned and in its project. */
const sortableId = (listId: string, key: string) => `${listId}\u0000${key}`;

export function DragList({
  listKey,
  keys,
  groupId,
  partial,
  children,
}: {
  listKey: string;
  keys: readonly string[];
  groupId?: string;
  /** The list may hide items that are saved in it; see `writeOrder`. */
  partial?: boolean;
  children: ReactNode;
}) {
  const enabled = useContext(EnabledContext);
  const id = useId();
  const joined = keys.join("\u0000");
  const slot = useMemo<ListSlot>(
    () => ({ listKey, keys: joined === "" ? [] : joined.split("\u0000"), groupId, partial }),
    [listKey, joined, groupId, partial],
  );
  const list = useMemo(() => ({ id, slot }), [id, slot]);
  const items = useMemo(() => slot.keys.map((key) => sortableId(id, key)), [id, slot]);
  return (
    <ListContext.Provider value={list}>
      <View>
        {enabled && web ? (
          <SortableContext id={id} items={items} strategy={verticalListSortingStrategy}>
            {children}
          </SortableContext>
        ) : (
          children
        )}
      </View>
    </ListContext.Provider>
  );
}

interface ItemProps {
  itemKey: string;
  kind: DragKind;
  /** Set for projects, workspaces and chats, which can also drop onto a group header. */
  moveRef?: GroupRef;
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
function SortableItem({ itemKey, moveRef, list, children }: ItemProps & { list: ListApi }) {
  const { palette } = useSidebar();
  const data = useMemo<ItemData>(
    () => ({ type: "item", listId: list.id, itemKey, slot: list.slot, moveRef }),
    [list, itemKey, moveRef],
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
 * A group header that projects, workspaces and chats can drop onto. It takes the theme's
 * selected fill while a dragged item is over it.
 */
export function GroupDropZone({
  groupId,
  style,
  children,
}: {
  groupId: string;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const enabled = useContext(EnabledContext);
  if (!enabled) return <View style={style}>{children}</View>;
  if (!web)
    return (
      <NativeGroupZone groupId={groupId} style={style}>
        {children}
      </NativeGroupZone>
    );
  return (
    <DroppableGroup groupId={groupId} style={style}>
      {children}
    </DroppableGroup>
  );
}

function DroppableGroup({
  groupId,
  style,
  children,
}: {
  groupId: string;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const { palette } = useSidebar();
  const id = useId();
  const data = useMemo<GroupData>(() => ({ type: "group", groupId }), [groupId]);
  const { setNodeRef, isOver } = useDroppable({ id: `group\u0000${id}`, data: data as never });
  return (
    <View
      ref={setNodeRef as never}
      style={[style, isOver ? { backgroundColor: palette.selected } : null]}
    >
      {children}
    </View>
  );
}

// ——— Native (the phone and tablet apps): no DOM, so no dnd-kit. ———

type Rect = { y: number; height: number };
type Measurable = RefObject<View | null>;

interface NativeDrag {
  item(listId: string, itemKey: string, ref: Measurable): () => void;
  group(groupId: string, ref: Measurable): () => void;
  /** Where the list's items and the group headers are now, in window coordinates. */
  measure(listId: string): Promise<{ items: Map<string, Rect>; groups: Map<string, Rect> }>;
  setActive(active: boolean): void;
  drop: ReturnType<typeof useDrop>;
}

const NativeContext = createContext<NativeDrag | null>(null);

const measureRef = (ref: Measurable) =>
  new Promise<Rect | null>((resolve) => {
    const node = ref.current;
    if (!node) return resolve(null);
    node.measureInWindow((_x, y, _width, height) => resolve({ y, height }));
  });

function NativeDragContext({
  onActive,
  children,
}: {
  onActive?: (active: boolean) => void;
  children: ReactNode;
}) {
  const drop = useDrop();
  const items = useRef(new Map<string, Map<string, Measurable>>());
  const groups = useRef(new Map<string, Measurable>());
  const active = useRef(onActive);
  active.current = onActive;
  const value = useMemo<NativeDrag>(
    () => ({
      item: (listId, itemKey, ref) => {
        const list = items.current.get(listId) ?? new Map<string, Measurable>();
        items.current.set(listId, list.set(itemKey, ref));
        return () => void list.delete(itemKey);
      },
      group: (groupId, ref) => {
        groups.current.set(groupId, ref);
        return () => void groups.current.delete(groupId);
      },
      measure: async (listId) => {
        const measured = async (refs: Map<string, Measurable>) => {
          const entries = await Promise.all([...refs].map(async ([key, ref]) => [key, await measureRef(ref)] as const));
          return new Map(entries.filter((entry): entry is readonly [string, Rect] => entry[1] !== null));
        };
        return { items: await measured(items.current.get(listId) ?? new Map()), groups: await measured(groups.current) };
      },
      setActive: (on) => active.current?.(on),
      drop,
    }),
    [drop],
  );
  return <NativeContext.Provider value={value}>{children}</NativeContext.Provider>;
}

const inside = (rect: Rect, y: number) => y >= rect.y && y <= rect.y + rect.height;

/** Hold, then drag: the row lifts (as on desktop) and follows the finger; release drops it. */
function NativeItem({ itemKey, moveRef, list, children }: ItemProps & { list: ListApi }) {
  const drag = useContext(NativeContext);
  const { palette } = useSidebar();
  const ref = useRef<View>(null);
  const lift = useRef(new Animated.Value(0)).current;
  const offset = useRef(new Animated.Value(0)).current;
  const [held, setHeld] = useState(false);
  const armed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const rects = useRef<Awaited<ReturnType<NativeDrag["measure"]>> | null>(null);
  const data = useRef<ItemData>({ type: "item", listId: list.id, itemKey, slot: list.slot, moveRef });
  data.current = { type: "item", listId: list.id, itemKey, slot: list.slot, moveRef };
  useEffect(() => drag?.item(list.id, itemKey, ref), [drag, list.id, itemKey]);

  const settle = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!armed.current) return;
    armed.current = false;
    drag?.setActive(false);
    Animated.parallel([
      Animated.spring(offset, { toValue: 0, useNativeDriver: true }),
      Animated.timing(lift, { toValue: 0, duration: 120, useNativeDriver: true }),
    ]).start(() => setHeld(false));
  }, [drag, lift, offset]);
  const finish = useCallback(
    (y: number | null) => {
      const measured = rects.current;
      const item = data.current;
      if (drag && measured && y !== null) {
        const group = item.moveRef ? [...measured.groups].find(([, rect]) => inside(rect, y)) : undefined;
        const target = [...measured.items].find(([key, rect]) => key !== item.itemKey && inside(rect, y));
        drag.drop(
          item,
          group ? { group: group[0] } : target ? { item: { ...item, itemKey: target[0] } } : null,
        );
      }
      rects.current = null;
      settle();
    },
    [drag, settle],
  );
  const responder = useMemo(
    () =>
      PanResponder.create({
        // Only after the hold: before it, the list scrolls and the row's press works as usual.
        onMoveShouldSetPanResponderCapture: () => armed.current,
        onPanResponderGrant: () => {
          void drag?.measure(list.id).then((measured) => (rects.current = measured));
        },
        onPanResponderMove: (_event, gesture) => offset.setValue(gesture.dy),
        onPanResponderRelease: (_event, gesture) => finish(gesture.moveY),
        onPanResponderTerminate: () => finish(null),
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
      }),
    [drag, list.id, offset, finish],
  );
  const point = (event: GestureResponderEvent) => ({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  return (
    <Animated.View
      ref={ref}
      {...responder.panHandlers}
      onTouchStart={(event) => {
        start.current = point(event);
        timer.current = setTimeout(() => {
          armed.current = true;
          setHeld(true);
          drag?.setActive(true);
          Animated.timing(lift, { toValue: 1, duration: 120, useNativeDriver: true }).start();
        }, DRAG.touchHoldDelayMs);
      }}
      onTouchMove={(event) => {
        if (armed.current || !timer.current) return;
        const now = point(event);
        if (Math.hypot(now.x - start.current.x, now.y - start.current.y) > DRAG.touchHoldTolerance) {
          clearTimeout(timer.current);
          timer.current = null;
        }
      }}
      onTouchEnd={settle}
      onTouchCancel={settle}
      style={[
        {
          zIndex: held ? 10 : undefined,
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

/** A group header a native drag can drop onto. */
function NativeGroupZone({ groupId, style, children }: { groupId: string; style?: ViewStyle; children: ReactNode }) {
  const drag = useContext(NativeContext);
  const ref = useRef<View>(null);
  useEffect(() => drag?.group(groupId, ref), [drag, groupId]);
  return (
    <View ref={ref} collapsable={false} style={style}>
      {children}
    </View>
  );
}
