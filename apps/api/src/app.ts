import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { authRouter } from './routes/auth.routes.js';
import { healthRouter } from './routes/health.routes.js';
import { fleetRouter } from './routes/fleet.routes.js';
import { organizationRouter } from './routes/organization.routes.js';
import { maintenanceRouter } from './routes/maintenance.routes.js';
import { inspectionRouter } from './routes/inspection.routes.js';
import { workOrderRouter } from './routes/work-order.routes.js';
import { inventoryRouter } from './routes/inventory.routes.js';
import { maintenanceHistoryRouter } from './routes/maintenance-history.routes.js';
import { maintenanceAlertsRouter } from './routes/maintenance-alerts.routes.js';
import { findingDispositionsRouter } from './routes/finding-dispositions.routes.js';

export const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(rateLimit({
  windowMs: env.API_RATE_LIMIT_WINDOW_MS,
  limit: env.API_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}));

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'AUTH_RATE_LIMITED', message: 'Too many authentication attempts. Try again later.' } },
});

app.get('/', (_request, response) => {
  response.status(200).json({
    data: {
      name: 'AeroMaint API',
      version: '0.2.0',
      documentation: 'API documentation will be added in a later milestone.',
    },
  });
});

app.use('/api/v1/health', healthRouter);
app.use('/api/v1/auth', authRateLimit, authRouter);
app.use('/api/v1/organizations', organizationRouter);
app.use('/api/v1/fleet', fleetRouter);
app.use('/api/v1/maintenance', maintenanceRouter);
app.use('/api/v1/maintenance', maintenanceHistoryRouter);
app.use('/api/v1/maintenance', maintenanceAlertsRouter);
app.use('/api/v1/finding-dispositions', findingDispositionsRouter);
app.use('/api/v1/inspections', inspectionRouter);
app.use('/api/v1/work-orders', workOrderRouter);
app.use('/api/v1/inventory', inventoryRouter);
app.use(notFoundHandler);
app.use(errorHandler);
