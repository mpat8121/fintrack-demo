import { MongoBulkWriteError, MongoServerError } from 'mongodb';

const DUPLICATE_KEY = 11000;

/**
 * True if the error is only duplicate-key violations. In this codebase that means
 * "already written" (a retried insert, or a guarded upsert that lost to newer data),
 * so callers treat it as success.
 */
export function isDuplicateKeyOnly(err: unknown): boolean {
  if (err instanceof MongoBulkWriteError) {
    const errors = Array.isArray(err.writeErrors) ? err.writeErrors : [err.writeErrors];
    return errors.length > 0 && errors.every((e) => e.code === DUPLICATE_KEY);
  }
  return err instanceof MongoServerError && err.code === DUPLICATE_KEY;
}

export async function ignoreDuplicateKeys<T>(op: Promise<T>): Promise<T | undefined> {
  try {
    return await op;
  } catch (err) {
    if (isDuplicateKeyOnly(err)) return undefined;
    throw err;
  }
}
