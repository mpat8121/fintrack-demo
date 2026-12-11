import { closeClient, getDb } from '../client.js';
import { ensureIndexes } from '../indexes.js';

const db = await getDb();
await ensureIndexes(db);
console.log(`Indexes ensured on database "${db.databaseName}"`);
await closeClient();
