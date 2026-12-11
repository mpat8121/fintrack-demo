# Rail Network Monitor

Live rail telemetry dashboard on Finland's open rail data
([Digitraffic](https://rata.digitraffic.fi/swagger/)): TypeScript end to end, React front end,
serverless on AWS, MongoDB time series.

**Architecture, decisions and talking points: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**

```
packages/shared   domain types, API contract, LTTB downsampling (browser-safe)
packages/db       Mongo client (Lambda-friendly), collections, index setup
services/ingest   scheduled Lambda: Digitraffic → Mongo, alert rules
services/api      Hono HTTP API (Lambda + local Node)
apps/web          React + Vite dashboard: map, speed chart, alerts
infra             AWS CDK stack
```

## Run locally

```bash
npm install
cp .env.example .env
npm run db:up          # MongoDB in Docker (start Docker Desktop first)
npm run db:indexes     # create time-series collection + indexes

npm run dev:ingest     # poll Digitraffic every 30s
npm run dev:api        # http://localhost:8787/api/health
npm run dev:web        # http://localhost:5173
```

```bash
npm run typecheck      # all workspaces
npm test               # unit tests (pure logic, no database needed)
npm run test:int       # integration tests against local Mongo (npm run db:up first)
```

Run only one `dev:ingest` at a time locally: there's no concurrency guard outside AWS.

Find the work: `grep -rn 'TODO(evening' packages services apps infra --include='*.ts' --include='*.tsx'`

## Deploy to AWS

One-time setup:

1. **Atlas**: create a free cluster in the same region as the stack (default `ap-southeast-2`),
   a database user with readWrite on `rail`, and Network Access `0.0.0.0/0` (Lambda has no fixed IP).
2. **AWS CLI** installed and a profile configured (`aws configure` or SSO).
3. **Store the Atlas URI** in Secrets Manager (plain string, not JSON):
   ```bash
   aws secretsmanager create-secret --name rail-demo/mongodb-uri --secret-string 'mongodb+srv://...'
   ```
4. Create indexes on Atlas once: `MONGODB_URI='mongodb+srv://...' npm run db:indexes`
5. `npm run bootstrap -w @rail/infra` (once per account/region).

Then:

```bash
npm run deploy         # builds web, deploys stack, prints SiteUrl + ApiUrl
```

Two switches in `infra/cdk.json` exist for new AWS accounts:

- `reserveIngestConcurrency`: new accounts have a Lambda concurrency limit of 10 and can't reserve any.
  Off, overlapping polls are still safe (watermark-guarded writes, unique open-alert index).
- `useCloudFront`: new accounts can't create CloudFront until AWS Support verifies them. Off, the API
  Lambda serves the React build itself and the site lives at the API Gateway URL. Turn it on once
  verified to get S3 + CloudFront.

Tear down: `cd infra && npx cdk destroy`
