// Checks that an installed Paseo web bundle still has what client/host-runtime.ts uses for Mark as
// read and Mark as unread, project Rename and Remove, and the top area client/nav-resize.tsx resizes. Run after a Paseo update:
//   node tests/host-runtime-check.mjs <path to the largest web-ui/_expo/static/js/web/index-*.js>
// Exits 1 and names what is missing when the route has gone.
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("usage: node tests/host-runtime-check.mjs <index-*.js>");
  process.exit(2);
}
const bundle = readFileSync(file, "utf8");
// Method bodies hold nested braces, so those patterns allow a bounded stretch of any text; navScroll stays inside its own
// style object but may hold one level of nested objects.
const needs = {
  "the store's global": /"__paseoHostRuntimeStore"/,
  "store.getClient(serverId)": /getClient\((\w+)\)\{return this\.controllers\.get\(\1\)/,
  "client.markWorkspaceUnread": /async markWorkspaceUnread\(/,
  "client.clearWorkspaceAttention(one id)": /async clearWorkspaceAttention\((\w+)(?:,\w+=\{\})?\)\{[\s\S]{0,400}?workspaceId:\1,/,
  "client.clearAgentAttention": /async clearAgentAttention\(/,
  "client.renameProject": /async renameProject\(/,
  "client.removeProject": /async removeProject\(\w+,\w+\)\{[\s\S]{0,400}?"project\.remove\.request"/,
  // client/nav-resize.tsx: the top area it resizes.
  "the top area's testID sidebar-nav-scroll": /testID:"sidebar-nav-scroll"/,
  "navScroll with a maxHeight": /navScroll:\{(?:[^{}]|\{[^{}]*\})*maxHeight:/,
};
const missing = Object.entries(needs).filter(([, pattern]) => !pattern.test(bundle)).map(([name]) => name);
if (missing.length) {
  console.error(`Missing from ${file}:\n- ${missing.join("\n- ")}`);
  process.exit(1);
}
console.log(`ok: ${Object.keys(needs).length} checks passed`);
