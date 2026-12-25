import { errorText } from "./error-text";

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

/** A workspace that was not archived: Paseo's reasons to ask first, or the error it failed with. */
export interface NotArchived<R> {
  ref: R;
  warnings: readonly string[];
  error: string | null;
}

/** Archives several at once; the ones that stayed come back, in order. */
export async function archiveSeveral<R>(
  refs: readonly R[],
  handle: (ref: R) => Archivable,
  confirmed: boolean,
): Promise<NotArchived<R>[]> {
  const results = await Promise.all(
    refs.map(async (ref) => {
      try {
        return { ref, warnings: await archiveWorkspace(handle(ref), confirmed), error: null };
      } catch (error) {
        return { ref, warnings: [], error: errorText(error) };
      }
    }),
  );
  return results.filter((result) => result.error !== null || result.warnings.length > 0);
}
