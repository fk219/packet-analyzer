import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { router } from './routes.js';
import { requestContext } from './observability.js';
import { apiLimiter } from './security.js';
import { cleanupFile } from './job.service.js';

export function createApp() {
  const app = express();
  const origins = config.corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(requestContext('packet-analyzer-api'));
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: origins.length ? origins : true,
      credentials: false
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiLimiter);
  app.use('/api', router);

  app.use((_req, res) => {
    res.status(404).json({ error: { message: 'Not found' } });
  });

  app.use((error, _req, res, _next) => {
    if (_req.file?.path) void cleanupFile(_req.file.path);

    if (error?.name === 'MulterError') {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? `Capture is larger than ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB`
        : error.message;
      return res.status(400).json({ error: { message } });
    }
    const status = error.statusCode || 500;
    res.status(status).json({
      error: { message: status >= 500 ? 'Analysis service failed' : error.message || 'Request failed', requestId: _req.id }
    });
  });

  return app;
}
