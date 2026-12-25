import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";

/** Node's own removeEventListener overlooks a plain `true` for capture, which browsers take. */
class Page extends EventTarget {
  removeEventListener(type: string, listener: (event: Event) => void, capture?: boolean) {
    super.removeEventListener(type, listener, { capture });
  }
}
const page = new Page();
(globalThis as { document?: unknown }).document = page;
const { ignoreLiftClick } = await import("../client/web");

describe("ignoreLiftClick", () => {
  /** Whether a click gets past the page to what is under it. */
  const click = () => {
    const event = new Event("click");
    let stopped = false;
    event.stopPropagation = () => void (stopped = true);
    page.dispatchEvent(event);
    return !stopped;
  };
  beforeEach(() => mock.timers.reset());

  it("drops the lift's click, and only that one", () => {
    ignoreLiftClick();
    assert.equal(click(), false);
    assert.equal(click(), true, "a click with no press before it");
  });
  it("ends by itself when the browser sends none", () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    ignoreLiftClick();
    mock.timers.tick(700);
    assert.equal(click(), true);
  });
  it("ends with the next press", () => {
    ignoreLiftClick();
    page.dispatchEvent(new Event("pointerdown"));
    assert.equal(click(), true);
  });
});
