# PacketAnalyzer — film v2 (real product footage)

## Why v2 exists
v1 explained the app with text cards. v2 captures the running lab at 4K, runs the demo analysis on camera, and cuts to the decoded numbers.

## Source footage
Captured with Playwright at 1920×1080 @2× DPR from https://packetanalyzer.furqankhan.dev:
- `01-lab.png` — capture lab with the rule board
- `02-run.png` — demo capture analysed, live preview chart
- `03-flows.png` — decoded stats band and application breakdown

## Structure (21.2s)
| Beat | In | Footage | Camera |
|---|---|---|---|
| 1 | 0.0 | lab | slow push 1.00 → 1.10, drift up |
| 2 | 3.6 | live preview | push 1.00 → 1.34 onto the chart |
| 3 | 7.4 | intertitle | "Who is talking." 1.4s |
| 4 | 8.8 | stats band | pull back 1.46 → 1.20 |
| 5 | 12.5 | app breakdown | tilt 1.50 → 1.62 down the ranked list |
| 6 | 16.8 | outro | wordmark on black |

## Narration (am_michael, 0.95×)
> Every packet on the wire is doing something. Most tools tell you how much traffic there is. This one tells you who. Twenty-two packets. Eighteen applications. Four refused before they left. No payloads stored — just the conversation. PacketAnalyzer. The wire, in plain sight.

## Numbers in the film
All from the app's own demo run: 22 packets · 22 flows · 4 blocked · 18 applications · 2.5s capture span.

## v3 — the product demo
Added real interaction footage recorded with Playwright (`recordVideo`) at 1080p, with a synthetic cursor so the click is visible:

- **FolioFind** — click the search field, type "gatsby", watch eight copies collapse to one. Trimmed 2.2-7.4s of the capture, 1.2x.
- **PacketAnalyzer** — press "Analyze demo capture", then a smooth scroll through the decoded results and the application breakdown. Trimmed 6.6-11.0s, 1.1x.

Narration was rewritten to match the on-screen action. The demo beat sits between the hero and the first intertitle, so the film reads: product → product in use → claim → detail → brand.
