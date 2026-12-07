import { Router } from 'express';
import path from 'node:path';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import { normalizeLorebookJson, saveLorebookToDb } from '../cards.ts';
import { newId } from '../db.ts';

function serializeEntry(e: Record<string, unknown>) {
  return {
    ...e,
    keys: JSON.parse(String(e.keys_json || '[]')),
    secondary_keys: JSON.parse(String(e.secondary_keys_json || '[]')),
    constant: Boolean(e.constant),
    selective: Boolean(e.selective),
    enabled: Boolean(e.enabled),
    case_sensitive: Boolean(e.case_sensitive),
    match_whole_words: Boolean(e.match_whole_words),
  };
}

export function createLorebooksRouter(db: DatabaseSync): Router {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

  router.get('/', (_req, res) => {
    const books = db.prepare('SELECT * FROM lorebooks ORDER BY is_global DESC, created_at DESC').all() as Array<
      Record<string, unknown>
    >;
    const result = books.map((book) => {
      const entries = db
        .prepare('SELECT * FROM lore_entries WHERE lorebook_id = ? ORDER BY sort_order ASC')
        .all(String(book.id)) as Array<Record<string, unknown>>;
      return {
        ...book,
        is_global: Boolean(book.is_global),
        entries: entries.map(serializeEntry),
      };
    });
    res.json(result);
  });

  router.post('/', (req, res) => {
    const b = req.body ?? {};
    const id = newId();
    db.prepare(
      'INSERT INTO lorebooks (id, name, description, is_global, source_file, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      String(b.name || 'New Lorebook'),
      String(b.description || ''),
      b.is_global ? 1 : 0,
      'manual',
      Date.now()
    );
    res.status(201).json({ id, name: String(b.name || 'New Lorebook'), entries: [] });
  });

  router.put('/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM lorebooks WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Lorebook not found' });
      return;
    }
    const b = req.body ?? {};
    db.prepare('UPDATE lorebooks SET name = ?, description = ?, is_global = ? WHERE id = ?').run(
      String(b.name ?? existing.name),
      String(b.description ?? existing.description),
      b.is_global !== undefined ? (b.is_global ? 1 : 0) : Number(existing.is_global),
      String(req.params.id)
    );
    res.json({ ok: true });
  });

  router.delete('/:id', (req, res) => {
    db.prepare('DELETE FROM lorebooks WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.post('/import', upload.single('lorebook'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No lorebook JSON uploaded.' });
      return;
    }
    try {
      const raw = JSON.parse(file.buffer.toString('utf-8'));
      const parsed = normalizeLorebookJson(raw, path.basename(file.originalname, '.json'));
      const id = saveLorebookToDb(db, parsed, { isGlobal: false });
      res.status(201).json({ id, name: parsed.name, entryCount: parsed.entries.length });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/:id/entries', (req, res) => {
    const b = req.body ?? {};
    const id = newId();
    db.prepare(`
      INSERT INTO lore_entries (
        id, lorebook_id, keys_json, secondary_keys_json, comment, content,
        constant, selective, enabled, sort_order, position, depth, scan_depth,
        case_sensitive, match_whole_words
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.params.id,
      JSON.stringify(Array.isArray(b.keys) ? b.keys : []),
      JSON.stringify(Array.isArray(b.secondary_keys) ? b.secondary_keys : []),
      String(b.comment || 'New Entry'),
      String(b.content || ''),
      b.constant ? 1 : 0,
      b.selective === false ? 0 : 1,
      b.enabled === false ? 0 : 1,
      Number(b.sort_order ?? 100),
      Number(b.position ?? 0),
      Number(b.depth ?? 4),
      b.scan_depth ?? null,
      b.case_sensitive ? 1 : 0,
      b.match_whole_words ? 1 : 0
    );
    const created = db.prepare('SELECT * FROM lore_entries WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    res.status(201).json(serializeEntry(created));
  });

  router.put('/entries/:entryId', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM lore_entries WHERE id = ?')
      .get(req.params.entryId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE lore_entries
      SET keys_json = ?, secondary_keys_json = ?, comment = ?, content = ?,
          constant = ?, selective = ?, enabled = ?, sort_order = ?,
          case_sensitive = ?, match_whole_words = ?
      WHERE id = ?
    `).run(
      String(b.keys !== undefined ? JSON.stringify(b.keys) : existing.keys_json),
      String(
        b.secondary_keys !== undefined
          ? JSON.stringify(b.secondary_keys)
          : existing.secondary_keys_json
      ),
      String(b.comment ?? existing.comment),
      String(b.content ?? existing.content),
      b.constant !== undefined ? (b.constant ? 1 : 0) : Number(existing.constant),
      b.selective !== undefined ? (b.selective ? 1 : 0) : Number(existing.selective),
      b.enabled !== undefined ? (b.enabled ? 1 : 0) : Number(existing.enabled),
      Number(b.sort_order ?? existing.sort_order),
      b.case_sensitive !== undefined ? (b.case_sensitive ? 1 : 0) : Number(existing.case_sensitive),
      b.match_whole_words !== undefined
        ? b.match_whole_words
          ? 1
          : 0
        : Number(existing.match_whole_words),
      String(req.params.entryId)
    );
    const updated = db
      .prepare('SELECT * FROM lore_entries WHERE id = ?')
      .get(req.params.entryId) as Record<string, unknown>;
    res.json(serializeEntry(updated));
  });

  router.delete('/entries/:entryId', (req, res) => {
    db.prepare('DELETE FROM lore_entries WHERE id = ?').run(req.params.entryId);
    res.json({ ok: true });
  });

  return router;
}
