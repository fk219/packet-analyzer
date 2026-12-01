# PacketAnalyzer architecture

## Goal

Turn a classic PCAP capture into an explainable DPI record: decoded packets, application guesses, five-tuple flows, blocked verdicts, and the exact rule set that produced them. The lab is a browser instrument, not a production network tap.

## Runtime shape

```
React lab (Vercel)
   │ POST /api/analyze            multipart capture
   │ GET  /api/jobs/:id           progress / status
   │ GET  /api/runs, /api/runs/:id
   ▼
Express API (Render)
   │ helmet, CORS, 1 MB JSON cap, request id, rate limits
   ├─ multer diskStorage      stream to OS temp file
   ├─ magic check             read 4 bytes, reject non-PCAP early
   ├─ SHA-256                 stream the file
   ├─ dedupe lookup           fileHash + rulesHash + parserVersion
   ├─ AnalysisJob             queued row
   ▼
In-process queue (ANALYZE_CONCURRENCY)
   │  Worker thread
   │    read file -> parsePcap -> progress messages -> result
   ▼
Analysis document (MongoDB)
   ├─ summary, apps, domains, flows (max 500), trace (max 120)
   ├─ parseMs, fileSize, linkType, rule snapshot
   └─ jobId, fileHash, rulesHash, parserVersion
```

The demo path is synchronous because it parses a 22-packet synthetic capture. Uploads always go through the job queue and worker.

## Data model

| Collection | Purpose | Indexes |
|---|---|---|
| `analyses` | One parsed capture: summary, flows, apps, domains, trace, rule snapshot | `createdAt` desc; partial unique `(fileHash, rulesHash, parserVersion)` |
| `analysisjobs` | Upload lifecycle, progress, error, run id, timings | `status + createdAt`, `fileHash`, `createdAt` |
| `rules` | Default rule set | `key` unique |

The unique analysis index only applies to rows with a string `fileHash`, so demo and legacy rows do not collide.

## Parse pipeline

1. Accept one multipart file, capped by `MAX_UPLOAD_BYTES` (8 MB default).
2. Stream it to `os.tmpdir()/packetanalyzer/<uuid>-<name>`.
3. Read the first four bytes and accept only classic PCAP magic values; reject pcapng.
4. Hash the file and normalize/hash the rules.
5. If an analysis with the same key exists, delete the temp file and return it with `reused: true`.
6. Otherwise create a job and enqueue it.
7. A worker thread reads the file and runs `parsePcap`, emitting progress every 5,000 packets.
8. On completion, the API writes the analysis, sets the job to ready, and deletes the temp file.
9. On worker error, timeout, missing file, or persistence error, the job is marked failed and the temp file is removed.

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
| Worker parse error | Job `failed`, error saved, temp file deleted |
| Worker timeout | Worker terminated, job `failed`, temp file deleted |
| Missing temp file on resume | Job `failed` with a visible error |
| MongoDB write failure | Job `failed`; the temp file is deleted |
| API restart | Queued/processing jobs are requeued if the temp file still exists |

## Observability

- `x-request-id` on every response.
- One JSON log line per request with method, path, status, duration.
- `GET /api/health` liveness and database state.
- `GET /api/health/ready` Mongo ping plus queue depth.
- `GET /api/metrics` job counts, queue depth, parser p50/p95, run/packet/byte totals.
- `Analysis.parseMs` and `AnalysisJob.durationMs` separate parser time from end-to-end time.

## Limits

- The queue and temp files are process-local. A multi-instance deployment needs shared object storage and a durable queue.
- The API stores summaries, not raw payloads.
- The parser is single-threaded per capture; concurrency is limited by `ANALYZE_CONCURRENCY`.
- 500 flows and 120 trace packets are persisted per run; larger captures are truncated in the stored view, not in the counts.
- See `performance.md` for the measured parser throughput and caveats.
