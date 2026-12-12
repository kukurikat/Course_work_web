import { Router, Request, Response } from 'express';
import db from '../db/database';
import { ProxyRequestBody } from '../types';

const router = Router();

// Algorithm 1: substitute {{VAR_NAME}} placeholders from active environment
function substituteVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : `{{${key}}}`;
  });
}

router.post('/', async (req: Request, res: Response) => {
  const { method, url, headers = {}, body, requestId } = req.body as ProxyRequestBody;

  if (!method || !url) {
    res.status(400).json({ error: 'method and url are required' });
    return;
  }

  // Load global variables
  const globalRow = db
    .prepare('SELECT variables FROM global_variables WHERE id = 1')
    .get() as { variables: string } | undefined;
  const globalVars: Record<string, string> = globalRow ? JSON.parse(globalRow.variables || '{}') : {};

  // Load active environment variables
  const envRow = db
    .prepare('SELECT variables FROM environments WHERE is_active = 1 LIMIT 1')
    .get() as { variables: string } | undefined;
  const envVars: Record<string, string> = envRow ? JSON.parse(envRow.variables || '{}') : {};

  // Active environment variables override global variables
  const vars: Record<string, string> = { ...globalVars, ...envVars };

  // Substitute variables in all string fields
  const resolvedUrl = substituteVars(url, vars);

  const resolvedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    resolvedHeaders[substituteVars(k, vars)] = substituteVars(String(v), vars);
  }

  const resolvedBody =
    body !== undefined && body !== ''
      ? substituteVars(body, vars)
      : undefined;

  const startTime = Date.now();

  try {
    const fetchRes = await fetch(resolvedUrl, {
      method: method.toUpperCase(),
      headers: resolvedHeaders,
      body: ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())
        ? undefined
        : resolvedBody,
    });

    const durationMs = Date.now() - startTime;
    const responseText = await fetchRes.text();
    const sizeBytes = Buffer.byteLength(responseText, 'utf8');

    const responseHeaders: Record<string, string> = {};
    fetchRes.headers.forEach((val, key) => {
      responseHeaders[key] = val;
    });

    // Save execution to history
    db.prepare(`
      INSERT INTO history
        (request_id, method, url, request_headers, request_body,
         status_code, status_text, response_headers, response_body,
         duration_ms, size_bytes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      requestId ?? null,
      method.toUpperCase(),
      resolvedUrl,
      JSON.stringify(resolvedHeaders),
      resolvedBody ?? '',
      fetchRes.status,
      fetchRes.statusText,
      JSON.stringify(responseHeaders),
      responseText,
      durationMs,
      sizeBytes,
    );

    res.json({
      status: fetchRes.status,
      statusText: fetchRes.statusText,
      headers: responseHeaders,
      body: responseText,
      durationMs,
      sizeBytes,
    });
  } catch (err: unknown) {
    const durationMs = Date.now() - startTime;
    const message = err instanceof Error ? err.message : 'Unknown network error';

    // Save failed attempt to history too
    db.prepare(`
      INSERT INTO history
        (request_id, method, url, request_headers, request_body,
         status_code, status_text, response_headers, response_body,
         duration_ms, size_bytes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      requestId ?? null,
      method.toUpperCase(),
      resolvedUrl,
      JSON.stringify(resolvedHeaders),
      resolvedBody ?? '',
      null,
      'Network Error',
      '{}',
      message,
      durationMs,
      0,
    );

    res.status(502).json({ error: message, durationMs });
  }
});

export default router;
