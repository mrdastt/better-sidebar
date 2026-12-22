import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { layoutSettings } from "../shared/preferences";

/**
 * Paseo gives a plugin server no way to write its own settings, so the agent tools write the
 * layout file the settings store reads: `<paseo home>/plugin-settings/<plugin id>/layout.json`.
 * The revision is the store's own (a hash of the file), so a write that lost a race to another
 * device or an agent tool is refused and the caller reads again.
 */

const revisionOf = (raw: string) => createHash("sha256").update(raw).digest("hex");

export function paseoHome(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.PASEO_HOME ?? "~/.paseo";
  return path.resolve(raw.startsWith("~") ? path.join(os.homedir(), raw.slice(1)) : raw);
}

export const layoutPath = (home: string) =>
  path.join(home, "plugin-settings", "better-sidebar", "layout.json");

/** This machine's id as the sidebar knows it: Paseo's `server-id` file. */
export async function readHostId(home: string): Promise<string | null> {
  try {
    return (await readFile(path.join(home, "server-id"), "utf8")).trim() || null;
  } catch {
    return null;
  }
}

/** The stored file and its revision, or null when there is none yet (revision "missing"). */
export async function readLayoutFile(file: string): Promise<{ raw: string; revision: string } | null> {
  try {
    const raw = await readFile(file, "utf8");
    return { raw, revision: revisionOf(raw) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// Writes from agent tools run one at a time, so the revision check below holds.
let queue: Promise<unknown> = Promise.resolve();

/** Saves `values` if the file still has `revision`; false means it changed and must be re-read. */
export function writeLayout(file: string, revision: string, values: unknown): Promise<boolean> {
  const run = queue.then(() => writeNow(file, revision, values));
  queue = run.catch(() => undefined);
  return run;
}

async function writeNow(file: string, revision: string, values: unknown): Promise<boolean> {
  const current = (await readLayoutFile(file))?.revision ?? "missing";
  if (current !== revision) return false;
  const parsed = await layoutSettings.schema.parseAsync(values);
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  const raw = JSON.stringify({ version: layoutSettings.version, values: parsed });
  try {
    await writeFile(temporary, raw, { mode: 0o600 });
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
  return true;
}
