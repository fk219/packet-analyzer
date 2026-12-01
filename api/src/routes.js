import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { config } from './config.js';
import { analyzeDemo, deleteRun, getRun, listRuns } from './analysis.js';
import {
  cleanupFile,
  createJob,
  ensureTempDir,
  getJob,
  getJobMetrics,
  validateUploadFile
} from './job.service.js';
import { APP_CATALOG } from './pcap.js';
import { getRules, updateRules } from './rules.js';
import { openapi } from './openapi.js';
import { analyzeLimiter, requireOperator, writeLimiter } from './security.js';
import { validate } from './validate.js';
import { rulesSchema } from './schemas.js';

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    ensureTempDir()
      .then((dir) => callback(null, dir))
      .catch(callback);
  },
  filename: (_req, file, callback) => {
    const safe = String(file.originalname || 'capture.pcap').replace(/[^\w.-]/g, '_');
    callback(null, `${crypto.randomUUID()}-${safe}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxUploadBytes, files: 1 }
});

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

export const router = Router();

router.get('/health', (_req, res) => {
  const databaseReady = mongoose.connection.readyState === 1;
  res.status(databaseReady ? 200 : 503).json({
    ok: databaseReady,
    service: 'packet-analyzer-api',
    database: databaseReady ? 'connected' : 'disconnected',
    uptimeSeconds: Number(process.uptime().toFixed(1)),
    time: new Date().toISOString()
  });
});

router.get('/health/ready', async (_req, res) => {
  const startedAt = Date.now();
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return res.status(503).json({
        ok: false,
        service: 'packet-analyzer-api',
        database: 'not-connected'
      });
    }

    await mongoose.connection.db.admin().ping();
    const jobs = await getJobMetrics();

    return res.status(200).json({
      ok: true,
      service: 'packet-analyzer-api',
      database: 'up',
      latencyMs: Date.now() - startedAt,
      jobs: jobs.jobs,
      uptimeSeconds: Number(process.uptime().toFixed(1))
    });
  } catch (error) {
    return res.status(503).json({
      ok: false,
      service: 'packet-analyzer-api',
      database: 'unreachable',
      error: error.message
    });
  }
});

router.get('/metrics', wrap(async (_req, res) => {
  res.json(await getJobMetrics());
}));

router.get('/openapi.json', (_req, res) => {
  res.json(openapi);
});

router.get('/apps', (_req, res) => {
  res.json({ apps: APP_CATALOG });
});

router.get(
  '/rules',
  wrap(async (_req, res) => {
    res.json({ rules: await getRules(), apps: APP_CATALOG });
  })
);

router.put(
  '/rules',
  requireOperator,
  writeLimiter,
  validate(rulesSchema),
  wrap(async (req, res) => {
    res.json({ rules: await updateRules(req.body), apps: APP_CATALOG });
  })
);

router.post(
  '/analyze',
  analyzeLimiter,
  upload.single('file'),
  wrap(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: { message: 'Choose a .pcap file to analyze' } });
    }

    const validation = await validateUploadFile(req.file.path);
    if (!validation.ok) {
      await cleanupFile(req.file.path);
      return res.status(400).json({
        error: { message: 'Unsupported file. Upload a classic PCAP capture (not pcapng).' }
      });
    }

    try {
      const result = await createJob({
        filePath: req.file.path,
        filename: req.file.originalname || 'capture.pcap',
        fileSize: req.file.size
      });

      if (result.reused) {
        return res.status(200).json({ reused: true, run: result.run });
      }

      return res.status(202).json({ reused: false, job: result.job });
    } catch (error) {
      await cleanupFile(req.file.path);
      throw error;
    }
  })
);

router.get(
  '/jobs/:id',
  wrap(async (req, res) => {
    const job = await getJob(req.params.id);
    if (!job) return res.status(404).json({ error: { message: 'Analysis job not found' } });
    return res.json({ job });
  })
);

router.post(
  '/analyze/demo',
  analyzeLimiter,
  wrap(async (_req, res) => {
    res.status(201).json({ run: await analyzeDemo() });
  })
);

router.get(
  '/runs',
  wrap(async (req, res) => {
    res.json({ items: await listRuns(req.query.limit) });
  })
);

router.get(
  '/runs/:id',
  wrap(async (req, res) => {
    const run = await getRun(req.params.id);
    if (!run) return res.status(404).json({ error: { message: 'Analysis not found' } });
    res.json({ run });
  })
);

router.delete(
  '/runs/:id',
  requireOperator,
  writeLimiter,
  wrap(async (req, res) => {
    const removed = await deleteRun(req.params.id);
    if (!removed) return res.status(404).json({ error: { message: 'Analysis not found' } });
    res.json({ ok: true });
  })
);
