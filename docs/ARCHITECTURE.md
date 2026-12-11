# Rail Network Monitor: Architecture

A small, real version of a rail-telemetry platform: poll live train positions from the
Finnish rail network (Digitraffic), store them as time series, derive train state and
alerts, and present it in a React dashboard (live map, speed chart, alert list).

## System overview

```
                ┌───────────── AWS ───────────────────────────────────────────────┐
 Digitraffic    │                                                                 │
 REST API ◄─────┤ Ingest Lambda ◄── EventBridge rate(1 min), 2 polls/invocation   │
                │   normalise → dedupe → write → evaluate alerts                  │
                │        │                                                        │
                │        ▼                                                        │
                │  MongoDB Atlas  (URI in Secrets Manager)                        │
                │   positions (time-series, TTL 7d) · train_state · alerts ·      │
                │   ingest_cursors                                                │
                │        ▲                                                        │
                │ API Lambda (Hono) ◄── HTTP API ◄──┐                             │
                │                                    │ /api/*                     │
 Browser ───────┼──► CloudFront ───────────────────┤                             │
                │                                    │ /*                         │
                │                         S3 (React build)                        │
                └─────────────────────────────────────────────────────────────────┘
```

| Part | Path | Responsibility |
|---|---|---|
| Shared contract | `packages/shared` | Domain types, API DTOs, thresholds, LTTB. Browser-safe. |
| DB access | `packages/db` | Cached Mongo client (Lambda reuse), typed collections, idempotent index setup. |
| Ingest | `services/ingest` | Poll → normalise → dedupe → persist → alerts. Pure logic separated from I/O. |
| API | `services/api` | Hono app; same code on Lambda (`handler.ts`) and Node (`local.ts`). |
| Web | `apps/web` | Vite + React + TanStack Query, MapLibre map, ECharts chart. |
| Infra | `infra` | AWS CDK (TypeScript): Lambdas, schedule, HTTP API, S3 + CloudFront. |

## Data model (MongoDB)

| Collection | Shape | Key / indexes | Why |
|---|---|---|---|
| `positions` | `{ ts, meta: { trainKey, trainNumber, departureDate }, location, speedKmh }` | **time-series** (timeField `ts`, metaField `meta`), TTL 7 days; `{meta.trainKey, ts}` | Columnar bucketed storage per train; cheap range scans for the chart. |
| `train_state` | latest position, speed, `lastPositionAt` (watermark), `stoppedSince`, `delayMinutes`, `runningCurrently` | `_id = trainKey`; `{lastPositionAt: -1}` | One read for the live map; holds state rules need ("stopped since when?"). |
| `alerts` | `{ type, severity, status, trainKey, openedAt, lastSeenAt, resolvedAt, details }` | **partial unique** `{type, trainKey}` where `status: 'open'`; `{status, openedAt}` | Guarantees one open alert per condition per train, so retries are safe. |
| `ingest_cursors` | `{ _id: 'live-trains', version }` | `_id` | Incremental fetch position for the timetable feed. |

`trainKey = "<departureDate>:<trainNumber>"`. Train numbers repeat daily, so a run is the identity.

## Ingest flow (per poll)

1. Fetch `/train-locations/latest` (~150 trains) and `/live-trains?version=<cursor>` (only changed trains) in parallel.
2. **Normalise**: map vendor shape → `PositionSample`, reject invalid (bad coords, future timestamps, impossible speed).
3. **Dedupe**: drop samples at or before the train's watermark (`train_state.lastPositionAt`).
4. **Write**: insert fresh samples; upsert `train_state` with a watermark guard; maintain `stoppedSince`.
5. **Delays**: from the latest timetable row with an `actualTime`; advance cursor *after* writes succeed.
6. **Alerts**: run pure rules over recent `train_state`, then reconcile open/resolved with one `bulkWrite`.

Rules: `RUNNING_LATE` (> 10 min), `STOPPED_TOO_LONG` (> 5 min, *not within 500 m of a station*),
`SIGNAL_LOST` (no position > 5 min: device/comms health). No rule fires once the timetable feed says
the run has finished (`runningCurrently: false`), otherwise every train reaching its terminus would
raise "signal lost". Open alerts for trains no longer tracked (silent > 1 h) are resolved.

