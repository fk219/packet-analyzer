# PacketAnalyzer — security and performance pass

Scope: the capture path from upload through parse, storage, dedupe, and history.

## Upload safety and operator surface

- Multer stages uploads in a temp file; the PCAP magic check rejects non-PCAP files with 400 before any storage.
- Capture bytes live in GridFS; the staging file is deleted after the store succeeds.
- Rule changes and run deletes are gated behind the operator token; the test suite covers the 401 paths.
- The public lab is read-mostly by design.

## Rate limits and validation

- General API: 120 requests/minute per IP.
- Analyze endpoints: 12 requests/minute.
- Write endpoints (rules, deletes): 20 requests/minute.
- Zod validates request schemas; JSON bodies capped; helmet enabled with a CORS allowlist.

## Data integrity and indexes

- Partial unique index on `(fileHash, rulesHash, parserVersion)` for content-addressed dedupe; demo and legacy rows without a string hash do not collide.
- Jobs indexed by `(status, createdAt)` and `fileHash` for boot requeue and dedupe lookup.
- Runs indexed by `createdAt` desc for history.
- The rule snapshot is stored with every run, so history is reproducible.

## Availability and operations

- `/api/health`, `/api/health/ready`, and `/api/metrics` report database and worker/queue state.
- OpenAPI 3.1 contract, request ids, and one structured log line per request.

## Performance

Web build output:

| Bundle | Size | Gzip |
|---|---:|---:|
| Main app entry | 212.72 kB | 66.48 kB |
| CSS | 30.99 kB | 6.55 kB |

Parser benchmark evidence (`docs/performance.md`):

| Capture | Result |
|---|---|
| 20,003 packets / 2.71 MiB | 863 ms best parse, 23,178 packets/s |
| 100.21 MiB / 740,003 packets | 2,075 ms, 356,568 packets/s, 48.29 MB/s |
| Heap after three rounds | 47.2 MB |

The worker moves the CPU-bound parse off the API event loop; it does not make a single parse faster, and the docs say so.

## Cold start

The free-tier API sleeps; the readiness endpoint returns 200 only when MongoDB is connected. Warm the API before a live review. A queued job survives a wake because the bytes and job row are durable.

## Findings

- **No critical authorization or validation gap found** on the reviewed path; operator gating and the non-PCAP rejection are tested.
- GridFS is the right call for restart safety at this scale; an object store would reduce database load if captures grow.
- Next step: stream parse progress over SSE instead of polling, and make flow/trace caps configurable.

## Verification commands

```bash
npm test
npm run build
npm run bench
```

## Live LCP check

Measured on the live site at 1440x900, warm: LCP 1.84 s - inside the 2.5 s threshold.
