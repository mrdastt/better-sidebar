import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  begin,
  emptyQueue,
  enqueue,
  land,
  retry,
  settle,
  shown,
  type QueueState,
} from "../client/save-queue";
import { addRule } from "../shared/group-ops";
import { layoutSettings, type LayoutValues } from "../shared/preferences";

interface Doc {
  collapsed: string[];
}
const toggle = (key: string) => (doc: Doc) => ({
  collapsed: doc.collapsed.includes(key)
    ? doc.collapsed.filter((entry) => entry !== key)
    : [...doc.collapsed, key],
});

/** A stand-in for Paseo's settings store, whose revision is made of the stored text. */
function store(initial: Doc) {
  let doc = initial;
  return {
    get doc() {
      return doc;
    },
    get revision() {
      return JSON.stringify(doc);
    },
    write(next: Doc) {
      doc = next;
    },
  };
}

/** Saves until nothing is left to save, as the view does after each change. */
function drain(settings: ReturnType<typeof store>, state: QueueState<Doc>): QueueState<Doc> {
  for (;;) {
    const started = begin(state, settings.doc, settings.revision);
    if (!started) return state;
    state = started.next;
    if (!started.doc) continue;
    settings.write(started.doc);
    state = settle(land(state, settings.revision), true, settings.revision);
  }
}

describe("save queue", () => {
  it("unfolds a stored fold when the new revision arrives before the save resolves", () => {
    const settings = store({ collapsed: ["host:a"] });
    let state: QueueState<Doc> = enqueue(emptyQueue<Doc>(), toggle("host:a"));
    assert.deepEqual(shown(state, settings.doc).collapsed, []);

    const started = begin(state, settings.doc, settings.revision);
    assert.ok(started?.doc);
    state = started.next;
    const before = settings.revision;
    // Paseo stores the document, and the view sees the new revision, first...
    settings.write(started.doc);
    state = land(state, settings.revision);
    assert.deepEqual(shown(state, settings.doc).collapsed, []);
    // ...and only then resolves the save.
    state = settle(state, true, settings.revision);
    assert.notEqual(before, settings.revision);

    assert.deepEqual(shown(state, settings.doc).collapsed, []);
    assert.equal(state.flight, null);
    assert.equal(begin(state, settings.doc, settings.revision), null);
  });

  it("also lands when the save resolves before the new revision arrives", () => {
    const settings = store({ collapsed: [] });
    let state = enqueue(emptyQueue<Doc>(), toggle("x"));
    const started = begin(state, settings.doc, settings.revision);
    assert.ok(started?.doc);
    state = settle(started.next, true, settings.revision);
    assert.deepEqual(shown(state, settings.doc).collapsed, ["x"]);
    settings.write(started.doc);
    state = land(state, settings.revision);
    assert.equal(state.flight, null);
    assert.deepEqual(shown(state, settings.doc).collapsed, ["x"]);
  });

  it("applies changes made during a save on top of it, then saves them next", () => {
    const settings = store({ collapsed: [] });
    let state = enqueue(emptyQueue<Doc>(), toggle("x"));
    const first = begin(state, settings.doc, settings.revision);
    assert.ok(first?.doc);
    state = enqueue(first.next, toggle("y"));
    assert.deepEqual(shown(state, settings.doc).collapsed, ["x", "y"]);
    assert.equal(begin(state, settings.doc, settings.revision), null, "one save at a time");

    settings.write(first.doc);
    state = settle(land(state, settings.revision), true, settings.revision);
    const second = begin(state, settings.doc, settings.revision);
    assert.ok(second?.doc);
    assert.deepEqual(second.doc.collapsed, ["x", "y"]);
  });

  it("keeps saving after a change that changes nothing", () => {
    const settings = store({ collapsed: [] });
    let state = drain(settings, enqueue(emptyQueue<Doc>(), () => ({ collapsed: [] })));
    for (const key of ["a", "b", "c"]) state = drain(settings, enqueue(state, toggle(key)));
    assert.deepEqual(settings.doc.collapsed, ["a", "b", "c"]);
    assert.deepEqual(state, emptyQueue());
  });

  it("compares by what is stored, so a key the store leaves out is no change", () => {
    const settings = store({ collapsed: [] });
    const state = enqueue(emptyQueue<Doc>(), () => ({ gone: undefined }) as Partial<Doc>);
    assert.equal(begin(state, settings.doc, settings.revision)?.doc, null);
  });

  it("saves a parked change when it is retried, though the stored document is the same", () => {
    const settings = store({ collapsed: [] });
    const started = begin(enqueue(emptyQueue<Doc>(), toggle("x")), settings.doc, settings.revision);
    assert.ok(started);
    const failed = settle(started.next, false, settings.revision);
    assert.equal(begin(failed, settings.doc, settings.revision), null);
    drain(settings, retry(failed));
    assert.deepEqual(settings.doc.collapsed, ["x"]);
  });

  it("returns a failed save's patches to the queue and retries only after a change", () => {
    const settings = store({ collapsed: [] });
    let state = enqueue(emptyQueue<Doc>(), toggle("x"));
    const started = begin(state, settings.doc, settings.revision);
    assert.ok(started?.doc);
    state = settle(started.next, false, settings.revision);
    assert.deepEqual(shown(state, settings.doc).collapsed, ["x"]);
    assert.equal(begin(state, settings.doc, settings.revision), null);
    settings.write({ collapsed: ["z"] });
    const again = begin(state, settings.doc, settings.revision);
    assert.deepEqual(again?.doc?.collapsed, ["z", "x"]);
  });
});

describe("a save that landed but whose answer was lost", () => {
  it("adds a new rule once when it is sent again", () => {
    const { schema } = layoutSettings;
    const add = addRule({ match: "title", contains: "fix", label: "bug", enabled: true });
    const first = begin(enqueue(emptyQueue<LayoutValues>(), (doc) => ({ labelRules: add(doc.labelRules) })), schema.parse({}), "1");
    assert.ok(first?.doc);
    const stored = schema.parse(first.doc);
    const second = begin(retry(settle(first.next, false, "1")), stored, "2", (doc) => JSON.stringify(schema.parse(doc)));
    assert.equal(stored.labelRules.length, 1);
    assert.equal(second?.doc, null, "nothing left to store");
  });
});
