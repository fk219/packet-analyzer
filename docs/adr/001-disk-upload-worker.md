# ADR 001: Upload to disk and parse in a worker thread

## Context

The original upload path used `multer.memoryStorage()`. An 8 MB capture was held as a Buffer inside the Express process, and `parsePcap` ran synchronously on the event loop. A large capture blocked health checks, uploads, and every other request for the duration of the parse. Memory use scaled with concurrent uploads.

## Decision

Stream uploads to a unique file under the OS temp directory with `multer.diskStorage()`. Validate the four-byte PCAP magic from disk, compute a SHA-256 file hash from a stream, then hand the temp path to a `worker_threads` worker. The worker reads the file, parses it, and posts progress and the result back. The API persists the result and deletes the temp file.

A small in-process queue limits concurrency (`ANALYZE_CONCURRENCY`, default 1). A timeout (`ANALYZE_TIMEOUT_MS`, default 120 seconds) terminates the worker and marks the job failed.

## Consequences

- The API event loop stays responsive during parsing.
- The upload is never fully buffered in the API process; only the worker holds the capture.
- Temp files must be cleaned up on success, failure, timeout, and validation failure. The job service handles all four.
- Worker startup adds a small fixed cost per job (tens of milliseconds). The benchmark measures the parser directly, not the worker handshake.
- A multi-instance deployment would need shared queue semantics; the current queue is process-local.
