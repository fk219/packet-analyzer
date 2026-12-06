# ADR 004: Store captures in GridFS

## Context

ADR 001 moved uploads to a temp file so parsing could run in a worker thread without holding the capture in memory. That solved event-loop blocking, but the temp file lived on the API instance that received the upload. Render's free instance has an ephemeral disk, so a deploy or restart could leave a queued job pointing at a missing file. A second API instance could not process another instance's job.

## Decision

Keep the temp file as a short-lived staging area, then write the capture bytes to MongoDB GridFS before the job is created. The `AnalysisJob` stores the GridFS `storageId` instead of relying on a local path. A worker downloads the object to a fresh temp file, parses it, and deletes both the staged file and the GridFS object.

The job model still accepts `filePath` for jobs created before this change. New jobs use `storageId`; resume-on-boot and any API instance can download the same object.

## Consequences

- A restart no longer loses a queued upload.
- Multiple API instances can claim and process the same durable job queue.
- Capture bytes live in the same MongoDB deployment as the analyses. That is acceptable at the 8 MB upload cap; very large captures or high upload volume would be better served by S3/R2 with a signed upload path.
- GridFS adds one write on upload and one read before parsing. The parser benchmark still measures parsing, not transfer.
- Failed or completed jobs delete the GridFS object. A process that dies between download and cleanup can leave an orphan; a periodic orphan sweep is the next operational step.
