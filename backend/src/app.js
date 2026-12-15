import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rest from './routes/rest.js';
import { HttpError } from './errors.js';

export const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((value) => value.trim()).filter(Boolean);
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin(origin, callback) { if (!origin || allowedOrigins.includes(origin)) return callback(null, true); return callback(new HttpError(403, 'FORBIDDEN', 'Origin is not allowed.')); }, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api', rest);
app.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Route not found.')));
app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = error.type === 'entity.parse.failed' ? 422 : Number.isInteger(error.status) ? error.status : 500;
  const code = error.code || (status === 422 ? 'VALIDATION' : status === 404 ? 'NOT_FOUND' : status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN' : status === 429 ? 'RATE_LIMITED' : 'INTERNAL');
  const message = status >= 500 ? 'An unexpected server error occurred.' : status === 422 && error.type === 'entity.parse.failed' ? 'Request body must contain valid JSON.' : error.message;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: { code, message } });
});
