import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Asks this host's plugin server to bring workspace labels in line with the rules and automatic
 * labels. `clean` removes the labels the plugin set instead, and leaves hand-set ones alone.
 */
export const syncLabels = defineRpc({
  name: "labels.sync",
  input: z.object({ clean: z.boolean().default(false) }),
  output: z.object({ ok: z.boolean() }),
});

/**
 * The chats on this host waiting for a permission answer, by agent id: the whole list on
 * subscribe and after every change. Paseo's agent snapshot leaves pending permissions out, so
 * without this a chat that waits on you reads as running.
 */
export const pendingPermissions = defineSubscription({
  name: "permissions.pending",
  input: z.object({}),
  event: z.object({ agents: z.array(z.string()) }),
});

/**
 * Fires once on subscribe and whenever this machine's layout changed: from an agent tool or
 * Paseo's own settings save. The plugin writes the layout file itself (a
 * plugin server cannot save its own settings), so open sidebars re-read it on this event.
 */
export const layoutChanged = defineSubscription({
  name: "layout.changed",
  input: z.object({}),
  event: z.object({ at: z.number() }),
});
