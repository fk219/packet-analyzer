# PacketAnalyzer performance

Measured on 30 November 2026 with `api/scripts/benchmark.js`.

## Setup

| Item | Value |
|---|---|
| Runtime | Node.js 22, Windows 11 |
| Capture | 20,003 packets, 2,840,351 bytes (2.71 MiB), 20,003 five-tuple flows |
| Composition | 20,000 synthetic TLS ClientHello packets across eight hosts, plus two DNS queries and one HTTP request |
| Rules | Block TikTok, block `example.com` |
| Rounds | 3 parses of the same buffer |
| Metric | Synchronous `parsePcap` time, best of three |

## Results

| Metric | Result |
|---|---:|
| Best parse | **863.02 ms** |
| Mean parse | **948.99 ms** |
| Throughput | **23,178 packets/s** |
| Throughput | **3.14 MB/s** |
| Heap after three rounds | 47.2 MB |
| Parsed packets | 20,003 / 20,003 |

## 100 MB capture

Run on 5 December 2026 with a 100.21 MiB synthetic capture:

```bash
BENCH_PACKETS=740000 BENCH_FLOWS=512 BENCH_ROUNDS=1 \
  node --max-old-space-size=4096 scripts/benchmark.js
```

| Metric | Result |
|---|---:|
| Capture | **100.21 MiB**, 740,003 packets |
| Flows | 2,563 |
| Parse | **2,075.35 ms** |
| Throughput | **356,568 packets/s** |
| Throughput | **48.29 MB/s** |
| Heap after run | 17.7 MB |

`BENCH_FLOWS=512` makes the synthetic traffic reuse a bounded source-port set, which is closer to a real capture than one unique flow per packet. The 20,003-packet run above still uses one flow per packet and is retained as the worst-case flow-aggregation number.

## Interpretation

- The parser is CPU-bound and single-threaded. The worker thread moves that cost off the API event loop; it does not make one capture parse faster.
- Flow aggregation dominates memory and time: 20,003 packets produce 20,003 distinct flows because each synthetic packet gets a unique source port. Real captures with repeated connections produce far fewer flows.
- The API stores at most 500 flows and 120 trace packets per analysis, so the persisted document is much smaller than the in-memory flow map.
- Upload, hashing, worker startup, Mongo persistence, and the HTTP round trip are excluded. The end-to-end job duration is visible in `AnalysisJob.durationMs` and `/api/metrics`.
- These numbers describe one machine and one synthetic capture. They are not a claim about arbitrary PCAPs, encrypted traffic, or multi-gigabyte captures.
