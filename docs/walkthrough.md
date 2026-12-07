# PacketAnalyzer — 90-second walkthrough

**Demo access:** no login. Upload a PCAP or run the synthetic demo capture.

Open [packetanalyzer.furqankhan.dev](https://packetanalyzer.furqankhan.dev) beforehand so the free-tier API is awake. The [readiness endpoint](https://packet-analyzer-api-ud0m.onrender.com/api/health/ready) tells you when it is up.

| Time | What to show | What to say |
|---|---|---|
| 0:00–0:10 | Capture lab | “This is a browser lab for classic PCAP captures. The DPI chain is exposed at every step — link layer, IPv4, TCP/UDP, SNI/DNS/Host, app catalogue, flows, rules.” |
| 0:10–0:25 | Run the demo capture | “The API generates a valid synthetic PCAP. Uploads stage to disk, get a SHA-256 content hash, and the bytes go to GridFS — a restart never loses them.” |
| 0:25–0:40 | Analysis view | “Application identification comes from TLS SNI, DNS query names, and HTTP Host headers. Flows fold on the five-tuple with packets, bytes, and blocked state.” |
| 0:40–0:55 | Toggle a rule → analyze again | “Rules apply to the next capture, and every run keeps the rule snapshot that was active. An old run still explains the verdict it was given.” |
| 0:55–1:10 | Re-upload the same file | “Dedupe is content-addressed on file hash plus rules hash plus parser version — the same file under the same rules returns the existing run.” |
| 1:10–1:25 | Metrics / history | “/api/metrics reports worker and queue state. History stores summaries, flows, domains, and traces with the rule snapshot.” |
| 1:25–1:30 | Close | “The benchmark: a 100 MiB capture parses at 356,568 packets per second in a worker thread, off the API event loop.” |

## If asked for the hardest part

Restart safety. A queued capture must survive an API restart. The job row is durable, the bytes live in GridFS, and boot requeues queued and processing jobs by re-downloading the capture. The test suite covers the full upload → queue → worker → dedupe path.
