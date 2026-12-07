import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULT_SYSTEM_PROMPT = `You are an immersive, attentive roleplay partner and storyteller.
Stay strictly in character, preserve each character's distinct voice, speech rhythm, and personality, and drive scenes forward with sensory detail and emotional truth.
Never speak, act, or make decisions on behalf of {{user}} unless explicitly asked out-of-character.
Respect all established plot facts, relationships, and world lore.`;

export function newId(): string {
  return crypto.randomUUID();
}

export function createDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personas (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lorebooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_global INTEGER NOT NULL DEFAULT 0,
      source_file TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lore_entries (
      id TEXT PRIMARY KEY,
      lorebook_id TEXT NOT NULL REFERENCES lorebooks(id) ON DELETE CASCADE,
      keys_json TEXT NOT NULL DEFAULT '[]',
      secondary_keys_json TEXT NOT NULL DEFAULT '[]',
      comment TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      constant INTEGER NOT NULL DEFAULT 0,
      selective INTEGER NOT NULL DEFAULT 1,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 100,
      position INTEGER NOT NULL DEFAULT 0,
      depth INTEGER NOT NULL DEFAULT 4,
      scan_depth INTEGER,
      case_sensitive INTEGER NOT NULL DEFAULT 0,
      match_whole_words INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      personality TEXT NOT NULL DEFAULT '',
      scenario TEXT NOT NULL DEFAULT '',
      first_mes TEXT NOT NULL DEFAULT '',
      alternate_greetings_json TEXT NOT NULL DEFAULT '[]',
      mes_example TEXT NOT NULL DEFAULT '',
      system_prompt TEXT NOT NULL DEFAULT '',
      post_history_instructions TEXT NOT NULL DEFAULT '',
      creator_notes TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      talkativeness REAL NOT NULL DEFAULT 0.5,
      embedded_lorebook_id TEXT REFERENCES lorebooks(id) ON DELETE SET NULL,
      source_file TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      is_group INTEGER NOT NULL DEFAULT 0,
      narrator_enabled INTEGER NOT NULL DEFAULT 0,
      group_turn_mode TEXT NOT NULL DEFAULT 'auto',
      persona_id TEXT REFERENCES personas(id) ON DELETE SET NULL,
      background_url TEXT NOT NULL DEFAULT '',
      background_blur INTEGER NOT NULL DEFAULT 8,
      background_dim REAL NOT NULL DEFAULT 0.52,
      glass_opacity REAL NOT NULL DEFAULT 0.68,
      accent_color TEXT NOT NULL DEFAULT '',
      ambient_url TEXT NOT NULL DEFAULT '',
      ambient_locked INTEGER NOT NULL DEFAULT 0,
      ambient_volume REAL NOT NULL DEFAULT 0.35,
      author_note TEXT NOT NULL DEFAULT '',
      author_note_depth INTEGER NOT NULL DEFAULT 2,
      system_prompt_override TEXT NOT NULL DEFAULT '',
      model_override TEXT NOT NULL DEFAULT '',
      temperature REAL NOT NULL DEFAULT 0.9,
      top_p REAL NOT NULL DEFAULT 0.95,
      top_k INTEGER NOT NULL DEFAULT 40,
      max_output_tokens INTEGER NOT NULL DEFAULT 2048,
      thinking_budget INTEGER NOT NULL DEFAULT -1,
      memory_threshold_tokens INTEGER NOT NULL DEFAULT 20000,
      keep_recent_messages INTEGER NOT NULL DEFAULT 10,
      auto_brutal_memory INTEGER NOT NULL DEFAULT 1,
      parent_chat_id TEXT,
      branched_from_message_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_participants (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_muted INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS chat_lorebooks (
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      lorebook_id TEXT NOT NULL REFERENCES lorebooks(id) ON DELETE CASCADE,
      PRIMARY KEY (chat_id, lorebook_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      role TEXT NOT NULL,
      character_id TEXT REFERENCES characters(id) ON DELETE SET NULL,
      speaker_name TEXT NOT NULL DEFAULT '',
      swipes_json TEXT NOT NULL DEFAULT '[]',
      active_swipe INTEGER NOT NULL DEFAULT 0,
      is_ooc INTEGER NOT NULL DEFAULT 0,
      summarized_in_part INTEGER,
      token_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_chat_seq ON messages(chat_id, seq);

    CREATE TABLE IF NOT EXISTS brutal_memory_parts (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      part_number INTEGER NOT NULL,
      start_seq INTEGER NOT NULL,
      end_seq INTEGER NOT NULL,
      message_count INTEGER NOT NULL,
      summary_text TEXT NOT NULL DEFAULT '',
      talking_patterns_json TEXT NOT NULL DEFAULT '[]',
      is_locked INTEGER NOT NULL DEFAULT 0,
      token_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_brutal_parts_chat ON brutal_memory_parts(chat_id, part_number);

    CREATE TABLE IF NOT EXISTS character_voice_profiles (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      character_id TEXT,
      character_name TEXT NOT NULL,
      speech_style TEXT NOT NULL DEFAULT '',
      verbal_tics TEXT NOT NULL DEFAULT '',
      formatting_habits TEXT NOT NULL DEFAULT '',
      relationship_tone TEXT NOT NULL DEFAULT '',
      signature_quotes_json TEXT NOT NULL DEFAULT '[]',
      is_locked INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_voice_profiles_chat ON character_voice_profiles(chat_id);
  `);

  seedDefaults(db);
  return db;
}

function seedDefaults(db: DatabaseSync): void {
  const defaults: Record<string, unknown> = {
    gemini_api_key: '',
    default_model: 'gemini-2.5-flash',
    default_memory_threshold_tokens: 20000,
    default_keep_recent_messages: 10,
    default_safety_mode: 'off',
    sillytavern_path: 'C:\\Users\\rsfor\\SillyTavern\\data\\default-user',
    default_system_prompt: DEFAULT_SYSTEM_PROMPT,
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaults)) {
    insertSetting.run(k, JSON.stringify(v));
  }

  const personaCount = db.prepare('SELECT COUNT(*) AS c FROM personas').get() as { c: number };
  if (personaCount.c === 0) {
    db.prepare(
      'INSERT INTO personas (id, name, avatar_url, description, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      newId(),
      'Traveler',
      '',
      'A perceptive newcomer stepping into each world with quiet curiosity.',
      1,
      Date.now()
    );
  }
}

export function getSetting<T = unknown>(db: DatabaseSync, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(db: DatabaseSync, key: string, value: unknown): void {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
}

export function getAllSettings(db: DatabaseSync): Record<string, unknown> {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const result: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      result[r.key] = JSON.parse(r.value);
    } catch {
      result[r.key] = r.value;
    }
  }
  return result;
}
