import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { healthRouter } from './routes/health.routes.js';

export const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(rateLimit({
  windowMs: env.API_RATE_LIMIT_WINDOW_MS,
  limit: env.API_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}));

app.get('/', (_request, response) => {
  response.status(200).json({
    data: {
      name: 'AeroMaint API',
      version: '0.1.0',
      documentation: 'API documentation will be added in a later milestone.',
    },
  });
});

app.use('/api/v1/health', healthRouter);
app.use(notFoundHandler);
app.use(errorHandler);
