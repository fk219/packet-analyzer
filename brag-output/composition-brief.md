# Hyperframes Composition Brief: PacketAnalyzer

## Objective
Create a short launch-style brag video for PacketAnalyzer with voiceover and captions.

## Output
- Composition directory: `E:\FKodeLabs\Portfolio Projects\PacketAnalyzer\brag-output\composition\`
- Rendered video: `E:\FKodeLabs\Portfolio Projects\PacketAnalyzer\brag-output\brag.mp4`
- Format: landscape — 1920×1080
- Duration: ~21s (flex to VO; never past 25s)

## Source Material
- Project root: `E:\FKodeLabs\Portfolio Projects\PacketAnalyzer`
- Primary files read: `README.md`, `docs/case-study.md`, `web/src/styles.css`
- Product name: PacketAnalyzer
- Tagline / strongest claim: "The DPI chain, out in the open." — reproducible runs; 23,178 pkt/s in a worker
- Key UI or visual moment to recreate: the upload gate checks and the worker-thread parse
- Copy that must appear verbatim:
  - "reused: true"
  - "23,178 pkt/s"
  - "The DPI chain, out in the open."

## Creative Direction
- Tone preset: app-store
- Creative direction: a network lab at night — deep cyan black, cyan scanlines, lime verdicts
- Interpretation: precise terminal energy; every number real
- Angle: the chain exposed; reproducibility the payoff
- Hook: "A PCAP is not a document."
- Outro: "PacketAnalyzer. The DPI chain, out in the open."
- Avoid: hacker-movie clichés, invented numbers

## Visual Identity
- Background: #071018; panel #0a1720 / #0d1e29; line #17303c
- Text: #e9f7f8; muted #7f9ba6
- Accent: #58e1ff (cyan), #c7ff5e (lime), #ffb45e (amber), #ff6b6b (red)
- Fonts: Inter (display + body), IBM Plex Mono (data)
- Visual references: terminal rows, gate checklist, progress bar, flow list

## Storyboard
1. Hook — 3.0s — "A PCAP is not a document." + cyan underline
2. The gate — 5.0s — magic / sha-256 / reused: true
3. The parse — 4.6s — progress bar; 20,003 packets · 863 ms; 23,178 pkt/s
4. Classify + snapshot — 5.2s — SNI/DNS/HTTP rows; rules snapshot card
5. Outro — 3.2s — "PacketAnalyzer." / "The DPI chain, out in the open."

## Audio
- Audio role: clean techy bed
- Audio arc: clean → procedural → mechanical → payoff → fade
- Music: `assets/music/happy-beats-business-moves-vol-12-by-ende-dot-app.mp3`
- Music treatment: volume ~0.12, fade out last 1.5s
- Music cue guidance: detect via `npx hyperframes beats`; lock the reused verdict and the pkt/s land
- Audio-reactive treatment: none
- Audio-coupled moments:
  - Scene 1 — underline tick
  - Scene 2 — tick per check
  - Scene 3 — ticks while the bar grows
  - Scene 4 — tick per row
  - Scene 5 — low landing
- SFX selection guidance: soft terminal ticks
- SFX analysis guidance: brag skill `assets/sfx/sfx-analysis.md`
- Audio files: music → `composition/assets/music/`; VO → `composition/assets/voiceover.wav`

## Voiceover
- Enabled. `af_heart` via `npx hyperframes tts`; script in brag-plan.md

## Captions
- Five drops bottom-left synced to VO (text in brag-plan.md § Captions)

## Hyperframes Instructions
Load `hyperframes`, `hyperframes-registry`, `hyperframes-cli`, `media-use`.

Requirements:
- Real UI recreation: gate rows + parse counters + flow rows
- Text readable; floors honored
- 15–25s; flex to VO
- Music/SFX layer; music ducks
- Beat locks: reused verdict + pkt/s land (±0.15s)
- No audio-reactive
- Fonts: Inter / IBM Plex Mono (auto-resolved)
- `hyperframes check` before render — fix every error including contrast
- Local only
