import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { OVERVIEW, VERSION } from "../shared/about";
import { DISPLAY_NAME } from "../shared/name";

const root = new URL("../", import.meta.url);

describe("about", () => {
  it("shows the manifest's name", () => {
    const manifest = JSON.parse(readFileSync(new URL("paseo-plugin.json", root), "utf8")) as { name: string };
    assert.equal(DISPLAY_NAME, manifest.name);
  });

  it("shows the package version", () => {
    const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as {
      version: string;
    };
    assert.equal(VERSION, pkg.version);
  });

  it("shows the listing overview exactly", () => {
    assert.equal(OVERVIEW, readFileSync(new URL("OVERVIEW.md", root), "utf8"));
  });
});
