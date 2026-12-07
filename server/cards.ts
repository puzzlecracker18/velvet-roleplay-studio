import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { DatabaseSync } from 'node:sqlite';
import { newId } from './db.ts';

export interface ParsedLoreEntry {
  keys: string[];
  secondary_keys: string[];
  comment: string;
  content: string;
  constant: boolean;
  selective: boolean;
  enabled: boolean;
  sort_order: number;
  position: number;
  depth: number;
  scan_depth: number | null;
  case_sensitive: boolean;
  match_whole_words: boolean;
}

export interface ParsedLorebook {
  name: string;
  description: string;
  entries: ParsedLoreEntry[];
}

export interface ParsedCharacterCard {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  alternate_greetings: string[];
  mes_example: string;
  system_prompt: string;
  post_history_instructions: string;
  creator_notes: string;
  tags: string[];
  talkativeness: number;
  character_book?: ParsedLorebook;
}

function decodeTextPayload(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }
  const decoded = Buffer.from(trimmed, 'base64').toString('utf-8');
  return JSON.parse(decoded);
}

/**
 * Extracts SillyTavern / Character Card V2/V3 JSON from PNG tEXt, zTXt, or iTXt chunks.
 * Prefers `ccv3` if present, falls back to `chara`.
 */
export function extractCardJsonFromPng(pngBuffer: Buffer): Record<string, unknown> {
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (pngBuffer.length < 8 || !pngBuffer.subarray(0, 8).equals(pngSig)) {
    throw new Error('Invalid PNG signature');
  }

  const found: Record<string, string> = {};
  let offset = 8;

  while (offset + 8 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString('latin1');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > pngBuffer.length) break;
    const chunkData = pngBuffer.subarray(dataStart, dataEnd);

    if (type === 'tEXt') {
      const nul = chunkData.indexOf(0);
      if (nul !== -1) {
        const key = chunkData.subarray(0, nul).toString('latin1').toLowerCase();
        if (key === 'chara' || key === 'ccv3') {
          found[key] = chunkData.subarray(nul + 1).toString('utf-8');
        }
      }
    } else if (type === 'zTXt') {
      const nul = chunkData.indexOf(0);
      if (nul !== -1 && nul + 2 <= chunkData.length) {
        const key = chunkData.subarray(0, nul).toString('latin1').toLowerCase();
        const method = chunkData[nul + 1];
        if ((key === 'chara' || key === 'ccv3') && method === 0) {
          const inflated = zlib.inflateSync(chunkData.subarray(nul + 2));
          found[key] = inflated.toString('utf-8');
        }
      }
    } else if (type === 'iTXt') {
      const nul1 = chunkData.indexOf(0);
      if (nul1 !== -1 && nul1 + 3 <= chunkData.length) {
        const key = chunkData.subarray(0, nul1).toString('latin1').toLowerCase();
        if (key === 'chara' || key === 'ccv3') {
          const compFlag = chunkData[nul1 + 1];
          const compMethod = chunkData[nul1 + 2];
          let idx = nul1 + 3;
          const nul2 = chunkData.indexOf(0, idx);
          if (nul2 !== -1) {
            idx = nul2 + 1;
            const nul3 = chunkData.indexOf(0, idx);
            if (nul3 !== -1) {
              const payload = chunkData.subarray(nul3 + 1);
              if (compFlag === 1 && compMethod === 0) {
                found[key] = zlib.inflateSync(payload).toString('utf-8');
              } else {
                found[key] = payload.toString('utf-8');
              }
            }
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  const rawPayload = found['ccv3'] ?? found['chara'];
  if (!rawPayload) {
    throw new Error('No SillyTavern character metadata (chara/ccv3) found in PNG');
  }

  const parsed = decodeTextPayload(rawPayload);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Decoded character metadata is not an object');
  }
  return parsed as Record<string, unknown>;
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function asStringArray(v: unknown): string[] {
  if (Array.isArray(v)) {
    return v.map((item) => (typeof item === 'string' ? item : String(item))).filter(Boolean);
  }
  if (typeof v === 'string' && v.trim()) {
    return v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function normalizeLorebookJson(raw: unknown, fallbackName = 'Imported Lorebook'): ParsedLorebook {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawEntries = obj.entries;
  const entryList: Record<string, unknown>[] = Array.isArray(rawEntries)
    ? rawEntries.filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    : rawEntries && typeof rawEntries === 'object'
      ? Object.values(rawEntries).filter((e): e is Record<string, unknown> =>
          Boolean(e && typeof e === 'object')
        )
      : [];

  const entries: ParsedLoreEntry[] = entryList.map((e, idx) => {
    const keys = asStringArray(e.keys ?? e.key);
    const secondaryKeys = asStringArray(e.secondary_keys ?? e.keysecondary);
    const enabled = e.enabled !== undefined ? Boolean(e.enabled) : !Boolean(e.disable);
    const sortOrder = Number(e.insertion_order ?? e.order ?? e.displayIndex ?? idx * 10 + 100);
    const positionNum = typeof e.position === 'number' ? e.position : 0;

    return {
      keys,
      secondary_keys: secondaryKeys,
      comment: asString(e.comment) || asString(e.name) || keys[0] || `Entry ${idx + 1}`,
      content: asString(e.content),
      constant: Boolean(e.constant),
      selective: e.selective === undefined ? true : Boolean(e.selective),
      enabled,
      sort_order: Number.isFinite(sortOrder) ? sortOrder : 100,
      position: positionNum,
      depth: Number.isFinite(Number(e.depth)) ? Number(e.depth) : 4,
      scan_depth: typeof e.scanDepth === 'number' ? e.scanDepth : null,
      case_sensitive: Boolean(e.caseSensitive ?? e.case_sensitive),
      match_whole_words: Boolean(e.matchWholeWords ?? e.match_whole_words),
    };
  });

  return {
    name: asString(obj.name) || fallbackName,
    description: asString(obj.description),
    entries: entries.filter((e) => e.content.trim().length > 0),
  };
}

export function normalizeCharacterCard(raw: Record<string, unknown>): ParsedCharacterCard {
  const data =
    raw.data && typeof raw.data === 'object'
      ? (raw.data as Record<string, unknown>)
      : raw;

  const talkRaw = Number(
    data.talkativeness ??
      raw.talkativeness ??
      (data.extensions && typeof data.extensions === 'object'
        ? (data.extensions as Record<string, unknown>).talkativeness
        : undefined) ??
      0.5
  );

  const name = asString(data.name) || asString(raw.name) || 'Unnamed Character';
  const rawBook = data.character_book ?? raw.character_book;
  const characterBook =
    rawBook && typeof rawBook === 'object'
      ? normalizeLorebookJson(rawBook, `${name}'s Lorebook`)
      : undefined;

  return {
    name,
    description: asString(data.description) || asString(raw.description),
    personality: asString(data.personality) || asString(raw.personality),
    scenario: asString(data.scenario) || asString(raw.scenario),
    first_mes: asString(data.first_mes) || asString(raw.first_mes),
    alternate_greetings: asStringArray(data.alternate_greetings),
    mes_example: asString(data.mes_example) || asString(raw.mes_example),
    system_prompt: asString(data.system_prompt),
    post_history_instructions: asString(data.post_history_instructions),
    creator_notes: asString(data.creator_notes) || asString(raw.creatorcomment),
    tags: asStringArray(data.tags ?? raw.tags),
    talkativeness: Number.isFinite(talkRaw) ? Math.min(1, Math.max(0, talkRaw)) : 0.5,
    character_book: characterBook && characterBook.entries.length > 0 ? characterBook : undefined,
  };
}

export function saveLorebookToDb(
  db: DatabaseSync,
  book: ParsedLorebook,
  opts: { isGlobal?: boolean; sourceFile?: string } = {}
): string {
  if (opts.sourceFile) {
    const existing = db
      .prepare('SELECT id FROM lorebooks WHERE source_file = ?')
      .get(opts.sourceFile) as { id: string } | undefined;
    if (existing) {
      return existing.id;
    }
  }

  const id = newId();
  db.prepare(
    'INSERT INTO lorebooks (id, name, description, is_global, source_file, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    book.name,
    book.description,
    opts.isGlobal ? 1 : 0,
    opts.sourceFile ?? '',
    Date.now()
  );

  const insertEntry = db.prepare(`
    INSERT INTO lore_entries (
      id, lorebook_id, keys_json, secondary_keys_json, comment, content,
      constant, selective, enabled, sort_order, position, depth, scan_depth,
      case_sensitive, match_whole_words
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const e of book.entries) {
    insertEntry.run(
      newId(),
      id,
      JSON.stringify(e.keys),
      JSON.stringify(e.secondary_keys),
      e.comment,
      e.content,
      e.constant ? 1 : 0,
      e.selective ? 1 : 0,
      e.enabled ? 1 : 0,
      e.sort_order,
      e.position,
      e.depth,
      e.scan_depth,
      e.case_sensitive ? 1 : 0,
      e.match_whole_words ? 1 : 0
    );
  }

  return id;
}

export function saveCharacterToDb(
  db: DatabaseSync,
  card: ParsedCharacterCard,
  opts: { avatarUrl?: string; sourceFile?: string } = {}
): string {
  if (opts.sourceFile) {
    const existing = db
      .prepare('SELECT id FROM characters WHERE source_file = ?')
      .get(opts.sourceFile) as { id: string } | undefined;
    if (existing) {
      return existing.id;
    }
  }

  let embeddedBookId: string | null = null;
  if (card.character_book && card.character_book.entries.length > 0) {
    embeddedBookId = saveLorebookToDb(db, card.character_book, {
      isGlobal: false,
      sourceFile: opts.sourceFile ? `embedded:${opts.sourceFile}` : '',
    });
  }

  const id = newId();
  db.prepare(`
    INSERT INTO characters (
      id, name, avatar_url, description, personality, scenario, first_mes,
      alternate_greetings_json, mes_example, system_prompt, post_history_instructions,
      creator_notes, tags_json, talkativeness, embedded_lorebook_id, source_file, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    card.name,
    opts.avatarUrl ?? '',
    card.description,
    card.personality,
    card.scenario,
    card.first_mes,
    JSON.stringify(card.alternate_greetings),
    card.mes_example,
    card.system_prompt,
    card.post_history_instructions,
    card.creator_notes,
    JSON.stringify(card.tags),
    card.talkativeness,
    embeddedBookId,
    opts.sourceFile ?? '',
    Date.now()
  );

  return id;
}

export interface SyncReport {
  charactersImported: number;
  charactersSkipped: number;
  lorebooksImported: number;
  backgroundsCopied: number;
  ambientCopied: number;
  errors: string[];
}

export function syncFromSillyTavern(
  db: DatabaseSync,
  sillyRoot: string,
  dataDir: string
): SyncReport {
  const report: SyncReport = {
    charactersImported: 0,
    charactersSkipped: 0,
    lorebooksImported: 0,
    backgroundsCopied: 0,
    ambientCopied: 0,
    errors: [],
  };

  if (!fs.existsSync(sillyRoot)) {
    throw new Error(`SillyTavern folder not found: ${sillyRoot}`);
  }

  const avatarsDir = path.join(dataDir, 'avatars');
  const backgroundsDir = path.join(dataDir, 'backgrounds');
  const ambientDir = path.join(dataDir, 'ambient');
  fs.mkdirSync(avatarsDir, { recursive: true });
  fs.mkdirSync(backgroundsDir, { recursive: true });
  fs.mkdirSync(ambientDir, { recursive: true });

  // 1. Characters (.png / .json)
  const charsDir = path.join(sillyRoot, 'characters');
  if (fs.existsSync(charsDir)) {
    const files = fs.readdirSync(charsDir);
    for (const file of files) {
      const fullPath = path.join(charsDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      const ext = path.extname(file).toLowerCase();
      if (ext !== '.png' && ext !== '.json') continue;

      const sourceTag = `st:char:${file}`;
      const already = db
        .prepare('SELECT id FROM characters WHERE source_file = ?')
        .get(sourceTag);
      if (already) {
        report.charactersSkipped++;
        continue;
      }

      try {
        let rawObj: Record<string, unknown>;
        let avatarUrl = '';
        if (ext === '.png') {
          const buf = fs.readFileSync(fullPath);
          rawObj = extractCardJsonFromPng(buf);
          const safeName = `${Date.now()}-${file.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          fs.copyFileSync(fullPath, path.join(avatarsDir, safeName));
          avatarUrl = `/assets-local/avatars/${encodeURIComponent(safeName)}`;
        } else {
          rawObj = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as Record<string, unknown>;
        }
        const card = normalizeCharacterCard(rawObj);
        saveCharacterToDb(db, card, { avatarUrl, sourceFile: sourceTag });
        report.charactersImported++;
      } catch (err) {
        report.errors.push(`${file}: ${(err as Error).message}`);
      }
    }
  }

  // 2. Worlds / Lorebooks (.json)
  const worldsDir = path.join(sillyRoot, 'worlds');
  if (fs.existsSync(worldsDir)) {
    for (const file of fs.readdirSync(worldsDir)) {
      const fullPath = path.join(worldsDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      if (path.extname(file).toLowerCase() !== '.json') continue;

      const sourceTag = `st:world:${file}`;
      const already = db
        .prepare('SELECT id FROM lorebooks WHERE source_file = ?')
        .get(sourceTag);
      if (already) continue;

      try {
        const raw = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
        const book = normalizeLorebookJson(raw, path.basename(file, '.json'));
        if (book.entries.length > 0) {
          saveLorebookToDb(db, book, { isGlobal: false, sourceFile: sourceTag });
          report.lorebooksImported++;
        }
      } catch (err) {
        report.errors.push(`world ${file}: ${(err as Error).message}`);
      }
    }
  }

  // 3. Backgrounds
  const stBgDir = path.join(sillyRoot, 'backgrounds');
  if (fs.existsSync(stBgDir)) {
    for (const file of fs.readdirSync(stBgDir)) {
      const fullPath = path.join(stBgDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      if (!/\.(png|jpe?g|webp|gif)$/i.test(file)) continue;
      const dest = path.join(backgroundsDir, file);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(fullPath, dest);
        report.backgroundsCopied++;
      }
    }
  }

  // 4. Ambient Audio
  const stAmbDir = path.join(sillyRoot, 'assets', 'ambient');
  if (fs.existsSync(stAmbDir)) {
    for (const file of fs.readdirSync(stAmbDir)) {
      const fullPath = path.join(stAmbDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      if (!/\.(mp3|ogg|wav|m4a|flac|webm)$/i.test(file)) continue;
      const dest = path.join(ambientDir, file);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(fullPath, dest);
        report.ambientCopied++;
      }
    }
  }

  return report;
}
