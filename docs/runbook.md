# PacketAnalyzer runbook

## Local start

```bash
cd api
npm ci
cp .env.example .env
npm run dev
```

```bash
cd web
npm ci
cp .env.example .env
npm run dev
```

| App | URL |
|---|---|
| API | http://localhost:4200 |
| Web | http://localhost:5176 |

The API seeds default rules and one demo analysis when the `analyses` collection is empty. Uploads stream to `os.tmpdir()/packetanalyzer` and are deleted after the job finishes.

## Environment

| Name | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Yes (or local default) | MongoDB connection string. |
| `PORT` | No | API port, default `4200`. |
| `CORS_ORIGIN` | No | Comma-separated browser origins. Empty allows any origin. |
| `MAX_UPLOAD_BYTES` | No | Upload cap, default `8388608`. |
| `ANALYZE_CONCURRENCY` | No | Worker slots, default `1`. |
| `ANALYZE_TIMEOUT_MS` | No | Per-job timeout, default `120000`. |
| `ADMIN_TOKEN` | No | Operator token for rule changes and deletion. |
| `VITE_API_URL` | Web | Optional API origin; unset uses the Vite `/api` proxy. |
| `VITE_DEMO_ADMIN_TOKEN` | Web | Operator token the UI sends. |

## Health and metrics

```bash
curl http://localhost:4200/api/health
curl http://localhost:4200/api/health/ready
curl http://localhost:4200/api/metrics
```

`/api/health/ready` pings MongoDB and reports queue depth. `/api/metrics` reports job counts, queue depth, parser p50/p95, and run totals.

## Job lifecycle

1. `POST /api/analyze` with multipart field `file` → `202 { job }`.
2. Poll `GET /api/jobs/:id` until `ready` or `failed`.
3. On ready, `GET /api/runs/:runId` for flows and trace.
4. A duplicate capture under the same rules returns `200 { reused: true, run }`.

A job is `queued`, `processing`, `ready`, or `failed`. `progress` is an integer from 0 to 100, and `processedPackets` updates every 5,000 packets.

## Verify

```bash
cd api
npm test          # 9 tests, in-memory MongoDB, real worker
npm run bench     # parser benchmark

cd ../web
npm run build
npm run test:e2e  # Playwright upload + history flow
```

Playwright starts `api/scripts/e2e-server.js` on 4200 with an in-memory MongoDB and Vite on 5176. The fixture is `api/test/fixtures/demo.pcap`.

## Benchmark

```bash
cd api
BENCH_PACKETS=20000 BENCH_ROUNDS=3 npm run bench
```

The script builds a synthetic capture in memory and measures `parsePcap` only. It does not touch MongoDB or the HTTP layer. Results and caveats are in [`performance.md`](performance.md).

## Deploy

- Push `main`; Render deploys the API and Vercel deploys the web app.
- Confirm `MONGODB_URI`, `CORS_ORIGIN`, and `MAX_UPLOAD_BYTES` on Render.
- Check `/api/health/ready` returns 200 and a small queue.
- Run the demo capture, then upload a small PCAP from the lab.
- Capture bytes are staged on disk, then stored in MongoDB GridFS before a job is created. A deploy or restart no longer loses a queued upload; the next worker downloads the object.
- The first request after idle can take about 50 seconds.

## Common failures

| Symptom | Likely cause | Action |
|---|---|---|
| `Unsupported file` | pcapng or a non-PCAP file | Convert to classic PCAP (`editcap -F pcap`). |
| Job stuck queued | All worker slots busy | Check `/api/metrics` queue depth and `ANALYZE_CONCURRENCY`. |
| Job failed with `Capture file is no longer available` | The legacy local temp file was lost, or the GridFS object is missing | Re-upload; new jobs use durable GridFS storage. |
| Job failed with timeout | Capture too large or parser stuck | Raise `ANALYZE_TIMEOUT_MS` or split the capture; check the worker log. |
| Upload 400 at the size cap | `MAX_UPLOAD_BYTES` | Raise the cap intentionally; memory and parse time scale with it. |
| Duplicate upload returns the old run | Content + rules dedupe | Change the rules or the file to force a new analysis. |
| No flows for a capture | Unsupported link type or IPv6 | Check `linkType` and `skippedLinkType`; the parser documents its scope. |
| `401` on rule changes | Missing operator token | Send `x-demo-admin-token` with `ADMIN_TOKEN`. |
