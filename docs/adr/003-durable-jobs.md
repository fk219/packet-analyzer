# ADR 003: Durable analysis jobs with resume-on-boot

## Context

The original API returned the run only after parsing finished. A caller had no way to see progress, a worker crash could lose the upload, and a deploy during parsing left the request hanging. The API also could not explain why a capture failed after the response was gone.

## Decision

Create an `AnalysisJob` document before enqueuing work. It records the file hash, rules hash, parser version, filename, temp path, size, status, progress, processed packets, attempts, error, run id, and timing. The upload endpoint returns `202` with the job. The client polls `GET /api/jobs/:id`.

On boot, `resumeQueuedJobs()` finds `queued` and `processing` jobs, resets processing jobs to queued, and re-enqueues them. A missing temp file marks the job failed with a visible error. A worker error or timeout marks it failed. A successful analysis sets the run id and progress 100.

## Consequences

- Uploads return immediately and progress is observable.
- A deploy can resume work instead of losing it, provided the temp file still exists on the instance.
- Jobs are process-local: a different instance cannot resume another instance's temp path. A production system needs shared object storage and a durable queue.
- Failed jobs keep an audit trail instead of vanishing with the HTTP response.
