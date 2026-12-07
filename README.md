# PacketAnalyzer

> Deep packet inspection, in plain sight.

[![Live demo](https://img.shields.io/badge/live-packetanalyzer.furqankhan.dev-2ea44f?style=flat-square)](https://packetanalyzer.furqankhan.dev)
[![Portfolio](https://img.shields.io/badge/portfolio-furqankhan.dev-111111?style=flat-square)](https://furqankhan.dev)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

PacketAnalyzer is a browser lab for classic PCAP captures. Upload a capture or run the synthetic demo, and it decodes the packets, identifies applications from TLS SNI, DNS query names, and HTTP Host headers, folds traffic into five-tuple flows, applies blocking rules, and stores the run with the rules that were active.

It is for developers who want to see how a DPI pipeline works without a desktop analyzer or a production network tap.

Part of [Furqan Khan's portfolio](https://furqankhan.dev).

## Review this project

- [Case study](docs/case-study.md): the DPI chain, restart safety, and trade-offs.
- [Architecture](docs/architecture.svg): upload path, GridFS, dedupe, durable jobs, worker parse, and rule snapshots.
- [90-second walkthrough](docs/walkthrough.md): the exact lab path and what to say.
- [Security and performance pass](docs/security-performance.md): operator gating, rate limits, indexes, and the parser benchmark.
- [CI](https://github.com/fk219/packet-analyzer/actions/workflows/ci.yml): 10 API tests plus web Playwright flows.

**Live:** https://packetanalyzer.furqankhan.dev · **API readiness:** https://packet-analyzer-api-ud0m.onrender.com/api/health/ready · **Source:** https://github.com/fk219/packet-analyzer · **Case study:** https://furqankhan.dev

## What it is

The project has two surfaces:

- `web` is the instrument panel: a Capture page for uploads and the demo, a History page for saved runs, a run detail view, and a How it works page.
- `api` is the analysis service: PCAP decoding, application identification, flow aggregation, rule application, durable jobs, and MongoDB persistence.

This is a MERN rebuild of an earlier C++ DPI engine; the original C++ implementation and sample captures remain in `engine/`.

| Capture lab | Analysis |
|---|---|
| ![PacketAnalyzer capture lab](docs/home.png) | ![PacketAnalyzer analysis](docs/analysis.png) |

## Why this is hard

A PCAP is not a document. It is a sequence of link-layer frames, network headers, transport headers, and opaque payloads. The interesting work is deciding what is visible without reassembly, how to classify applications when only a handshake or a DNS query is present, how to keep a large parse off the request path, and how to make an old verdict reproducible after the rules change.

PacketAnalyzer does four things beyond a basic parser:

1. **Stages the upload on disk and stores it in GridFS**, then parses it in a worker thread, so a large capture does not block the API event loop and a restart does not lose the bytes.
2. **Tracks the parse as a durable job** with progress, attempts, errors, and resume-on-boot.
3. **Deduplicates by content and rules**, not by filename.
4. **Stores the rule snapshot** with every analysis, so history explains itself.

## What works

- **Classic PCAP parsing.** Little- and big-endian files, microsecond and nanosecond timestamps, Ethernet with optional VLAN tags, raw IPv4, and Linux cooked captures.
- **Application identification.** TLS ClientHello SNI, DNS query names, and HTTP Host headers are matched against an 18-app catalogue.
- **Flow aggregation.** Five-tuple flows track packets, bytes, app, domain, first/last timestamp, and blocked state.
- **Blocking rules.** Toggle blocked apps and add blocked domain substrings. The API schema also accepts blocked source IPs. Rules apply to the next capture, and the active set is stored with each run.
- **Streaming upload path.** Multer writes the capture to a temp file; the API validates the PCAP magic, hashes it, stores the bytes in GridFS, and deletes the staging file before creating a job.
- **Worker-thread analysis.** Parsing runs off the event loop with progress messages every 5,000 packets.
- **Durable jobs.** `POST /api/analyze` returns `202` with a job id; the client polls `GET /api/jobs/:id`. Queued and processing jobs are requeued on boot and download their capture from GridFS, so an API restart does not strand the upload.
- **Content-addressed dedupe.** The same file under the same rules returns the existing run with `reused: true`.
- **Run history.** MongoDB stores summaries, flows, domains, and packet traces. Old runs keep the rules they were analyzed with.
- **Operational surface.** `/api/health`, `/api/health/ready`, `/api/metrics`, OpenAPI 3.1, request ids, and one structured log line per request.
- **Demo capture.** The API generates a valid synthetic PCAP with 22 packets across known apps, DNS queries, and an HTTP request.

## The signature idea

DPI usually lives in an appliance or a kernel path, where the decisions are hard to see. Here the chain is exposed at every step:

```
PCAP bytes
  -> link layer (Ethernet / VLAN / raw IP / SLL)
  -> IPv4
  -> TCP or UDP
  -> TLS SNI / DNS QNAME / HTTP Host
  -> app catalogue
  -> five-tuple flow
  -> rule snapshot
  -> blocked verdict
```

The stored rule snapshot is what makes the lab useful. Every analysis keeps the blocked apps, domain substrings, and IPs that were active when it ran. Changing the rules later changes the next analysis, not the history. An old run still explains the verdict it was given.

## Architecture

```
React lab (Vercel)
   │ POST /api/analyze            multipart capture
   │ GET  /api/jobs/:id           progress / status
   │ GET  /api/runs, /api/runs/:id
   ▼
Express API (Render)
   ├─ multer diskStorage      stage the upload in a temp file
   ├─ magic check             read 4 bytes, reject non-PCAP
   ├─ SHA-256 file hash       content address
   ├─ GridFS                  durable capture object
   ├─ dedupe lookup           fileHash + rulesHash + parserVersion
   ├─ AnalysisJob             durable queued row with storageId
   ▼
Mongo-backed claim queue (ANALYZE_CONCURRENCY)
   │  Worker thread
   │    read file -> parsePcap -> progress -> result
   ▼
Analysis document (MongoDB)
   ├─ summary, apps, domains, flows (max 500), trace (max 120)
   ├─ parseMs, fileSize, linkType, rule snapshot
   └─ jobId, fileHash, rulesHash, parserVersion
```

### Data model

| Collection | Purpose | Indexes |
|---|---|---|
| `analyses` | Parsed capture, flows, apps, domains, trace, rule snapshot | `createdAt` desc; partial unique `(fileHash, rulesHash, parserVersion)` |
| `analysisjobs` | Upload lifecycle, progress, error, run id, timings, GridFS capture id | `status + createdAt`, `fileHash`, `createdAt` |
| `rules` | Default rule set | `key` unique |

The unique analysis index only applies to rows with a string `fileHash`, so demo and legacy rows do not collide.

## Measured evidence

### Parser benchmark

`api/scripts/benchmark.js`, 20,003-packet synthetic capture (2.71 MiB), best of three parses:

| Metric | Result |
|---|---:|
| Best parse | **863.02 ms** |
| Mean parse | **948.99 ms** |
| Throughput | **23,178 packets/s** |
| Throughput | **3.14 MB/s** |
| Heap after three rounds | 47.2 MB |
| Parsed | 20,003 / 20,003 packets |

The parser is CPU-bound and single-threaded. The worker moves that cost off the API event loop; it does not make one capture parse faster. Setup and caveats are in [`docs/performance.md`](docs/performance.md).

### 100 MB capture

`BENCH_PACKETS=740000 BENCH_FLOWS=512 BENCH_ROUNDS=1 node --max-old-space-size=4096 scripts/benchmark.js` produced a **100.21 MiB** capture with 740,003 packets and 2,563 flows. One parse took **2,075.35 ms**, or **356,568 packets/s** and **48.29 MB/s**, with 17.7 MB heap after the run.

The flow count is realistic because the synthetic packets reuse 512 source ports instead of opening a unique connection per packet. The full setup is in [`docs/performance.md`](docs/performance.md).

### Job and dedupe evidence

- Jobs are claimed with an atomic MongoDB `findOneAndUpdate`, so two API instances cannot process the same queued job. A test asserts two concurrent claims return two different jobs.
- The API test uploads a real PCAP, polls the job to `ready`, reads the stored run, then re-uploads the same bytes and receives the existing run with `reused: true`.
- Worker progress is persisted every 5,000 packets.
- A non-PCAP upload is rejected before a job is created.
- Resume logic requeues queued/processing jobs and downloads the capture from GridFS; a missing object becomes a visible failure, not a hung request.
- Playwright uploads the fixture, watches the job, sees the 22-packet analysis, and opens History.

## API

All routes are under `/api`. Rule changes and deletion require `x-demo-admin-token`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness and database state. |
| `GET` | `/api/health/ready` | Mongo ping plus queue depth. |
| `GET` | `/api/metrics` | Job counts, queue depth, parser p50/p95, run totals. |
| `GET` | `/api/openapi.json` | OpenAPI 3.1 contract. |
| `GET` | `/api/apps` | App catalogue. |
| `GET` | `/api/rules` | Current rules. |
| `PUT` | `/api/rules` | Replace the rule set. |
| `POST` | `/api/analyze` | Upload a PCAP and create a job (`202`). |
| `GET` | `/api/jobs/:id` | Job status, progress, error, run id. |
| `POST` | `/api/analyze/demo` | Analyze the synthetic capture synchronously (`201`). |
| `GET` | `/api/runs` | Recent run summaries. |
| `GET` | `/api/runs/:id` | Full run with flows and trace. |
| `DELETE` | `/api/runs/:id` | Delete a run. |

`POST /api/analyze` accepts one multipart field named `file`. A duplicate capture under the same rules returns `200 { reused: true, run }` instead of creating a job.

## Parser scope

Supported:

- classic PCAP, little and big endian, microsecond and nanosecond magic;
- Ethernet with one VLAN tag, raw IPv4 link types, Linux cooked capture offset;
- IPv4, TCP, UDP;
- TLS ClientHello SNI, DNS query names, HTTP Host headers;
- 18-app catalogue with exact-label and domain-suffix classification.

Not supported:

- pcapng;
- IPv6;
- IP fragmentation and TCP reassembly across packets;
- TLS decryption;
- payload storage;
- arbitrary application protocols.

An SNI or Host header is only visible when it appears in a single packet. A capture with no visible names will show `Unknown` apps even if the traffic is identifiable by other means.

## Tech stack

| Layer | Technology | What it does here |
|---|---|---|
| Web | React 18, Vite 5, React Router 6, Lucide | Capture lab, job progress, history, run detail |
| API | Node.js 22, Express 4 | REST service, upload handling, errors, CORS |
| Parsing | Custom Node parser | Link/IP/TCP/UDP decode, SNI, DNS, HTTP Host, flow aggregation |
| Jobs | `worker_threads`, Mongo-backed atomic claim | Off-loop parsing, progress, timeout, resume, multi-instance safety |
| Data | MongoDB, Mongoose 8 | Analyses, jobs, rules |
| Uploads | Multer staging + MongoDB GridFS | Stream to a temp file, validate, store durably, then let any worker download it |
| Validation | Zod 4 | Rule payload schema |
| Security | Helmet, `express-rate-limit`, operator token | Headers, limits, writes |
| Observability | Custom request context | Request ids, JSON logs, readiness, metrics |
| Tests | Vitest 2, Supertest, `mongodb-memory-server` | 10 API/parser tests with a real worker |
| Browser test | Playwright | Upload → job → analysis → history |
| Deployment | Render, Vercel, Docker, GitHub Actions | API, static frontend, image, CI |

## Repository layout

```
web/
  src/
    pages/          Dashboard, History, RunDetail, HowItWorks
    components/     UploadPanel, RulesPanel, AnalysisView, FlowTable
    api.js          API calls and retry handling
    useLab.js       state, job polling, actions
  e2e/              Playwright upload flow
  playwright.config.js
api/
  src/
    app.js          Express app and middleware
    routes.js       REST surface
    pcap.js         PCAP parser and app catalogue
    job.service.js  temp files, GridFS staging, hashing, queue, worker lifecycle
    storage.js      GridFS capture storage
    analysis.js     demo/synchronous persistence
    models.js       Analysis, AnalysisJob, Rule
    workers/        parse worker
  test/             parser and API tests
  scripts/          benchmark, e2e server
  Dockerfile
engine/             original C++ DPI engine
docs/               architecture, runbook, performance, 4 ADRs
```

## Run it locally

### Prerequisites

- Node.js 22 (see `.nvmrc`)
- MongoDB running locally, or an Atlas URI
- Docker, only if you want to build the API image

### Install

```bash
npm run install:all
```

### Environment

```bash
cp api/.env.example api/.env
cp web/.env.example web/.env
```

| Name | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Yes, or local default | MongoDB connection string. |
| `PORT` | No | API port, default `4200`. |
| `CORS_ORIGIN` | No | Comma-separated browser origins. |
| `MAX_UPLOAD_BYTES` | No | Upload cap, default `8388608`. |
| `ANALYZE_CONCURRENCY` | No | Worker slots, default `1`. |
| `ANALYZE_TIMEOUT_MS` | No | Per-job timeout, default `120000`. |
| `ADMIN_TOKEN` | No | Operator token for rules and deletion. |
| `VITE_API_URL` | Web | Optional API origin; unset uses the Vite proxy. |
| `VITE_DEMO_ADMIN_TOKEN` | Web | Operator token the UI sends. |

### Run

```bash
npm run dev:api
npm run dev:web
```

| App | URL |
|---|---|
| Capture lab | http://localhost:5176 |
| API | http://localhost:4200 |

The API seeds default rules and one demo run when the analysis collection is empty.

## Tests

```bash
cd api
npm test          # 10 tests, in-memory MongoDB, real worker
npm run bench     # parser benchmark

cd ../web
npm run build
npm run test:e2e  # Playwright upload + history
```

The API suite covers health/readiness, demo analysis, rule changes, job upload, worker parse, content dedupe, metrics, non-PCAP rejection, operator gating, and deletion. The benchmark fails if the parsed packet count is wrong. CI runs the tests, a smaller benchmark smoke, Playwright, the web build, and a Docker build.

## Deployment

- **Frontend:** Vercel static deployment. `web/vercel.json` rewrites `/api/:path*` to the Render API and sends other paths to `index.html`.
- **API:** Render web service from `api/`, with `/api/health/ready` as the health check.
- **Database:** MongoDB Atlas, database `packetanalyzer`.
- **Container:** `api/Dockerfile` builds a Node 22 Alpine image and exposes port 4200.
- **CI:** GitHub Actions runs API tests, benchmark smoke, Playwright, web build, and Docker build.

Capture bytes are durable in GridFS, so a deploy or restart no longer strands a queued job. The Render disk is only staging. The Mongo-backed queue and GridFS still share one database, so very high upload volume should move capture objects to S3/R2 and keep only the job metadata in Mongo.

## Limits and notes

- Classic PCAP only; no pcapng.
- IPv4 only; no IPv6, fragmentation, or TCP reassembly.
- TLS is not decrypted. Only the ClientHello SNI is visible.
- The parser stores summaries, not raw payloads.
- The queue is MongoDB-backed and claimed atomically, so multiple API instances can share it. Capture bytes live in GridFS, so a restarted or different instance can process a queued job. At the 8 MB cap this is a good fit; very large captures or high upload volume would be better served by S3/R2.
- `ANALYZE_CONCURRENCY=1` is deliberate on small instances: parsing is CPU-heavy and parallel workers compete for one core.
- Persisted flows are capped at 500 and trace packets at 120; counts still reflect the whole capture.
- The demo capture is synthetic and clearly labelled; it is not live traffic.
- The Render free plan can cold-start after inactivity.

## Credits and my contribution

- Original C++ DPI engine and sample captures: preserved in `engine/` for comparison.
- The MERN rebuild, parser, worker-thread job pipeline, content dedupe, rule snapshots, React lab, tests, benchmark, Dockerfile, and deployment are the work presented in this repository.

## License

MIT. See [LICENSE](LICENSE).
