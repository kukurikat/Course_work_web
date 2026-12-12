import { Router, Request, Response } from 'express';
import db from '../db/database';
import { Collection } from '../types';

const router = Router();

// GET /api/collections
router.get('/', (_req: Request, res: Response) => {
  const rows = db.prepare('SELECT * FROM collections ORDER BY created_at DESC').all() as Collection[];
  res.json(rows);
});

// GET /api/collections/:id
router.get('/:id', (req: Request, res: Response) => {
  const row = db
    .prepare('SELECT * FROM collections WHERE id = ?')
    .get(req.params.id) as Collection | undefined;

  if (!row) {
    res.status(404).json({ error: 'Collection not found' });
    return;
  }
  res.json(row);
});

// POST /api/collections
router.post('/', (req: Request, res: Response) => {
  const { name, description = '' } = req.body as { name: string; description?: string };

  if (!name || name.trim() === '') {
    res.status(400).json({ error: 'name is required' });
    return;
  }

  const result = db
    .prepare('INSERT INTO collections (name, description) VALUES (?, ?)')
    .run(name.trim(), description.trim());

  const created = db
    .prepare('SELECT * FROM collections WHERE id = ?')
    .get(result.lastInsertRowid) as Collection;

  res.status(201).json(created);
});

// PUT /api/collections/:id
router.put('/:id', (req: Request, res: Response) => {
  const { name, description } = req.body as { name?: string; description?: string };

  const existing = db
    .prepare('SELECT * FROM collections WHERE id = ?')
    .get(req.params.id) as Collection | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Collection not found' });
    return;
  }

  db.prepare('UPDATE collections SET name = ?, description = ? WHERE id = ?').run(
    name !== undefined ? name.trim() : existing.name,
    description !== undefined ? description.trim() : existing.description,
    req.params.id,
  );

  const updated = db
    .prepare('SELECT * FROM collections WHERE id = ?')
    .get(req.params.id) as Collection;

  res.json(updated);
});

// DELETE /api/collections/:id  (cascades to requests)
router.delete('/:id', (req: Request, res: Response) => {
  const result = db
    .prepare('DELETE FROM collections WHERE id = ?')
    .run(req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Collection not found' });
    return;
  }
  res.status(204).send();
});

export default router;
