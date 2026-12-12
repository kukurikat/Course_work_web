import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';

// Initialize DB (runs CREATE TABLE IF NOT EXISTS on import)
import './db/database';

import proxyRouter from './routes/proxy';
import collectionsRouter from './routes/collections';
import requestsRouter from './routes/requests';
import historyRouter from './routes/history';
import environmentsRouter from './routes/environments';

const app = express();
const PORT = process.env.PORT ?? 3001;

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ── API Routes ────────────────────────────────────────────────────────────────
app.use('/api/proxy', proxyRouter);
app.use('/api/collections', collectionsRouter);
app.use('/api/requests', requestsRouter);
app.use('/api/history', historyRouter);
app.use('/api/environments', environmentsRouter);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

// ── Serve frontend in production ──────────────────────────────────────────────
const DIST = path.join(__dirname, '../../frontend/dist');

if (process.env.NODE_ENV === 'production' || fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use(express.static(DIST));
  // SPA fallback: any non-API route serves index.html
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(DIST, 'index.html'));
  });
}

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
});

export default app;
