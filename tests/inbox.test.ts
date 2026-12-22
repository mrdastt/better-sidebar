import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { InboxPin, presence, type Slot } from "../client/inbox-model";

const keyOf = (item: string) => item;
const shape = (slots: readonly Slot<string>[]) => slots.map((slot) => (slot.leaving ? `-${slot.key}` : slot.key));

describe("InboxPin", () => {
  it("sticks once the strip's top scrolls past, and tells listeners only when that flips", () => {
    const pin = new InboxPin();
    let heard = 0;
    pin.subscribe(() => heard++);
    pin.scroll(40);
    assert.equal(pin.stuck, false, "not stuck before the strip is placed");
    pin.place(30);
    assert.equal(pin.stuck, true);
    pin.scroll(80);
    pin.scroll(120);
    assert.equal(heard, 1);
    pin.scroll(30);
    assert.equal(pin.stuck, false, "the strip's top back at the top of the list");
    pin.scroll(31);
    pin.place(null);
    assert.equal(pin.stuck, false, "unstuck when the strip goes");
    assert.equal(heard, 4);
  });
});

describe("presence", () => {
  it("keeps items that left in their old place, marked leaving", () => {
    const first = presence([], ["a", "b", "c", "d"], keyOf);
    assert.deepEqual(shape(presence(first, ["a", "d", "e"], keyOf)), ["a", "-b", "-c", "d", "e"]);
    assert.deepEqual(shape(presence(first, ["c"], keyOf)), ["-a", "-b", "c", "-d"]);
  });

  it("drops nothing new and brings back an item that returns", () => {
    const leaving = presence(presence([], ["a", "b"], keyOf), ["a"], keyOf);
    assert.deepEqual(shape(presence(leaving, ["a", "b"], keyOf)), ["a", "b"]);
  });
});
