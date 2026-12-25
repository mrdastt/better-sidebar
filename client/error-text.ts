/**
 * A thrown error as one readable line: without Paseo's RPC wrapper ("Request failed: … requestType=… code=…")
 * and without the id at its end ("Workspace not found: wks_…").
 */
export function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/^Request failed:\s*/, "")
    .replace(/\s+requestType=\S+(\s+code=\S+)?\s*$/, "")
    .replace(/:\s*(?:[a-z]+_(?=[a-z]*\d)[0-9a-z]{8,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\s*$/i, "")
    .trim();
}
