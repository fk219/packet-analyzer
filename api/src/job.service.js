import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, stat, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { config } from './config.js';
import { Analysis, AnalysisJob, PARSER_VERSION } from './models.js';
import { getRules, rulesHash } from './rules.js';
import { deleteCapture, downloadCapture, putCapture, STORAGE_KIND } from './storage.js';

const TEMP_DIR = path.join(os.tmpdir(), 'packetanalyzer');
let active = 0;
let indexesReady = null;

const ensureIndexes = () => {
  indexesReady ||= Promise.all([Analysis.init(), AnalysisJob.init()]);
  return indexesReady;
};

const serialize = (doc) => {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const { _id, __v, filePath, ...rest } = plain;
  return { id: String(_id), ...rest };
};

export async function ensureTempDir() {
  await mkdir(TEMP_DIR, { recursive: true });
  return TEMP_DIR;
}

export const tempPathFor = (filename = 'capture.pcap') =>
  path.join(TEMP_DIR, `${crypto.randomUUID()}-${String(filename).replace(/[^\w.-]/g, '_')}`);

export async function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

export async function hasPcapMagic(filePath) {
  const handle = await open(filePath, 'r').catch(() => null);
  if (!handle) return false;

  try {
    const header = Buffer.alloc(4);
    const { bytesRead } = await handle.read(header, 0, 4, 0);
    if (bytesRead < 4) return false;
    const magic = header.readUInt32LE(0);
    return [0xa1b2c3d4, 0xd4c3b2a1, 0xa1b23c4d, 0x4d3cb2a1].includes(magic);
  } catch {
    return false;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

export async function cleanupFile(filePath) {
  if (!filePath) return;
  await unlink(filePath).catch(() => undefined);
}

export const serializeJob = (doc) => {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const { _id, __v, filePath, storageId, ...rest } = plain;
  return { id: String(_id), ...rest };
};

export async function createJob({ filePath, filename, fileSize }) {
  await ensureIndexes();
  const rules = await getRules();
  const rulesKey = rulesHash(rules);
  const fileHash = await hashFile(filePath);

  const existing = await Analysis.findOne({
    fileHash,
    rulesHash: rulesKey,
    parserVersion: PARSER_VERSION
  }).lean();

  if (existing) {
    await cleanupFile(filePath);
    return { reused: true, run: serialize(existing) };
  }

  let storageId;
  try {
    storageId = await putCapture(filePath, filename, {
      fileHash,
      fileSize,
      rulesHash: rulesKey
    });

    const job = await AnalysisJob.create({
      fileHash,
      rulesHash: rulesKey,
      parserVersion: PARSER_VERSION,
      filename,
      filePath: '',
      storageId,
      fileSize,
      status: 'queued'
    });

    await cleanupFile(filePath);
    pump();
    return { reused: false, job: serializeJob(job) };
  } catch (error) {
    if (storageId) await deleteCapture(storageId).catch(() => undefined);
    await cleanupFile(filePath);
    throw error;
  }
}

/**
 * Claim exactly one queued job with an atomic MongoDB update. Multiple API
 * instances can run this safely; only one receives the transition to
 * `processing`.
 */
export async function claimNextJob() {
  return AnalysisJob.findOneAndUpdate(
    { status: 'queued' },
    {
      $set: { status: 'processing', startedAt: new Date(), progress: 0 },
      $inc: { attempts: 1 }
    },
    { new: true, sort: { createdAt: 1 } }
  );
}

function pump() {
  while (active < Math.max(1, config.analyzeConcurrency)) {
    active += 1;
    void processNextJob()
      .then((worked) => {
        active -= 1;
        if (worked) pump();
      })
      .catch(() => {
        active -= 1;
      });
  }
}

async function processNextJob() {
  const claimed = await claimNextJob();
  if (!claimed) return false;
  await runJob(claimed._id.toString(), claimed);
  return true;
}

async function runJob(jobId, claimedJob = null) {
  const job = claimedJob ?? (await AnalysisJob.findById(jobId));
  if (!job) return;

  const startedAt = job.startedAt?.getTime?.() ?? Date.now();
  job.status = 'processing';
  job.progress = 0;
  await job.save();

  let localPath = job.filePath;

  try {
    if (job.storageId) {
      localPath = tempPathFor(job.filename);
      await downloadCapture(job.storageId, localPath);
    } else {
      const info = await stat(job.filePath);
      if (!info.isFile()) throw new Error('Capture file is no longer available');
    }
  } catch (error) {
    job.status = 'failed';
    job.error = error.message;
    job.finishedAt = new Date();
    job.durationMs = Date.now() - startedAt;
    await job.save();
    await cleanupFile(localPath).catch(() => undefined);
    await deleteCapture(job.storageId).catch(() => undefined);
    return;
  }

  const rules = await getRules();
  let worker;
  let settled = false;

  const cleanupCapture = async () => {
    if (localPath) await cleanupFile(localPath).catch(() => undefined);
    if (job.storageId) await deleteCapture(job.storageId).catch(() => undefined);
  };

  const finish = async (error, payload) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);

    if (error) {
      job.status = 'failed';
      job.error = error.message || String(error);
      job.finishedAt = new Date();
      job.durationMs = Date.now() - startedAt;
      await job.save();
      await cleanupCapture();
      return;
    }

    try {
      let doc;
      try {
        doc = await Analysis.create({
          ...payload.result,
          source: 'upload',
          fileHash: job.fileHash,
          rulesHash: job.rulesHash,
          parserVersion: PARSER_VERSION,
          parseMs: payload.parseMs,
          jobId: job._id
        });
      } catch (createError) {
        if (createError?.code !== 11000) throw createError;
        doc = await Analysis.findOne({
          fileHash: job.fileHash,
          rulesHash: job.rulesHash,
          parserVersion: PARSER_VERSION
        });
      }

      job.status = 'ready';
      job.progress = 100;
      job.processedPackets = payload.result.packetCount;
      job.runId = doc?._id || null;
      job.durationMs = Date.now() - startedAt;
      job.finishedAt = new Date();
      await job.save();
    } catch (persistError) {
      job.status = 'failed';
      job.error = persistError.message;
      job.finishedAt = new Date();
      job.durationMs = Date.now() - startedAt;
      await job.save();
    } finally {
      await cleanupCapture();
    }
  };

  const timer = setTimeout(() => {
    void worker?.terminate();
    void finish(new Error(`Capture analysis exceeded ${config.analyzeTimeoutMs}ms`));
  }, config.analyzeTimeoutMs);

  worker = new Worker(new URL('./workers/analyze.worker.js', import.meta.url), {
    workerData: {
      filePath: localPath,
      filename: job.filename,
      rules
    }
  });

  worker.on('message', (message) => {
    if (message.type === 'progress') {
      job.processedPackets = message.packetCount;
      job.progress = Math.min(
        99,
        Math.max(1, Math.round((message.offset / Math.max(1, message.totalBytes)) * 100))
      );
      void AnalysisJob.updateOne(
        { _id: job._id },
        { $set: { processedPackets: job.processedPackets, progress: job.progress } }
      ).catch(() => undefined);
      return;
    }

    if (message.type === 'done') {
      void finish(null, message);
      return;
    }

    if (message.type === 'error') {
      void finish(new Error(message.message));
    }
  });

  worker.on('error', (error) => {
    void finish(error);
  });

  worker.on('exit', (code) => {
    if (!settled) {
      void finish(new Error(`Capture worker exited with code ${code}`));
    }
  });
}

