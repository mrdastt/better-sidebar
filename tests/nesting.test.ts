import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isHomeOrRoot,
  nestByFolder,
  nestSubProjects,
  parentChoices,
  type FolderNode,
} from "../client/nesting";

/** Folders as text: `work{a,b}` a folder holding a and b; a bare name is a project. */
const show = (nodes: readonly FolderNode<string>[]): string =>
  nodes
    .map((node) => (node.type === "leaf" ? node.item : `${node.name}{${show(node.children)}}`))
    .join(",");

const PATHS: Record<string, string> = {
  a: "/home/you/work/a",
  b: "/home/you/work/b",
  c: "/home/you/other/c",
  d: "/home/you/d",
  root: "/",
  home: "/home/you",
  deep1: "/srv/clients/acme/web",
  deep2: "/srv/clients/acme/api",
  lone: "/srv/solo/x",
};
const nest = (items: string[]) => show(nestByFolder(items, (item) => PATHS[item] ?? null));

describe("nest by folder", () => {
  it("puts projects that share a parent folder under it", () => {
    assert.equal(nest(["a", "b"]), "work{a,b}");
  });

  it("leaves a lone project and a folder holding one project out of folders", () => {
    assert.equal(nest(["a", "c", "d"]), "a,c,d");
  });

  it("keeps the input order and puts a folder where its first project was", () => {
    assert.equal(nest(["c", "a", "d", "b"]), "c,work{a,b},d");
  });

  it("ignores projects at the root and in the home folder", () => {
    assert.equal(nest(["root", "home", "a", "b"]), "root,home,work{a,b}");
    assert.ok(isHomeOrRoot("/"));
    assert.ok(isHomeOrRoot("/home/you"));
    assert.ok(isHomeOrRoot("/Users/you/"));
    assert.ok(!isHomeOrRoot("/home/you/work"));
  });

  it("reads a chain of folders holding nothing else as one", () => {
    assert.equal(nest(["deep1", "deep2"]), "srv/clients/acme{deep1,deep2}");
  });

  it("nests a folder inside a folder when each is shared", () => {
    const paths: Record<string, string> = {
      x: "/w/p/q/x",
      y: "/w/p/q/y",
      z: "/w/p/z",
    };
    const tree = nestByFolder(["x", "y", "z"], (item) => paths[item]);
    assert.equal(show(tree), "w/p{q{x,y},z}");
  });

  it("gives each folder a key from its scope and path", () => {
    const [node] = nestByFolder(["a", "b"], (item) => PATHS[item], "list");
    assert.equal(node.type === "folder" ? node.key : "", "list/work");
  });

  it("keeps projects with no known path at the top", () => {
    assert.equal(nest(["a", "unknown", "b"]), "work{a,b},unknown");
  });
});

describe("sub-projects", () => {
  type E = { key: string; children?: E[] };
  const list = (...keys: string[]): E[] => keys.map((key) => ({ key }));
  const run = (entries: E[], map: Record<string, string>) =>
    nestSubProjects(
      entries,
      map,
      (entry) => entry.key,
      (parent, children) => ({ ...parent, children }),
    );
  const text = (entries: E[]): string =>
    entries.map((e) => (e.children ? `${e.key}[${text(e.children)}]` : e.key)).join(",");

  it("moves a child under its parent, keeping list order", () => {
    assert.equal(text(run(list("a", "b", "c"), { c: "a", b: "a" })), "a[b,c]");
  });

  it("leaves a child alone when its parent is not in the list", () => {
    assert.equal(text(run(list("b", "c"), { b: "a" })), "b,c");
  });

  it("allows one level: a parent that is itself a child takes none", () => {
    assert.equal(text(run(list("a", "b", "c"), { b: "a", c: "b" })), "a[b],c");
  });

  it("does not nest a project under itself", () => {
    assert.equal(text(run(list("a"), { a: "a" })), "a");
  });

  it("offers other projects that are not children, and none to a parent", () => {
    const all = ["a", "b", "c"];
    assert.deepEqual(parentChoices("a", all, {}), ["b", "c"]);
    assert.deepEqual(parentChoices("a", all, { c: "b" }), ["b"]);
    assert.deepEqual(parentChoices("a", all, { b: "a" }), []);
  });
});
