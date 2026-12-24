import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { usePaseo, type WorkspaceRef } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { archiveWorkspace } from "./archive";
import { useSidebar } from "./context";
import { MenuCard, MenuNote } from "./controls";
import { useAskName } from "./dialogs";
import { markWorkspaceRead, readState } from "./host-runtime";
import type { Workspace } from "./model";
import { GroupPicker } from "./row-menu";
import { SpacePicker } from "./space-picker";
import { useWorkspace, useWorkspaces } from "./source";
import { useMenu, useSelectedRefs, useSelection } from "./ui-state";
import { font, radius, space, TOUCH_TARGET } from "./ui/tokens";
import { webDocument } from "./web";

/** A workspace Paseo did not archive, and its reasons. */
interface Refused {
  ref: WorkspaceRef;
  warnings: readonly string[];
}

const errorText = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/**
 * Select mode's bar: how many rows are picked, how to pick more, and what to do with them all at
 * once, on any machine. It stays until Cancel, Escape or Archive, so actions can follow each other.
 * Over the list on desktop; at the bottom with 44 px targets on touch. Archive asks first, and asks
 * again, in Paseo's words, about each workspace that would lose files or stop a running chat.
 */
export function SelectBar() {
  const { theme, palette, touch, preferences } = useSidebar();
  const paseo = usePaseo();
  const toast = useToast();
  const ask = useAskName();
  const selection = useSelection();
  const refs = useSelectedRefs();
  const groupMenu = useMenu("select:group");
  const spaceMenu = useMenu("select:space");
  const [confirm, setConfirm] = useState(false);
  const [refused, setRefused] = useState<readonly Refused[]>([]);
  const { end } = selection;
  const keys = useMemo(() => new Set(refs.map((ref) => ref.key)), [refs]);
  const unread = useWorkspaces(
    useMemo(
      () => ({ where: (workspace: Workspace) => keys.has(workspace.ref.key) && readState(workspace.status) === "unread" }),
      [keys],
    ),
  );
  useEffect(() => {
    if (!selection.selecting) setConfirm(false);
    setRefused([]);
    if (!selection.selecting || !webDocument) return;
    // Escape closes an open menu first (its own listener); only then does it leave select mode.
    const doc = webDocument as typeof webDocument & { querySelector?: (selector: string) => unknown };
    const onKey = (event: { key?: string }) => {
      if (event.key === "Escape" && !doc?.querySelector?.('[role="menu"]')) end();
    };
    webDocument.addEventListener("keydown", onKey, true);
    return () => webDocument?.removeEventListener("keydown", onKey, true);
  }, [selection.selecting, end]);
  if (!selection.selecting) return null;
  const done = (work: Promise<unknown>, message: string) =>
    work.then(() => toast.show(message)).catch((failure: unknown) => toast.error(errorText(failure)));
  const each = (action: (handle: ReturnType<typeof paseo.workspaces.ref>) => Promise<unknown>) =>
    Promise.all(refs.map((ref) => action(paseo.workspaces.ref(ref))));
  const count = (n: number) => `${n} workspace${n === 1 ? "" : "s"}`;

  const archive = async (targets: readonly WorkspaceRef[], confirmed: boolean) => {
    setConfirm(false);
    setRefused([]);
    const results = await Promise.all(
      targets.map((ref) =>
        archiveWorkspace(paseo.workspaces.ref(ref), confirmed).then(
          (warnings) => ({ ref, warnings, error: null }),
          (error: unknown) => ({ ref, warnings: [], error: errorText(error) }),
        ),
      ),
    );
    const failed = results.find((result) => result.error !== null);
    const asked = results.filter((result) => result.warnings.length > 0);
    const archived = results.filter((result) => result.error === null).length - asked.length;
    if (archived > 0) toast.show(`Archived ${count(archived)}`);
    if (failed?.error) toast.error(failed.error);
    if (asked.length > 0) setRefused(asked);
    else end();
  };

  // Mark as read, per host, through the app's own client (client/host-runtime.ts).
  const byHost = new Map<string, string[]>();
  for (const workspace of unread) byHost.set(workspace.hostId, [...(byHost.get(workspace.hostId) ?? []), workspace.id]);
  const readActions = [...byHost].flatMap(([hostId, ids]) => markWorkspaceRead(hostId, ids) ?? []);

  const button = (
    label: string,
    onPress: (event?: unknown) => void,
    options: { danger?: boolean; off?: boolean; strong?: boolean } = {},
  ) => {
    const off = options.off ?? refs.length === 0;
    return (
      <Pressable
        key={label}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={onPress}
        style={(state) => {
          const { pressed, hovered, focused } = state as { pressed: boolean; hovered?: boolean; focused?: boolean };
          return {
            minHeight: touch ? TOUCH_TARGET : 28,
            minWidth: touch ? TOUCH_TARGET : undefined,
            paddingHorizontal: space.s2,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radius.r1,
            backgroundColor: pressed || hovered || focused ? palette.hover : "transparent",
            opacity: off ? 0.45 : 1,
          };
        }}
      >
        <Text
          style={{
            ...font("label"),
            fontWeight: options.strong ? "600" : undefined,
            color: options.danger ? theme.colors.statusDanger : theme.colors.foreground,
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };
  const row = { flexDirection: "row", alignItems: "center", flexWrap: "wrap" } as const;
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Selected workspaces"
      style={{
        margin: space.s2,
        padding: space.s1,
        gap: 2,
        borderRadius: radius.r2,
        borderWidth: 1,
        borderColor: palette.borderAccent,
        backgroundColor: theme.colors.surface1,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ ...font("label"), fontWeight: "600", color: theme.colors.foreground, paddingHorizontal: space.s2, flexGrow: 1, flexShrink: 1 }}>
          {`${refs.length} selected`}
        </Text>
        {button("Cancel", end, { off: false })}
      </View>
      <Text style={{ ...font("meta"), color: theme.colors.foregroundMuted, paddingHorizontal: space.s2, paddingBottom: space.s1 }}>
        {touch ? "Tap rows to add or remove them." : "Click rows to add or remove them; Shift-click picks a range."}
      </Text>
      {refused.length > 0 ? (
        <View>
          {refused.map((entry) => (
            <RefusedLine key={entry.ref.key} entry={entry} />
          ))}
          <View style={{ ...row, justifyContent: "flex-end" }}>
            {button("Keep", end, { off: false })}
            {button("Archive anyway", () => void archive(refused.map((entry) => entry.ref), true), {
              danger: true,
              strong: true,
              off: false,
            })}
          </View>
        </View>
      ) : confirm ? (
        <View style={row}>
          <Text style={{ ...font("meta"), color: theme.colors.foregroundMuted, paddingHorizontal: space.s2, flexGrow: 1, flexShrink: 1 }}>
            {`Archive ${count(refs.length)}? Unsaved work in worktrees may be lost.`}
          </Text>
          {button("Keep", () => setConfirm(false), { off: false })}
          {button("Archive", () => void archive(refs, false), { danger: true, strong: true })}
        </View>
      ) : (
        <View style={row}>
          {button("Pin", () => void done(each((handle) => handle.setPinned(true)), `Pinned ${count(refs.length)}`))}
          {button(
            "Mark as read",
            () => void done(Promise.all(readActions.map((action) => action())), `Marked ${count(unread.length)} as read`),
            { off: readActions.length === 0 || refs.length === 0 },
          )}
          {button("Labels", () =>
            ask({
              title: `Add a label to ${count(refs.length)}`,
              action: "Add",
              placeholder: "Label",
              onSubmit: (name) => void done(each((handle) => handle.setLabel(name, { assigned: true })), `Labeled ${count(refs.length)}`),
            }),
          )}
          {preferences.values.features.groups ? button("Add to group", groupMenu.toggle) : null}
          {preferences.values.features.spaces ? button("Move to space", spaceMenu.toggle) : null}
          {button("Archive", () => setConfirm(true), { danger: true })}
        </View>
      )}
      {groupMenu.open ? (
        <MenuCard heading={<MenuNote text={`Add ${count(refs.length)} to group`} />} title={`Add ${count(refs.length)} to group`}>
          <GroupPicker
            items={refs.map((ref) => ({ kind: "workspace" as const, hostId: ref.hostId, workspaceId: ref.id }))}
            close={groupMenu.close}
          />
        </MenuCard>
      ) : null}
      {spaceMenu.open ? (
        <MenuCard heading={<MenuNote text={`Move ${count(refs.length)} to space`} />} title={`Move ${count(refs.length)} to space`}>
          <SpacePicker
            items={refs.map((ref) => ({
              item: { kind: "workspace" as const, hostId: ref.hostId, workspaceId: ref.id },
              workspace: ref,
            }))}
            close={spaceMenu.close}
          />
        </MenuCard>
      ) : null}
    </View>
  );
}

/** A workspace's name and why Paseo asks before archiving it. */
function RefusedLine({ entry }: { entry: Refused }) {
  const { theme } = useSidebar();
  const name = useWorkspace(entry.ref, (workspace) => workspace.name) ?? "Workspace";
  return (
    <Text style={{ ...font("meta"), color: theme.colors.foregroundMuted, paddingHorizontal: space.s2, paddingBottom: space.s1 }}>
      <Text style={{ color: theme.colors.foreground }}>{name}</Text>
      {`: ${entry.warnings.join(" ")}`}
    </Text>
  );
}
