import { collections, getDb, type Collections } from '@rail/db';

/** The real database for request handlers. The client is cached, so this is cheap per request. */
export async function db(): Promise<Collections> {
  return collections(await getDb());
}
