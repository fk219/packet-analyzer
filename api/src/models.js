import mongoose from 'mongoose';

const analysisSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    source: { type: String, enum: ['upload', 'demo'], default: 'upload' },
    fileHash: { type: String, default: null, index: true },
    rulesHash: { type: String, default: null },
    parserVersion: { type: Number, default: 1 },
    parseMs: { type: Number, default: null },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'AnalysisJob', default: null },
    fileSize: Number,
    linkType: Number,
    packetCount: Number,
    parsedPackets: Number,
    totalBytes: Number,
    flowCount: Number,
    blockedFlowCount: Number,
    blockedPacketCount: Number,
    appCount: Number,
    durationMs: Number,
    protocols: { type: Object, default: {} },
    apps: { type: Array, default: [] },
    topDomains: { type: Array, default: [] },
    flows: { type: Array, default: [] },
    packetTrace: { type: Array, default: [] },
    rules: { type: Object, default: {} },
    skippedLinkType: { type: Number, default: 0 }
  },
  { timestamps: true }
);

analysisSchema.index({ createdAt: -1 });
analysisSchema.index(
  { fileHash: 1, rulesHash: 1, parserVersion: 1 },
  {
    unique: true,
    partialFilterExpression: { fileHash: { $type: 'string' } },
    name: 'same_capture_same_rules'
  }
);

const analysisJobSchema = new mongoose.Schema(
  {
    fileHash: { type: String, required: true, index: true },
    rulesHash: { type: String, required: true },
    parserVersion: { type: Number, default: 1 },
    filename: { type: String, required: true },
    filePath: { type: String, default: '' },
    storageId: { type: mongoose.Schema.Types.ObjectId, default: null },
    fileSize: { type: Number, required: true },
    status: {
      type: String,
      enum: ['queued', 'processing', 'ready', 'failed'],
      default: 'queued',
      index: true
    },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    processedPackets: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 },
    error: { type: String, default: '' },
    runId: { type: mongoose.Schema.Types.ObjectId, ref: 'Analysis', default: null },
    durationMs: { type: Number, default: null },
    startedAt: Date,
    finishedAt: Date
  },
  { timestamps: true }
);

analysisJobSchema.index({ status: 1, createdAt: 1 });
analysisJobSchema.index({ createdAt: -1 });

const ruleSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: 'default' },
    blockedApps: { type: [String], default: [] },
    blockedDomains: { type: [String], default: [] },
    blockedIps: { type: [String], default: [] }
  },
  { timestamps: true }
);

export const Analysis =
  mongoose.models.Analysis || mongoose.model('Analysis', analysisSchema);
export const AnalysisJob =
  mongoose.models.AnalysisJob || mongoose.model('AnalysisJob', analysisJobSchema);
export const Rule = mongoose.models.Rule || mongoose.model('Rule', ruleSchema);

export const PARSER_VERSION = 1;
