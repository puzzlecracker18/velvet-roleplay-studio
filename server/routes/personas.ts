import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import { newId } from '../db.ts';

export function createPersonasRouter(db: DatabaseSync, dataDir: string): Router {
  const router = Router();
  const avatarsDir = path.join(dataDir, 'avatars');
  fs.mkdirSync(avatarsDir, { recursive: true });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

  router.get('/', (_req, res) => {
    const rows = db.prepare('SELECT * FROM personas ORDER BY is_default DESC, created_at ASC').all();
    res.json(rows);
  });

  router.post('/', (req, res) => {
    const b = req.body ?? {};
    const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : 'Traveler';
    const id = newId();
    const isDefault = b.is_default ? 1 : 0;
    if (isDefault) {
      db.prepare('UPDATE personas SET is_default = 0').run();
    }
    db.prepare(
      'INSERT INTO personas (id, name, avatar_url, description, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, name, String(b.avatar_url ?? ''), String(b.description ?? ''), isDefault, Date.now());
    const row = db.prepare('SELECT * FROM personas WHERE id = ?').get(id);
    res.status(201).json(row);
  });

  router.put('/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM personas WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Persona not found' });
      return;
    }
    const b = req.body ?? {};
    if (b.is_default) {
      db.prepare('UPDATE personas SET is_default = 0').run();
    }
    db.prepare(
      'UPDATE personas SET name = ?, avatar_url = ?, description = ?, is_default = ? WHERE id = ?'
    ).run(
      String(b.name ?? existing.name),
      String(b.avatar_url ?? existing.avatar_url),
      String(b.description ?? existing.description),
      b.is_default !== undefined ? (b.is_default ? 1 : 0) : Number(existing.is_default),
      String(req.params.id)
    );
    res.json(db.prepare('SELECT * FROM personas WHERE id = ?').get(req.params.id));
  });

  router.delete('/:id', (req, res) => {
    const count = (db.prepare('SELECT COUNT(*) AS c FROM personas').get() as { c: number }).c;
    if (count <= 1) {
      res.status(400).json({ error: 'At least one persona must remain.' });
      return;
    }
    db.prepare('DELETE FROM personas WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.post('/:id/avatar', upload.single('avatar'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No image uploaded.' });
      return;
    }
    const safeName = `persona-${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    fs.writeFileSync(path.join(avatarsDir, safeName), file.buffer);
    const avatarUrl = `/assets-local/avatars/${encodeURIComponent(safeName)}`;
    db.prepare('UPDATE personas SET avatar_url = ? WHERE id = ?').run(
      avatarUrl,
      String(req.params.id)
    );
    res.json({ avatar_url: avatarUrl });
  });

  return router;
}
