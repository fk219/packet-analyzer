# Brag Plan: PacketAnalyzer

## What is this app?
A browser lab for the classic DPI chain: upload a PCAP, and the API validates the magic (4 bytes), hashes and stores the bytes in GridFS, parses in a worker thread, classifies apps from TLS SNI / DNS / HTTP alone, applies a rule snapshot, and makes every run reproducible — same file, same rules, same run.

## The angle
A PCAP is not a document — so the chain is exposed at every step instead of hidden in a kernel path. Reproducibility is the payoff: verdicts survive rule changes.

## Hook (first 2-3 seconds)
"A PCAP is not a document." on the deep cyan grid.

## Key moments (the middle)
- The gate: magic check → SHA-256 → content-addressed dedupe ("reused: true" on a re-upload).
- The parse: worker-thread progress, "20,003 packets · 863 ms · 23,178 pkt/s" — event loop unblocked.
- Classification: flow rows tagged from the handshake alone (TLS SNI, DNS query, HTTP Host).
- The snapshot: every run keeps its rule snapshot; changing rules changes the next analysis, not history.

## Outro / punchline
"PacketAnalyzer." then "The DPI chain, out in the open."

## User flow worth showing
Upload → gate (magic, hash, dedupe) → worker parse → classify → rule snapshot → reproducible run.

## Voiceover script
1. "A PCAP is not a document." (~2.6s)
2. "The magic is four bytes. The same file under the same rules returns the same run." (~5s)
3. "Parsing runs in a worker — twenty-three thousand packets a second, off the event loop." (~5s)
4. "Classified from the handshake alone — and history keeps the rules, so a verdict reproduces." (~5s)
5. "PacketAnalyzer. The DPI chain, out in the open." (~3.4s)

## Tone
- Preset: app-store
- Creative direction: a network lab at night — deep cyan black, cyan scanlines, lime verdicts
- Interpretation: precise terminal energy; every number real

## Format: landscape — 1920×1080
## Duration: ~21s (flex to VO)

## Visual identity (from the project)
- Background: #071018; panel #0a1720 / #0d1e29; line #17303c
- Text: #e9f7f8 (ink); muted #7f9ba6
- Accent: #58e1ff (cyan), #c7ff5e (lime), #ffb45e (amber), #ff6b6b (red)
- Fonts: Inter (display + body), IBM Plex Mono (data)
- Strongest visual element: the parse numbers and the dedupe verdict

## Share copy (draft)
PacketAnalyzer: the classic DPI chain in the open. Magic-checked uploads dedupe content-addressed, parse in a worker at 23,000+ packets a second off the event loop, classify apps from the TLS handshake alone, and keep a rule snapshot with every run — same file, same rules, same verdict.

## Audio direction
- Role: clean techy bed
- Music: happy-beats-business-moves-vol-12
- Music treatment: volume ~0.12, fade out last 1.5s
- Music cue guidance: detect via `npx hyperframes beats`; lock the reused verdict and the parse-completion tick
- Audio-reactive treatment: none
- SFX posture: soft ticks; terminal clicks
- Audio-coupled moments: gate checks, reused verdict, progress ticks, snapshot land
- Restraint rule: lab restraint

## Captions (drops, bottom-left)
1. "A PCAP is not a document."
2. "Same file, same rules, same run."
3. "23,178 packets a second."
4. "History keeps the rules."
5. "The chain, out in the open."

## Storyboard

### Scene 1 — Hook — 3.0s
Deep cyan grid. "A PCAP is not a document." ink with a cyan underline draw. VO 1. Caption 1.
Sequential/interaction: none
Audio intent: clean open
Audio-coupled idea: underline tick
Music: low
Transition mood: clean → Scene 2

### Scene 2 — The gate — 5.0s
Kicker "UPLOAD GATE". Three gate rows check off one by one: "magic · 0a0d0d0a ✓", "sha-256 → a3f9c1…", "dedupe → reused: true" (lime). Sub-line: "same file, same rules, same run". VO 2. Caption 2.
Sequential/interaction: yes — three checks
Audio intent: procedural
Audio-coupled idea: tick per check
Music: continues
Transition mood: clean → Scene 3

### Scene 3 — The parse — 4.6s
Kicker "WORKER THREAD". A progress bar fills; counters type: "20,003 packets · 863 ms". A lime metric lands: "23,178 pkt/s". Sub-line: "event loop unblocked". VO 3. Caption 3.
Sequential/interaction: yes — bar, counters
Audio intent: mechanical energy
Audio-coupled idea: ticks while bar grows
Music: continues
Transition mood: clean → Scene 4

### Scene 4 — Classify + snapshot — 5.2s
Kicker "CLASSIFY · SNAPSHOT". Three flow rows land: "TLS SNI → whatsapp", "DNS → spotify.com", "HTTP Host → news.ycombinator.com", each with an app tag. A snapshot card: "rules snapshot · v3 · stored with the run". Sub-line: "changing rules changes the next analysis, not history". VO 4. Caption 4.
Sequential/interaction: yes — rows, snapshot
Audio intent: the payoff
Audio-coupled idea: tick per row
Music: low
Transition mood: soft → Scene 5

### Scene 5 — Outro — 3.2s
"PacketAnalyzer." + "The DPI chain, out in the open." VO 5. Caption 5. Music fades.
Sequential/interaction: none
Audio intent: resolution
Audio-coupled idea: low landing
Music: fades

**Music mood for this video:** clean, techy
**Audio summary:** quiet bed; gate checks and the snapshot are the accents.
