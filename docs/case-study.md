# PacketAnalyzer — case study

**Live:** [packetanalyzer.furqankhan.dev](https://packetanalyzer.furqankhan.dev) · **API readiness:** [packet-analyzer-api-ud0m.onrender.com/api/health/ready](https://packet-analyzer-api-ud0m.onrender.com/api/health/ready) · **Source:** [github.com/fk219/packet-analyzer](https://github.com/fk219/packet-analyzer) · **CI:** [ci.yml](https://github.com/fk219/packet-analyzer/actions/workflows/ci.yml)

![Architecture](architecture.svg)

| Proof | Where |
|---|---|
| Live lab | https://packetanalyzer.furqankhan.dev |
| Demo access | No login; upload a PCAP or run the synthetic demo capture |
| Tests | 10 API tests + web Playwright flows; `npm test` |
| Parser benchmark | 20,003 packets in 863 ms (23,178 pkt/s); 100 MiB capture at 356,568 pkt/s |
| CI | https://github.com/fk219/packet-analyzer/actions/workflows/ci.yml |

## Problem

A PCAP is not a document. Deciding what is visible without reassembly, classifying applications from a TLS handshake or DNS query alone, keeping a large parse off the API event loop, and making an old verdict reproducible after the rules change — that is the work. PacketAnalyzer exposes the classic DPI chain at every step instead of hiding it in a kernel path.

## Constraints

- The MERN rebuild preserves the original C++ engine in `engine/` for comparison.
- A large capture must not block the API event loop; parsing runs in a worker thread.
- A restart must not lose uploaded bytes or strand a queued job.
- The same file under the same rules must return the existing run, not a new one.
- History must explain itself: every run keeps the rule snapshot that was active.
- Rule changes and deletes are gated behind an operator token; the public lab is read-mostly.

## Architecture

- **Upload path:** Multer stages the capture in a temp file; the API validates the PCAP magic (4 bytes), hashes it with SHA-256, stores the bytes in GridFS, deletes the staging file, and creates a durable job.
- **Dedupe:** content-addressed on `(fileHash, rulesHash, parserVersion)`; a re-upload returns the existing run with `reused: true`.
- **Parsing:** a worker thread runs `parsePcap` with progress messages every 5,000 packets, so a 100 MB parse never blocks the event loop.
- **Classification:** TLS ClientHello SNI, DNS query names, and HTTP Host headers matched against an 18-app catalogue.
- **Flows:** five-tuple flows track packets, bytes, app, domain, first/last timestamp, and blocked state.
- **Rule snapshot:** blocked apps, domain substrings, and source IPs are stored with every run; changing rules changes the next analysis, not history.
- **Jobs:** `POST /api/analyze` returns 202 with a job id; the client polls `GET /api/jobs/:id`. Queued and processing jobs are requeued on boot and download their capture from GridFS.
- **Demo:** the API generates a valid synthetic PCAP — 22 packets across known apps, DNS queries, and an HTTP request.

## Failure handling

1. **Not a PCAP:** the magic check rejects the file with 400 before any storage.
2. **Crash mid-parse:** the job row records progress and attempts; boot requeues queued and processing jobs and re-reads the bytes from GridFS.
3. **Duplicate upload:** the partial unique index on `(fileHash, rulesHash, parserVersion)` makes the dedupe race-safe.
4. **Rule abuse:** `PUT /api/rules` and run deletes require the operator token.
5. **Database outage:** `/api/health`, `/api/health/ready`, and `/api/metrics` report the state.

## Tests and evidence

- **10 API tests**: parser formats, health/readiness with catalogue, demo capture run, rules applied to the next run, upload → queue → worker → dedupe, metrics, non-PCAP rejection, operator gating.
- Playwright flows cover upload, demo, history, and run detail.
- **Parser benchmark** (`docs/performance.md`): 20,003-packet synthetic capture in 863 ms best-of-three (23,178 packets/s); a 100.21 MiB / 740,003-packet capture parsed in 2,075 ms (356,568 packets/s, 48.29 MB/s).
- `npm test` in `api/`; `npm run build` for the web lab.

## Trade-offs

- **Worker thread, not a parse cluster.** One CPU-bound parse per worker; throughput per capture is unchanged, the API event loop stays free.
- **GridFS for capture bytes.** Durable and restart-safe; a dedicated object store would be cheaper at scale.
- **Flows capped at 500 and trace at 120.** Keeps documents bounded; a research tool would need configurable limits.
- **Operator token for writes.** Honest for a public lab; a multi-user product needs accounts.
- **App catalogue is fixed at 18.** Extensible, but classification is signature-based, not heuristic.

## What I would change next

- Stream parse progress to the client over SSE instead of polling.
- Add IPv6 to the parser alongside the existing IPv4 path.
- Make flow/trace caps configurable per capture size.
- Add a rule-diff view between two runs.

## Review path

Use the [90-second walkthrough](walkthrough.md) and the [security and performance pass](security-performance.md).
