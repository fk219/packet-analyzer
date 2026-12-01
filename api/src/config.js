import 'dotenv/config';

const number = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  port: number(process.env.PORT, 4200),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/packetanalyzer',
  corsOrigin: process.env.CORS_ORIGIN || '',
  maxUploadBytes: number(process.env.MAX_UPLOAD_BYTES, 8 * 1024 * 1024),
  analyzeConcurrency: number(process.env.ANALYZE_CONCURRENCY, 1),
  analyzeTimeoutMs: number(process.env.ANALYZE_TIMEOUT_MS, 120000),
  nodeEnv: process.env.NODE_ENV || 'development'
};