Write order is positions first, then the `train_state` watermark: a crash in between means the
sample is written twice (at-least-once, harmless on a chart) rather than lost (at-most-once).

## Key decisions

| Decision | Chosen | Alternatives | Why |
|---|---|---|---|
| Store | MongoDB Atlas (time-series collections) | DynamoDB, Timestream | Matches the target stack; time-series collections fit telemetry; flexible docs for state/alerts. |
| Compute | Lambda + EventBridge | ECS/Fargate poller, Step Functions | Zero idle cost, no servers; EventBridge's 1-minute minimum handled by polling twice per invocation. |
| API framework | Hono | Express, Fastify, tRPC | Runs on Lambda and Node unchanged; tiny cold start; in-process testing via `app.request()`. |
| Contract | Shared TS types package | OpenAPI codegen, tRPC | Simplest end-to-end type safety for a monorepo; OpenAPI is the step up for external consumers. |
| Map | MapLibre (WebGL) + GeoJSON layer | Leaflet markers | One layer for all trains scales to thousands of points; no per-marker React nodes. |
| Chart | ECharts + server-side LTTB | Recharts, uPlot | Handles large series, built-in zoom; downsampling happens before the wire. |
| Server state | TanStack Query polling (30s) | WebSockets/SSE | Data changes every 30s; polling is honest and simple at this scale. |
| IaC | AWS CDK (TS) | SAM, Serverless Framework, SST | Same language as the app; first-class AWS. |
| Site hosting | S3 + CloudFront, behind a `useCloudFront` switch; currently the API Lambda serves the build | Amplify, S3 website | The demo account was blocked from CloudFront pending AWS verification, so the edge layer is a flag. Same origin either way (no CORS); hashed assets cached as immutable, gzip on. Lambda isn't the right tool for static files at scale: CloudFront is. |

## Talking point 1: Downsampling

- A single train run on Digitraffic has **~4,500 samples** (every 1–5 s). Over a week that's well past what a
  chart can render, or what a browser should download.
- **LTTB (Largest-Triangle-Three-Buckets)** picks the point in each bucket that forms the largest triangle
  with its neighbours, so peaks and *dips* survive. Every-Nth-point sampling can skip a stop entirely; bucket
  averaging smooths an emergency stop into a gentle slope, which is the exact signal an operator needs.
- Done **server-side** (`maxPoints` param, default 500): bounded payload regardless of range. The response
  reports `rawCount` vs `returnedCount`, shown in the UI.
- Next steps: **min/max per bucket** (envelope) when extremes matter more than shape (e.g. vibration peaks);
  **pre-aggregated rollups** (1 min / 1 h) so long ranges never touch raw data; zooming re-requests a
  narrower window at higher resolution (progressive detail).

## Talking point 2: Late and duplicate data

- **Duplicates are normal**: polling `/latest` every 30s returns the same sample if the train hasn't reported;
  EventBridge is **at-least-once**, so a whole invocation can repeat.
- Time-series collections **can't have unique indexes**, so dedupe uses a **per-train high-water mark**
  (`lastPositionAt`): equal → duplicate, older → late. The `train_state` upsert is guarded by
  `lastPositionAt < ts`, so a replayed or concurrent write can't move state backwards.
- **Alerts are idempotent** via the partial unique index (one open alert per type + train).
- **Timetable feed is incremental** (`version` cursor), advanced only after a successful write: a crash
  means re-reading, never losing.
- **Event time vs processing time**: everything is keyed on the device timestamp, not ingest time.
  `lastIngestedAt` is tracked separately (that's what detects a silent device).
- Ingest reserved concurrency = 1 so polls never overlap.
- What I'd change for real late data: accept late samples into the raw store (they're still true history),
  but don't let them move "current state". Recompute affected rollups/alerts within an allowed-lateness window.

## Talking point 3: At Telemattica's scale

This demo: ~150 trains × 1 sample / 30 s ≈ **430k samples/day**. Telemattica: on-train devices with
high-rate sensors (vibration, acceleration, video/AI). That's orders of magnitude more data, from hardware they control.

