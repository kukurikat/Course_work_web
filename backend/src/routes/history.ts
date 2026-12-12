import { Router, Request, Response } from 'express';
import db from '../db/database';
import { HistoryEntry } from '../types';

const router = Router();

// GET /api/history?limit=50&offset=0
router.get('/', (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const offset = Number(req.query.offset) || 0;

  const rows = db
    .prepare('SELECT * FROM history ORDER BY executed_at DESC LIMIT ? OFFSET ?')
    .all(limit, offset) as HistoryEntry[];

  const total = (
    db.prepare('SELECT COUNT(*) as count FROM history').get() as { count: number }
  ).count;

  res.json({ items: rows, total, limit, offset });
});

// ⚠️  GET /api/history/export  MUST be before GET /api/history/:id
// otherwise Express matches "export" as :id
router.get('/export', (req: Request, res: Response) => {
  // Normalise query param — req.query values can be string | string[]
  const format =
    (typeof req.query.format === 'string' ? req.query.format : 'json').toLowerCase();

  const rows = db
    .prepare('SELECT * FROM history ORDER BY executed_at DESC')
    .all() as HistoryEntry[];

  if (format === 'csv') {
    const csvHeaders = [
      'id', 'method', 'url', 'status_code', 'status_text',
      'duration_ms', 'size_bytes', 'executed_at',
    ];
    const lines = [
      csvHeaders.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.method,
          `"${r.url.replace(/"/g, '""')}"`,
          r.status_code ?? '',
          r.status_text ?? '',
          r.duration_ms ?? '',
          r.size_bytes ?? '',
          r.executed_at,
        ].join(','),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="history.csv"');
    res.send(lines.join('\r\n'));
    return;
  }

  // Default: JSON
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="history.json"');
  res.json(rows);
});

// GET /api/history/analytics  — aggregated metrics from history (MUST be before /:id)
router.get('/analytics', (_req: Request, res: Response) => {
  const rows = db
    .prepare(
      'SELECT id, method, url, status_code, duration_ms, size_bytes, executed_at FROM history ORDER BY executed_at ASC',
    )
    .all() as Array<{
      id: number;
      method: string;
      url: string;
      status_code: number | null;
      duration_ms: number | null;
      size_bytes: number | null;
      executed_at: number;
    }>;

  const totalRequests = rows.length;
  let successCount = 0; // 2xx
  let redirectCount = 0; // 3xx
  let clientErrorCount = 0; // 4xx
  let serverErrorCount = 0; // 5xx
  let failedCount = 0; // null status

  const durations: number[] = [];
  let totalBytes = 0;
  let sizedCount = 0;

  const methodCounts: Record<string, number> = {};
  const statusGroups: Record<string, number> = {
    '2xx': 0,
    '3xx': 0,
    '4xx': 0,
    '5xx': 0,
    ERR: 0,
  };

  const endpointMap = new Map<
    string,
    { method: string; url: string; count: number; totalDuration: number; errors: number }
  >();

  for (const r of rows) {
    methodCounts[r.method] = (methodCounts[r.method] ?? 0) + 1;

    const code = r.status_code;
    if (code === null) {
      failedCount++;
      statusGroups.ERR++;
    } else if (code >= 200 && code < 300) {
      successCount++;
      statusGroups['2xx']++;
    } else if (code >= 300 && code < 400) {
      redirectCount++;
      statusGroups['3xx']++;
    } else if (code >= 400 && code < 500) {
      clientErrorCount++;
      statusGroups['4xx']++;
    } else if (code >= 500) {
      serverErrorCount++;
      statusGroups['5xx']++;
    } else {
      statusGroups.ERR++;
    }

    if (typeof r.duration_ms === 'number') {
      durations.push(r.duration_ms);
    }
    if (typeof r.size_bytes === 'number') {
      totalBytes += r.size_bytes;
      sizedCount++;
    }

    const baseUrl = r.url.split('?')[0];
    const epKey = `${r.method} ${baseUrl}`;
    const existing = endpointMap.get(epKey);
    const isErr = code === null || code >= 400;
    if (existing) {
      existing.count++;
      existing.totalDuration += r.duration_ms ?? 0;
      if (isErr) existing.errors++;
    } else {
      endpointMap.set(epKey, {
        method: r.method,
        url: baseUrl,
        count: 1,
        totalDuration: r.duration_ms ?? 0,
        errors: isErr ? 1 : 0,
      });
    }
  }

  const sortedDurations = [...durations].sort((a, b) => a - b);
  const avgDurationMs =
    durations.length > 0
      ? Math.round(durations.reduce((sum, d) => sum + d, 0) / durations.length)
      : 0;
  const minDurationMs = sortedDurations[0] ?? 0;
  const maxDurationMs = sortedDurations[sortedDurations.length - 1] ?? 0;
  const p95Index =
    sortedDurations.length > 0
      ? Math.min(sortedDurations.length - 1, Math.ceil(sortedDurations.length * 0.95) - 1)
      : 0;
  const p95DurationMs = sortedDurations[p95Index] ?? 0;

  // Standard deviation of response time
  const variance =
    durations.length > 0
      ? durations.reduce((acc, d) => acc + Math.pow(d - avgDurationMs, 2), 0) / durations.length
      : 0;
  const stdDevDurationMs = Math.round(Math.sqrt(variance));

  const avgSizeBytes = sizedCount > 0 ? Math.round(totalBytes / sizedCount) : 0;
  const successRate =
    totalRequests > 0 ? Number(((successCount / totalRequests) * 100).toFixed(1)) : 0;

  const topEndpoints = Array.from(endpointMap.values())
    .map((ep) => ({
      method: ep.method,
      url: ep.url,
      count: ep.count,
      avgDurationMs: Math.round(ep.totalDuration / ep.count),
      errorRate: Number(((ep.errors / ep.count) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const recentTimeline = rows.slice(-25).map((r) => ({
    id: r.id,
    method: r.method,
    url: r.url,
    statusCode: r.status_code,
    durationMs: r.duration_ms ?? 0,
    executedAt: r.executed_at,
  }));

  res.json({
    summary: {
      totalRequests,
      successCount,
      redirectCount,
      clientErrorCount,
      serverErrorCount,
      failedCount,
      successRate,
      avgDurationMs,
      minDurationMs,
      maxDurationMs,
      p95DurationMs,
      stdDevDurationMs,
      avgSizeBytes,
      totalBytes,
    },
    methodCounts,
    statusGroups,
    topEndpoints,
    recentTimeline,
  });
});

// GET /api/history/:id
router.get('/:id', (req: Request, res: Response) => {
  const row = db
    .prepare('SELECT * FROM history WHERE id = ?')
    .get(req.params.id) as HistoryEntry | undefined;

  if (!row) {
    res.status(404).json({ error: 'History entry not found' });
    return;
  }
  res.json(row);
});

// DELETE /api/history  — clear all (before /:id to avoid ambiguity on DELETE)
router.delete('/', (_req: Request, res: Response) => {
  db.prepare('DELETE FROM history').run();
  res.status(204).send();
});

// DELETE /api/history/:id  — single entry
router.delete('/:id', (req: Request, res: Response) => {
  const result = db.prepare('DELETE FROM history WHERE id = ?').run(req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'History entry not found' });
    return;
  }
  res.status(204).send();
});

export default router;
