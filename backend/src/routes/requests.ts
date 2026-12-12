import { Router, Request, Response } from 'express';
import db from '../db/database';
import { ApiRequest } from '../types';

const router = Router();

// GET /api/requests?collectionId=<id>
router.get('/', (req: Request, res: Response) => {
  // req.query values can be string | string[] | ParsedQs — normalise to string | undefined
  const collectionId =
    typeof req.query.collectionId === 'string' ? req.query.collectionId : undefined;

  const rows = collectionId
    ? (db
        .prepare('SELECT * FROM requests WHERE collection_id = ? ORDER BY created_at DESC')
        .all(collectionId) as ApiRequest[])
    : (db
        .prepare('SELECT * FROM requests ORDER BY created_at DESC')
        .all() as ApiRequest[]);

  res.json(rows);
});

// GET /api/requests/:id
router.get('/:id', (req: Request, res: Response) => {
  const row = db
    .prepare('SELECT * FROM requests WHERE id = ?')
    .get(req.params.id) as ApiRequest | undefined;

  if (!row) {
    res.status(404).json({ error: 'Request not found' });
    return;
  }
  res.json(row);
});

// POST /api/requests
router.post('/', (req: Request, res: Response) => {
  const {
    collection_id = null,
    name,
    method = 'GET',
    url = '',
    headers = '[]',
    params = '[]',
    body = '',
    assertions = '[]',
    extractors = '[]',
  } = req.body as Partial<ApiRequest>;

  if (!name || String(name).trim() === '') {
    res.status(400).json({ error: 'name is required' });
    return;
  }

  const result = db
    .prepare(`
      INSERT INTO requests (collection_id, name, method, url, headers, params, body, assertions, extractors)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      collection_id,
      String(name).trim(),
      String(method).toUpperCase(),
      String(url),
      typeof headers === 'string' ? headers : JSON.stringify(headers),
      typeof params === 'string' ? params : JSON.stringify(params),
      String(body),
      typeof assertions === 'string' ? assertions : JSON.stringify(assertions),
      typeof extractors === 'string' ? extractors : JSON.stringify(extractors),
    );

  const created = db
    .prepare('SELECT * FROM requests WHERE id = ?')
    .get(result.lastInsertRowid) as ApiRequest;

  res.status(201).json(created);
});

// PUT /api/requests/:id
router.put('/:id', (req: Request, res: Response) => {
  const existing = db
    .prepare('SELECT * FROM requests WHERE id = ?')
    .get(req.params.id) as ApiRequest | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Request not found' });
    return;
  }

  const {
    collection_id,
    name,
    method,
    url,
    headers,
    params,
    body,
    assertions,
    extractors,
  } = req.body as Partial<ApiRequest>;

  db.prepare(`
    UPDATE requests
    SET collection_id = ?, name = ?, method = ?, url = ?, headers = ?, params = ?, body = ?, assertions = ?, extractors = ?
    WHERE id = ?
  `).run(
    collection_id !== undefined ? collection_id : existing.collection_id,
    name !== undefined ? String(name).trim() : existing.name,
    method !== undefined ? String(method).toUpperCase() : existing.method,
    url !== undefined ? String(url) : existing.url,
    headers !== undefined
      ? typeof headers === 'string' ? headers : JSON.stringify(headers)
      : existing.headers,
    params !== undefined
      ? typeof params === 'string' ? params : JSON.stringify(params)
      : existing.params,
    body !== undefined ? String(body) : existing.body,
    assertions !== undefined
      ? typeof assertions === 'string' ? assertions : JSON.stringify(assertions)
      : existing.assertions,
    extractors !== undefined
      ? typeof extractors === 'string' ? extractors : JSON.stringify(extractors)
      : existing.extractors,
    req.params.id,
  );

  const updated = db
    .prepare('SELECT * FROM requests WHERE id = ?')
    .get(req.params.id) as ApiRequest;

  res.json(updated);
});

// DELETE /api/requests/:id
router.delete('/:id', (req: Request, res: Response) => {
  const result = db
    .prepare('DELETE FROM requests WHERE id = ?')
    .run(req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Request not found' });
    return;
  }
  res.status(204).send();
});

export default router;
