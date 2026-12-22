import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { machineComparer } from "../client/order";

const labels: Record<string, string> = { a: "Workstation", b: "Laptop", c: "Build box" };
const hosts = {
  label: (id: string) => labels[id],
  // Built-in: this device (c) first, then by name.
  compare: (x: string, y: string) => (x === "c" ? -1 : y === "c" ? 1 : labels[x].localeCompare(labels[y])),
};
const sorted = (order: "manual" | "name" | "recent", recency = new Map<string, number>()) =>
  ["a", "b", "c"].sort(machineComparer(order, hosts, recency));

describe("machine order", () => {
  it("keeps the built-in order for Manual", () => {
    assert.deepEqual(sorted("manual"), ["c", "b", "a"]);
  });

  it("sorts by name alone for Name", () => {
    assert.deepEqual(sorted("name"), ["c", "b", "a"].sort((x, y) => labels[x].localeCompare(labels[y])));
  });

  it("puts the latest activity first for Recent, machines without any last", () => {
    assert.deepEqual(sorted("recent", new Map([["a", 0], ["b", 4]])), ["a", "b", "c"]);
  });
});
