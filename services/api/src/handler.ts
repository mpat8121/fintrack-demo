/** Lambda entry point behind API Gateway HTTP API (payload v2). */
import { handle } from '@hono/aws-lambda';
import { app } from './app.js';

export const handler = handle(app);
