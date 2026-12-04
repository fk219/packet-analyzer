import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongod;
let app;
let db;
let models;
let seedRules;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  db = await import('../src/db.js');
  await db.connectDb(mongod.getUri('packetanalyzer_test'));
  const { createApp } = await import('../src/app.js');
  app = createApp();
  models = await import('../src/models.js');
  ({ seedRules } = await import('../src/rules.js'));
}, 120000);

beforeEach(async () => {
  await models.Analysis.deleteMany({});
  await models.AnalysisJob.deleteMany({});
  await models.Rule.deleteMany({});
  await seedRules();
}, 30000);

const pollJob = async (jobId) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await request(app).get(`/api/jobs/${jobId}`);
    if (response.status !== 200) return response;
    if (['ready', 'failed'].includes(response.body.job.status)) return response;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Analysis job did not finish');
};

afterAll(async () => {
  await db.disconnectDb();
  await mongod.stop();
}, 30000);

describe('Packet analyzer API', () => {
  it('serves health with MongoDB readiness and the app catalogue', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.database).toBe('connected');

    const apps = await request(app).get('/api/apps');
    expect(apps.status).toBe(200);
    expect(apps.body.apps).toContain('YouTube');
  });

  it('analyzes the demo capture and stores the full run', async () => {
    const analyzed = await request(app).post('/api/analyze/demo');
    expect(analyzed.status).toBe(201);
    expect(analyzed.body.run.packetCount).toBe(22);
    expect(analyzed.body.run.flows.length).toBeGreaterThan(0);
    expect(analyzed.body.run.blockedFlowCount).toBeGreaterThanOrEqual(3);

    const runs = await request(app).get('/api/runs');
    expect(runs.body.items).toHaveLength(1);
    expect(runs.body.items[0].flows).toBeUndefined();

    const detail = await request(app).get(`/api/runs/${analyzed.body.run.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.run.packetTrace.length).toBeGreaterThan(0);
  });

  it('updates rules and applies them to the next run', async () => {
    const updated = await request(app)
      .put('/api/rules')
      .set('x-demo-admin-token', 'demo-operator-key')
      .send({ blockedApps: [], blockedDomains: [] });
    expect(updated.status).toBe(200);

    const analyzed = await request(app).post('/api/analyze/demo');
    expect(analyzed.body.run.blockedFlowCount).toBe(0);
  });

  it('queues an uploaded capture, parses it in a worker, and deduplicates it', async () => {
    const { buildDemoPcap } = await import('../src/sample.js');
    const capture = buildDemoPcap();

    const upload = await request(app)
      .post('/api/analyze')
      .attach('file', capture, 'demo.pcap');
    expect(upload.status).toBe(202);
    expect(upload.body.job.status).toBe('queued');

    const job = await pollJob(upload.body.job.id);
    expect(job.status).toBe(200);
    expect(job.body.job.status).toBe('ready');
    expect(job.body.job.progress).toBe(100);
    expect(job.body.job.runId).toBeTruthy();

    const run = await request(app).get(`/api/runs/${job.body.job.runId}`);
    expect(run.status).toBe(200);
    expect(run.body.run.packetCount).toBe(22);
    expect(run.body.run.parseMs).toBeGreaterThanOrEqual(0);

    const duplicate = await request(app)
      .post('/api/analyze')
      .attach('file', capture, 'demo.pcap');
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.reused).toBe(true);
    expect(duplicate.body.run.id).toBe(job.body.job.runId);

    const metrics = await request(app).get('/api/metrics');
    expect(metrics.body.jobs.ready).toBe(1);
    expect(metrics.body.runs).toBe(1);
  });

  it('reports readiness and worker metrics', async () => {
    const ready = await request(app).get('/api/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.database).toBe('up');
    expect(ready.body.jobs).toBeTruthy();
  });

  it('claims a queued job atomically across workers', async () => {
    const { claimNextJob } = await import('../src/job.service.js');
    const common = {
      fileHash: 'hash-test',
      rulesHash: 'rules-test',
      parserVersion: 1,
      filename: 'capture.pcap',
      filePath: '/tmp/does-not-exist.pcap',
      fileSize: 64
    };

    await models.AnalysisJob.create([
      { ...common, fileHash: 'hash-a' },
      { ...common, fileHash: 'hash-b' }
    ]);

    const claims = await Promise.all([claimNextJob(), claimNextJob()]);
    const ids = claims.filter(Boolean).map((job) => String(job._id));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(await models.AnalysisJob.countDocuments({ status: 'processing' })).toBe(2);
  });

  it('rejects a file that is not a PCAP', async () => {
    const response = await request(app)
      .post('/api/analyze')
      .attach('file', Buffer.from('definitely not a pcap'), 'bad.pcap');
    expect(response.status).toBe(400);
  });

  it('gates rule changes and deletes behind the operator token', async () => {
    const deniedRules = await request(app)
      .put('/api/rules')
      .send({ blockedApps: [], blockedDomains: [] });
    expect(deniedRules.status).toBe(401);

    const invalidRules = await request(app)
      .put('/api/rules')
      .set('x-demo-admin-token', 'demo-operator-key')
      .send({ blockedApps: 'not-an-array' });
    expect(invalidRules.status).toBe(400);

    const analyzed = await request(app).post('/api/analyze/demo');
    const deniedDelete = await request(app).delete(`/api/runs/${analyzed.body.run.id}`);
    expect(deniedDelete.status).toBe(401);

    const removed = await request(app)
      .delete(`/api/runs/${analyzed.body.run.id}`)
      .set('x-demo-admin-token', 'demo-operator-key');
    expect(removed.status).toBe(200);
    const runs = await request(app).get('/api/runs');
    expect(runs.body.items).toHaveLength(0);
  });
});
