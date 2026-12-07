import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import {
  extractCardJsonFromPng,
  normalizeCharacterCard,
  saveCharacterToDb,
} from '../cards.ts';
import { newId } from '../db.ts';

function parseCharRow(row: Record<string, unknown>) {
  return {
    ...row,
    alternate_greetings: JSON.parse(String(row.alternate_greetings_json || '[]')),
    tags: JSON.parse(String(row.tags_json || '[]')),
  };
}

export function createCharactersRouter(db: DatabaseSync, dataDir: string): Router {
  const router = Router();
  const avatarsDir = path.join(dataDir, 'avatars');
  fs.mkdirSync(avatarsDir, { recursive: true });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  router.get('/', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM characters ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    res.json(rows.map(parseCharRow));
  });

  router.post('/', (req, res) => {
    const b = req.body ?? {};
    const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : 'New Character';
    const id = newId();
    db.prepare(`
      INSERT INTO characters (
        id, name, avatar_url, description, personality, scenario, first_mes,
        alternate_greetings_json, mes_example, system_prompt, post_history_instructions,
        creator_notes, tags_json, talkativeness, embedded_lorebook_id, source_file, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'manual', ?)
    `).run(
      id,
      name,
      String(b.avatar_url ?? ''),
      String(b.description ?? ''),
      String(b.personality ?? ''),
      String(b.scenario ?? ''),
      String(b.first_mes ?? ''),
      JSON.stringify(Array.isArray(b.alternate_greetings) ? b.alternate_greetings : []),
      String(b.mes_example ?? ''),
      String(b.system_prompt ?? ''),
      String(b.post_history_instructions ?? ''),
      String(b.creator_notes ?? ''),
      JSON.stringify(Array.isArray(b.tags) ? b.tags : []),
      Number(b.talkativeness ?? 0.5),
      Date.now()
    );
    const created = db.prepare('SELECT * FROM characters WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    res.status(201).json(parseCharRow(created));
  });

  router.put('/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM characters WHERE id = ?')
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Character not found' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE characters
      SET name = ?, avatar_url = ?, description = ?, personality = ?, scenario = ?,
          first_mes = ?, alternate_greetings_json = ?, mes_example = ?,
          system_prompt = ?, post_history_instructions = ?, creator_notes = ?,
          tags_json = ?, talkativeness = ?
      WHERE id = ?
    `).run(
      String(b.name ?? existing.name),
      String(b.avatar_url ?? existing.avatar_url),
      String(b.description ?? existing.description),
      String(b.personality ?? existing.personality),
      String(b.scenario ?? existing.scenario),
      String(b.first_mes ?? existing.first_mes),
      String(
        b.alternate_greetings !== undefined
          ? JSON.stringify(b.alternate_greetings)
          : existing.alternate_greetings_json
      ),
      String(b.mes_example ?? existing.mes_example),
      String(b.system_prompt ?? existing.system_prompt),
      String(b.post_history_instructions ?? existing.post_history_instructions),
      String(b.creator_notes ?? existing.creator_notes),
      String(b.tags !== undefined ? JSON.stringify(b.tags) : existing.tags_json),
      Number(b.talkativeness ?? existing.talkativeness),
      String(req.params.id)
    );
    const updated = db
      .prepare('SELECT * FROM characters WHERE id = ?')
      .get(req.params.id) as Record<string, unknown>;
    res.json(parseCharRow(updated));
  });

  router.delete('/:id', (req, res) => {
    db.prepare('DELETE FROM characters WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.post('/import', upload.single('card'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No card file uploaded.' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    try {
      let rawObj: Record<string, unknown>;
      let avatarUrl = '';
      if (ext === '.png') {
        rawObj = extractCardJsonFromPng(file.buffer);
        const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        fs.writeFileSync(path.join(avatarsDir, safeName), file.buffer);
        avatarUrl = `/assets-local/avatars/${encodeURIComponent(safeName)}`;
      } else if (ext === '.json') {
        rawObj = JSON.parse(file.buffer.toString('utf-8')) as Record<string, unknown>;
      } else {
        res.status(400).json({ error: 'Supported card formats are .png and .json.' });
        return;
      }
      const card = normalizeCharacterCard(rawObj);
      const id = saveCharacterToDb(db, card, { avatarUrl });
      const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(id) as Record<
        string,
        unknown
      >;
      res.status(201).json(parseCharRow(row));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/:id/avatar', upload.single('avatar'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No image file uploaded.' });
      return;
    }
    const safeName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    fs.writeFileSync(path.join(avatarsDir, safeName), file.buffer);
    const avatarUrl = `/assets-local/avatars/${encodeURIComponent(safeName)}`;
    db.prepare('UPDATE characters SET avatar_url = ? WHERE id = ?').run(
      avatarUrl,
      String(req.params.id)
    );
    res.json({ avatar_url: avatarUrl });
  });

  return router;
}