| Concern | Demo | At scale |
|---|---|---|
| Ingestion | Pull (poll REST) | **Push**: devices → AWS IoT Core (MQTT) → Kinesis/MSK as a durable, replayable buffer. Device sends `deviceId + sequence` as an idempotency key. |
| Edge vs cloud | n/a | Edge AI does feature extraction/inference on the train; ship events + summaries, raw data only on demand (cost, bandwidth, intermittent connectivity → store-and-forward). |
| Raw storage | Mongo TTL 7 d | Immutable raw archive in **S3 (Parquet, partitioned by customer/date/device)**, queryable via Athena; the source of truth you can replay. |
| Hot storage | Mongo time-series | Keep Mongo for app data (users, assets, alerts, config) + recent hot series; consider a columnar TSDB (ClickHouse/Timestream) for heavy analytics. Rollups precomputed in-stream. |
| Processing | Rules inside the poll Lambda | Stream processing (Kinesis consumers / Flink) with windows, watermarks, allowed lateness; rules engine configurable **per customer**. |
| Location semantics | Lat/lng + station radius | **Linear referencing**: map to track ID + chainage (km). Infrastructure defects belong to a *place on the track*, seen by many trains over time. That's the real product insight: aggregate across passes. |
| Multi-tenancy | None | Tenant ID in every document and leading every index; enforced in the data-access layer; per-tenant RBAC; Atlas per-tenant DBs or clusters for large customers / data residency. |
| Delivery to UI | 30 s polling | WebSocket/SSE push of deltas (API Gateway WebSockets / AppSync), polling as fallback. |
| Frontend | GeoJSON layer | Vector tiles for track geometry, deck.gl for dense layers, virtualised lists, server-side aggregation for heatmaps. |
| Alerting | Open/resolve | Acknowledge/assign workflows, suppression windows, escalation, notifications (email/SMS/webhooks), audit trail. |
| Ops | CloudWatch logs | Alarms on ingest lag + error rate, dashboards, tracing, CI/CD with preview envs, load tests on the ingest path. |

## Security notes (demo vs real)

- Atlas URI lives in Secrets Manager, read at cold start; never in code or env files committed.
- Demo Atlas network access is `0.0.0.0/0` (Lambda has no fixed IP) with a strong, least-privilege DB user.
  Real: Lambdas in a VPC + Atlas PrivateLink / VPC peering.
- API is read-only and unauthenticated for the demo. Real: Cognito/OIDC, JWT authoriser on API Gateway,
  tenant + role claims enforced server-side, WAF on CloudFront.

## Build plan

- **Backend**: done. Unit tests for all pure logic (`npm test`), integration tests for every Mongo write
  and query (`npm run test:int`, local Docker only).
- **Frontend**: done. Map (one WebGL circle layer, status = worst open alert / delay / staleness),
  speed chart (server-side LTTB, stopped periods shaded, data-table view), alert list (open/resolved).
- **Next**: deploy to AWS, let it collect data for a few hours before the interview, rehearse the three
  talking points.

## Frontend notes

- Map encoding follows high-performance HMI practice (ISA-101): normal trains are a muted neutral and
  colour is reserved for problems. An earlier green/red scheme failed the palette validator: red and
  green were indistinguishable under red-green colour blindness (ΔE 4.0). The current palette separates every pair (ΔE ≥ 11),
  severity is also encoded as dot size, and "no recent position" as a hollow ring.
- Status colours are always paired with a word (legend, alert severity labels): never colour alone.
- Alerts are grouped by train in the list: one incident, one line per condition. The data model keeps
  one alert per (type, train); grouping is presentation. At scale this becomes alert correlation.
- Dark mode: its own token set validated against the dark surface (all text ≥ 4.5:1), dark base map,
  Auto / Light / Dark switch, applied before first paint so it never flashes light.
- Train status is derived client-side from data already fetched (live trains + open alerts), so the API stays simple.
- Selected train lives in the URL (`?train=…`): a view can be shared.
- MapLibre's worker URL is set explicitly (`workerUrl` prop): its default resolves relative to its own
  module, which breaks under Vite's pre-bundling and production bundling (blank map).
- Not done: keyboard access to map dots (the alert list is the keyboard path to a train).
