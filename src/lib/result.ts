// Backend calls never throw; they return a result object.

export type Result<T> = { success: true; data: T } | { success: false; error: string };

/** Turns whatever invoke threw (string, GitError, Error) into a human-readable message. */
export function toErrorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message: unknown }).message);
  }
  return String(e);
}

export async function runSafely<T>(task: () => Promise<T>): Promise<Result<T>> {
  try {
    return { success: true, data: await task() };
  } catch (e) {
    return { success: false, error: toErrorMessage(e) };
  }
}
