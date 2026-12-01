# ADR 002: Content-addressed, rule-aware deduplication

## Context

Uploading the same capture twice produced two analyses and two full flow arrays. The lab also stores the rules that were active for a run, so the same file under different rules is a genuinely different analysis. A cache keyed only by filename or size would be wrong.

## Decision

Key an analysis by three values:

- SHA-256 of the uploaded file bytes;
- SHA-256 of the normalized rule set (sorted blocked apps, domains, IPs);
- parser version.

A partial unique index on `{ fileHash, rulesHash, parserVersion }` enforces the key for uploads. Before creating a job, the API looks for an existing analysis with the same key. A hit deletes the temp file and returns `{ reused: true, run }` with HTTP 200. A miss creates a job and returns HTTP 202.

Demo runs deliberately leave `fileHash` null so the demo can be replayed without violating the index. Parser changes increment `PARSER_VERSION`, which invalidates old cached results.

## Consequences

- Re-uploading a capture with unchanged rules costs one hash and one indexed lookup.
- Rule changes produce a new analysis, which is the correct behaviour.
- The unique index is partial so demo rows and legacy rows without a hash do not collide.
- A parser change necessarily re-parses old captures; the key makes that explicit rather than serving stale results.
