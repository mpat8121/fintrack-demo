/**
 * MongoDB connection, cached at module scope.
 *
 * Lambda keeps the execution environment warm between invocations, so a client
 * created outside the handler is reused. This avoids a new TLS handshake + auth to Atlas
 * on every poll and stops us exhausting Atlas's connection limit (a classic
 * Lambda + Mongo pitfall, worth mentioning).
 *
 * URI resolution:
 *   - local dev: MONGODB_URI from .env
 *   - AWS:       MONGODB_SECRET_ID → read once from Secrets Manager at cold start
 */
import { MongoClient, type Db } from 'mongodb';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

let clientPromise: Promise<MongoClient> | undefined;

async function resolveUri(): Promise<string> {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;

  const secretId = process.env.MONGODB_SECRET_ID;
  if (!secretId) throw new Error('Set MONGODB_URI (local) or MONGODB_SECRET_ID (AWS)');

  const sm = new SecretsManagerClient({});
  const res = await sm.send(new GetSecretValueCommand({ SecretId: secretId }));
  if (!res.SecretString) throw new Error(`Secret ${secretId} has no string value`);
  return res.SecretString;
}

export function getClient(): Promise<MongoClient> {
  clientPromise ??= resolveUri().then((uri) =>
    new MongoClient(uri, {
      // Small pool: each Lambda environment handles one request at a time.
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 5_000,
    }).connect(),
  );
  // If the first connect fails, don't cache the rejected promise forever.
  clientPromise.catch(() => (clientPromise = undefined));
  return clientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getClient();
  return client.db(process.env.MONGODB_DB ?? 'rail');
}

/** For local scripts only. Lambdas should never close the cached client. */
export async function closeClient(): Promise<void> {
  if (!clientPromise) return;
  const client = await clientPromise;
  clientPromise = undefined;
  await client.close();
}