export async function getJob(jobId) {
  if (!jobId || !/^[a-f\d]{24}$/i.test(jobId)) return null;
  const job = await AnalysisJob.findById(jobId).lean();
  return job ? serializeJob(job) : null;
}

export async function resumeQueuedJobs() {
  const jobs = await AnalysisJob.find({
    status: { $in: ['queued', 'processing'] }
  }).sort({ createdAt: 1 });

  let resumed = 0;
  for (const job of jobs) {
    if (job.status === 'processing') {
      job.status = 'queued';
      job.progress = 0;
      await job.save();
    }
    resumed += 1;
  }
  if (resumed) pump();
  return resumed;
}

export async function getJobMetrics() {
  const [byStatus, latency, totals] = await Promise.all([
    AnalysisJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Analysis.find({ parseMs: { $gt: 0 } })
      .sort({ createdAt: -1 })
      .limit(200)
      .select('parseMs')
      .lean(),
    Analysis.aggregate([
      {
        $group: {
          _id: null,
          runs: { $sum: 1 },
          packets: { $sum: '$packetCount' },
          bytes: { $sum: '$fileSize' }
        }
      }
    ])
  ]);

  const counts = Object.fromEntries(byStatus.map((row) => [row._id, row.count]));
  const sorted = latency.map((row) => row.parseMs).sort((a, b) => a - b);
  const percentile = (fraction) => {
    if (sorted.length === 0) return 0;
    const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1);
    return sorted[Math.max(0, index)];
  };
  const summary = totals[0] || { runs: 0, packets: 0, bytes: 0 };

  return {
    storage: STORAGE_KIND,
    jobs: {
      queued: counts.queued || 0,
      processing: counts.processing || 0,
      ready: counts.ready || 0,
      failed: counts.failed || 0,
      active,
      queueDepth: counts.queued || 0
    },
    parseLatencyMs: {
      samples: sorted.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      max: sorted[sorted.length - 1] || 0
    },
    runs: summary.runs,
    packets: summary.packets,
    bytes: summary.bytes
  };
}

export async function validateUploadFile(filePath) {
  const started = performance.now();
  const ok = await hasPcapMagic(filePath);
  return { ok, checkedInMs: Math.round(performance.now() - started) };
}

export { TEMP_DIR };
