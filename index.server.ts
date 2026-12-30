import type {
  PluginHookContext,
  PluginHooks,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import { layoutSettings } from "./shared/preferences";
import { layoutChanged, syncLabels } from "./shared/rpc";
import { createSidebarTools, offeredTools } from "./server/agent-tools";
import { createLabelEngine, type PaseoApi } from "./server/labels";

/** Stores the shared layout on this host and keeps its workspace labels in line with the rules. */
export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(layoutSettings);
  // Undefined before Paseo 0.23.
  const own = server.paseo as PaseoApi | undefined;
  const engine = createLabelEngine({
    own,
    settings: async () => {
      const state = await settings.read();
      return state.status === "ready"
        ? { rules: state.values.labelRules, flags: state.values.autoLabels }
        : null;
    },
    onError: (error) => console.error("better-sidebar labels:", error),
  });

  // No pass at the start: chats not opened since Paseo started count as closed, so it would take their labels off.

  server.handle(syncLabels, ({ clean }, { paseo }) => {
    engine.request(paseo, clean);
    return { ok: true };
  });

  // They only watch: "agent.permission.before" holds up the approval card on Paseo 0.23, so it returns at once and decides nothing.
  const watch = (name: keyof PluginHooks) =>
    server.addHook(name, (async (_payload: never, context: PluginHookContext) => engine.touch(context.paseo)) as never);
  const removers = [
    watch("agent.create.after"),
    watch("agent.close.after"),
    watch("agent.archive.after"),
    watch("agent.turn.before"),
    watch("agent.turn.after"),
    watch("agent.permission.before"),
    watch("agent.permission.after"),
    watch("workspace.create.after"),
    watch("workspace.archive.after"),
  ];
  // Open sidebars on every device, told to re-read this machine's layout after it changed: once
  // on subscribe (so a device that was away catches up), then after each write.
  const listeners = new Set<(event: { at: number }) => Promise<void>>();
  const announce = (push: (event: { at: number }) => Promise<void>) =>
    void push({ at: Date.now() }).catch(() => listeners.delete(push));
  server.handle(layoutChanged, (_input, { push, signal }) => {
    listeners.add(push);
    signal.addEventListener("abort", () => listeners.delete(push), { once: true });
    announce(push);
  });
  const onWrite = () => {
    for (const push of listeners) announce(push);
    const api = engine.api;
    if (api) engine.request(api, false);
  };
  // A save through Paseo's own settings call.
  const unsubscribe = settings.subscribe(onWrite);

  // Agent tools reach every chat opened on this host; with the switches on at the time; each checks
  // them again when called, for chats already open.
  const tools = createSidebarTools({ settings, onWrite });
  removers.push(
    server.addHook("agent.open.before", async ({ request }) => {
      if (request.purpose === "history") return undefined;
      const state = await settings.read();
      const offered = state.status === "ready" ? offeredTools(tools, state.values) : [];
      return offered.length > 0 ? { ...request, tools: [...request.tools, ...offered] } : undefined;
    }),
  );

  return () => {
    for (const remove of removers) remove();
    void unsubscribe();
    engine.stop();
  };
}
