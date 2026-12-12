import { Router, Request, Response } from 'express';
import db from '../db/database';
import { Environment } from '../types';

const router = Router();

// GET /api/environments/globals
router.get('/globals', (_req: Request, res: Response) => {
  const row = db
    .prepare('SELECT variables FROM global_variables WHERE id = 1')
    .get() as { variables: string } | undefined;
  res.json({ variables: row ? JSON.parse(row.variables || '{}') : {} });
});

// PUT /api/environments/globals
router.put('/globals', (req: Request, res: Response) => {
  const { variables = {} } = req.body as { variables?: Record<string, string> | string };
  const strVars = typeof variables === 'string' ? variables : JSON.stringify(variables);
  db.prepare(`
    INSERT INTO global_variables (id, variables, updated_at)
    VALUES (1, ?, unixepoch())
    ON CONFLICT(id) DO UPDATE SET variables = excluded.variables, updated_at = unixepoch()
  `).run(strVars);
  res.json({ variables: typeof variables === 'string' ? JSON.parse(variables) : variables });
});

// GET /api/environments
router.get('/', (_req: Request, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM environments ORDER BY created_at DESC')
    .all() as Environment[];
  res.json(rows);
});

// GET /api/environments/:id
router.get('/:id', (req: Request, res: Response) => {
  const row = db
    .prepare('SELECT * FROM environments WHERE id = ?')
    .get(req.params.id) as Environment | undefined;

  if (!row) {
    res.status(404).json({ error: 'Environment not found' });
    return;
  }
  res.json(row);
});

// POST /api/environments
router.post('/', (req: Request, res: Response) => {
  const { name, variables = {} } = req.body as {
    name: string;
    variables?: Record<string, string>;
  };

  if (!name || String(name).trim() === '') {
    res.status(400).json({ error: 'name is required' });
    return;
  }

  const result = db
    .prepare('INSERT INTO environments (name, variables) VALUES (?, ?)')
    .run(String(name).trim(), JSON.stringify(variables));

  const created = db
    .prepare('SELECT * FROM environments WHERE id = ?')
    .get(result.lastInsertRowid) as Environment;

  res.status(201).json(created);
});

// PUT /api/environments/:id
router.put('/:id', (req: Request, res: Response) => {
  const existing = db
    .prepare('SELECT * FROM environments WHERE id = ?')
    .get(req.params.id) as Environment | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Environment not found' });
    return;
  }

  const { name, variables } = req.body as {
    name?: string;
    variables?: Record<string, string> | string;
  };

  const newVars =
    variables !== undefined
      ? typeof variables === 'string'
        ? variables
        : JSON.stringify(variables)
      : existing.variables;

  db.prepare('UPDATE environments SET name = ?, variables = ? WHERE id = ?').run(
    name !== undefined ? String(name).trim() : existing.name,
    newVars,
    req.params.id,
  );

  const updated = db
    .prepare('SELECT * FROM environments WHERE id = ?')
    .get(req.params.id) as Environment;

  res.json(updated);
});

// DELETE /api/environments/:id
router.delete('/:id', (req: Request, res: Response) => {
  const result = db
    .prepare('DELETE FROM environments WHERE id = ?')
    .run(req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Environment not found' });
    return;
  }
  res.status(204).send();
});

// ⚠️  POST /api/environments/deactivate-all MUST be before POST /:id/activate
// otherwise Express could match "deactivate-all" as :id
router.post('/deactivate-all', (_req: Request, res: Response) => {
  db.prepare('UPDATE environments SET is_active = 0').run();
  res.json({ ok: true });
});

// POST /api/environments/:id/activate  — set one env as active, deactivate others
router.post('/:id/activate', (req: Request, res: Response) => {
  const existing = db
    .prepare('SELECT * FROM environments WHERE id = ?')
    .get(req.params.id) as Environment | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Environment not found' });
    return;
  }

  const envId = String(req.params.id);

  // Use a transaction for atomicity
  const activate = db.transaction((id: string) => {
    db.prepare('UPDATE environments SET is_active = 0').run();
    db.prepare('UPDATE environments SET is_active = 1 WHERE id = ?').run(id);
  });

  activate(envId);

  const updated = db
    .prepare('SELECT * FROM environments WHERE id = ?')
    .get(envId) as Environment;

  res.json(updated);
});

export default router;
