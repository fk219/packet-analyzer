# PacketAnalyzer architecture

## Goal

Turn a classic PCAP capture into an explainable DPI record: decoded packets, application guesses, five-tuple flows, blocked verdicts, and the exact rule set that produced them. The lab is a browser instrument, not a production network tap.

## Runtime shape

```
React lab (Vercel)
   â”‚ POST /api/analyze            multipart capture
   â”‚ GET  /api/jobs/:id           progress / status
   â”‚ GET  /api/runs, /api/runs/:id
   â–¼
Express API (Render)
   â”‚ helmet, CORS, 1 MB JSON cap, request id, rate limits
   â”œâ”€ multer diskStorage      stream to OS temp file
   â”œâ”€ magic check             read 4 bytes, reject non-PCAP early
   â”œâ”€ SHA-256                 stream the file
   â”œâ”€ dedupe lookup           fileHash + rulesHash + parserVersion
   â”œâ”€ AnalysisJob             queued row
   â–¼
Mongo-backed claim queue (ANALYZE_CONCURRENCY)
   â”‚  Worker thread
   â”‚    read file -> parsePcap -> progress messages -> result
   â–¼
Analysis document (MongoDB)
   â”œâ”€ summary, apps, domains, flows (max 500), trace (max 120)
   â”œâ”€ parseMs, fileSize, linkType, rule snapshot
   â””â”€ jobId, fileHash, rulesHash, parserVersion
```

The demo path is synchronous because it parses a 22-packet synthetic capture. Uploads always go through the job queue and worker.

## Data model

| Collection | Purpose | Indexes |
|---|---|---|
| `analyses` | One parsed capture: summary, flows, apps, domains, trace, rule snapshot | `createdAt` desc; partial unique `(fileHash, rulesHash, parserVersion)` |
| `analysisjobs` | Upload lifecycle, progress, error, run id, timings, GridFS capture id | `status + createdAt`, `fileHash`, `createdAt` |
| `rules` | Default rule set | `key` unique |

The unique analysis index only applies to rows with a string `fileHash`, so demo and legacy rows do not collide.

## Parse pipeline

1. Accept one multipart file, capped by `MAX_UPLOAD_BYTES` (8 MB default).
2. Stream it to `os.tmpdir()/packetanalyzer/<uuid>-<name>`.
3. Read the first four bytes and accept only classic PCAP magic values; reject pcapng.
4. Hash the file and normalize/hash the rules.
5. If an analysis with the same key exists, delete the staging file and return it with `reused: true`.
6. Store the capture bytes in GridFS, create a job with the GridFS `storageId`, delete the staging file, and enqueue it.
7. A worker thread downloads the GridFS object to a fresh temp file and runs `parsePcap`, emitting progress every 5,000 packets.
8. On completion, the API writes the analysis, sets the job to ready, and deletes the temp file and GridFS object.
9. On worker error, timeout, missing object, or persistence error, the job is marked failed and the staged files are removed.

## Parser scope

Supported: classic PCAP, little/big endian, micro/nanosecond timestamp magic, Ethernet with one VLAN tag, raw IPv4 link types, Linux cooked capture (SLL) offset, IPv4, TCP, UDP, TLS ClientHello SNI, DNS queries, HTTP Host.

Not supported: pcapng, IPv6, IP fragments, TCP reassembly across packets, TLS decryption, payload storage, and arbitrary application protocols. An SNI or Host header is only visible when it appears in a single packet.

## Rules

The default set blocks TikTok, BitTorrent, `example.com`, and no IPs. Rules are matched as:

- app: exact catalogue label;
- domain: case-insensitive substring;
- IP: exact source address.

The active normalized rule set is stored with the analysis, so changing rules later does not rewrite history.

## Failure behaviour

| Failure | Behaviour |
|---|---|
| Non-PCAP upload | 400 before a job is created; temp file deleted |
| Oversized upload | Multer 400; partial file cleaned by the error middleware |
| Duplicate capture + rules | 200 with the existing run, no new job |
| Worker parse error | Job `failed`, error saved, temp file and GridFS object deleted |
| Worker timeout | Worker terminated, job `failed`, temp file and GridFS object deleted |
| Missing GridFS object on resume | Job `failed` with a visible error |
| MongoDB write failure | Job `failed`; the capture objects are deleted |
| API restart | Queued/processing jobs are requeued and download the capture from GridFS |

## Observability

- `x-request-id` on every response.
- One JSON log line per request with method, path, status, duration.
- `GET /api/health` liveness and database state.
- `GET /api/health/ready` Mongo ping plus queue depth.
- `GET /api/metrics` job counts, queue depth, parser p50/p95, run/packet/byte totals.
- `Analysis.parseMs` and `AnalysisJob.durationMs` separate parser time from end-to-end time.

## Limits

- The queue is MongoDB-backed and claimed atomically, and captures are stored in GridFS. Any API instance can download and process a queued job. At very high upload volume, move capture objects to S3/R2 and keep only job metadata in Mongo.
- The API stores summaries, not raw payloads.
- The parser is single-threaded per capture; concurrency is limited by `ANALYZE_CONCURRENCY`.
- 500 flows and 120 trace packets are persisted per run; larger captures are truncated in the stored view, not in the counts.
- See `performance.md` for the measured parser throughput and caveats.
