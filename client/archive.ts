/** The part of Paseo's workspace handle that archives. */
interface Archivable {
  archive(options?: { force?: boolean }): Promise<{
    error: string | null;
    archivedAt?: string | null;
    warnings?: readonly { message: string }[];
  }>;
}

/**
 * Archives a workspace. Paseo refuses when that would destroy or stop something, such as the files
 * in the folder of a workspace without a project; its sentences come back and nothing has changed.
 * Show them, and pass `confirmed` only once the person said yes to them. An empty list: archived.
 */
export async function archiveWorkspace(handle: Archivable, confirmed = false): Promise<readonly string[]> {
  const result = await (confirmed ? handle.archive({ force: true }) : handle.archive());
  // A refusal carries its warnings and, for older callers, the same sentences as an error.
  if (result.warnings?.length) return result.warnings.map((warning) => warning.message);
  if (result.error) throw new Error(result.error);
  return [];
}
