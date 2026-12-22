import type {
  PluginHookContext,
  PluginHookPayload,
  PluginHooks,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import { layoutSettings } from "./shared/preferences";
import { layoutChanged, pendingPermissions, syncLabels } from "./shared/rpc";
import { createSidebarTools } from "./server/agent-tools";
import { createLabelEngine } from "./server/labels";
import { WaitingAgents } from "./server/waiting";

/** Stores the shared layout on this host and keeps its workspace labels in line with the rules. */
export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(layoutSettings);
  const engine = createLabelEngine({
    settings: async () => {
      const state = await settings.read();
      return state.status === "ready"
        ? { rules: state.values.labelRules, flags: state.values.autoLabels }
        : null;
    },
    onError: (error) => console.error("better-sidebar labels:", error),
  });

  server.handle(syncLabels, ({ clean }, { paseo }) => {
    engine.request(paseo, clean);
    return { ok: true };
  });

  // Permission requests open longer than the settle delay, by agent id; known only from requests
  // made while this runs. Prompts another plugin answers at once never reach the sidebar.
  const watchers = new Set<(event: { agents: string[] }) => Promise<void>>();
  const tell = (push: (event: { agents: string[] }) => Promise<void>) =>
    void push({ agents: waiting.shown() }).catch(() => watchers.delete(push));
  const waiting = new WaitingAgents(() => {
    for (const push of watchers) tell(push);
  });
  server.handle(pendingPermissions, (_input, { push, signal }) => {
    watchers.add(push);
    signal.addEventListener("abort", () => watchers.delete(push), { once: true });
    tell(push);
  });
  const track: Partial<Record<keyof PluginHooks, (payload: never) => void>> = {
    "agent.permission.before": ({ agent, request }: PluginHookPayload<"agent.permission.before">) =>
      waiting.request(agent.id, request.id),
    "agent.permission.after": ({ agent, requestId }: PluginHookPayload<"agent.permission.after">) =>
      waiting.settle(agent.id, requestId),
    "agent.turn.after": ({ agent }: PluginHookPayload<"agent.turn.after">) =>
      waiting.settle(agent.id, null),
    "agent.close.after": ({ agent }: PluginHookPayload<"agent.close.after">) =>
      waiting.settle(agent.id, null),
    "agent.archive.after": ({ agent }: PluginHookPayload<"agent.archive.after">) =>
      waiting.settle(agent.id, null),
  };

  const watch = <Name extends keyof PluginHooks>(name: Name) =>
    server.addHook(name, (async (payload: never, context: PluginHookContext) => {
      track[name]?.(payload);
      engine.touch(context.paseo);
    }) as never);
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

  // Agent tools reach every chat opened on this host; each checks the Agents switches when called.
  const tools = createSidebarTools({ settings, onWrite });
  removers.push(
    server.addHook("agent.open.before", async ({ request }) =>
      request.purpose === "history" ? undefined : { ...request, tools: [...request.tools, ...tools] },
    ),
  );

  return () => {
    for (const remove of removers) remove();
    void unsubscribe();
    engine.stop();
    waiting.stop();
  };
}
