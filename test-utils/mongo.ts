/**
 * Integration-test helper: a fresh, isolated database per test file on the local Mongo.
 * Test-only: lives outside the packages so it never ships in a Lambda bundle.
 */
import { MongoClient } from 'mongodb';
import { afterAll, beforeEach } from 'vitest';
import { collections, ensureIndexes, type Collections } from '@rail/db';

export function useTestDb(name: string): () => Collections {
  // These tests DROP databases. Never let them near Atlas, even if MONGODB_URI is exported in the shell.
  const uri = process.env.TEST_MONGODB_URI ?? 'mongodb://localhost:27017';
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)[:/]/.test(uri)) {
    throw new Error(`Integration tests only run against a local MongoDB, got ${uri.split('@').pop()}`);
  }
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 3_000,
  });
  const db = client.db(`rail_test_${name}`);
  let c: Collections;

  beforeEach(async () => {
    await db.dropDatabase();
    await ensureIndexes(db);
    c = collections(db);
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  return () => c;
}
