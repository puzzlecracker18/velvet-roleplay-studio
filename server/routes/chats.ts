import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getSetting, newId } from '../db.ts';
import { countGeminiTokens, pickNextGroupSpeaker, streamGeminiResponse, type SafetyMode } from '../gemini.ts';
import {
  applyMacros,
  assemblePrompt,
  estimateTokens,
  getActiveMessageText,
  getChatParticipants,
  type ChatRow,
  type CharacterRow,
  type MessageRow,
  type PersonaRow,
} from '../promptEngine.ts';
import { runBrutalMemoryCompression } from '../brutalMemory.ts';

function serializeMessage(m: MessageRow) {
  let swipes: string[] = [];
  try {
    swipes = JSON.parse(m.swipes_json) as string[];
  } catch {
    swipes = [];
  }
  return {
    id: m.id,
    chat_id: m.chat_id,
    seq: m.seq,
    role: m.role,
    character_id: m.character_id,
    speaker_name: m.speaker_name,
    swipes,
    active_swipe: m.active_swipe,
    is_ooc: Boolean(m.is_ooc),
    summarized_in_part: m.summarized_in_part,
    token_count: m.token_count,
    created_at: m.created_at,
  };
}

function serializeChatDetail(db: DatabaseSync, chatId: string) {
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId) as
    | (ChatRow & Record<string, unknown>)
    | undefined;
  if (!chat) return null;

  const participants = db
    .prepare(`
      SELECT c.*, cp.sort_order, cp.is_muted
      FROM chat_participants cp
      JOIN characters c ON c.id = cp.character_id
      WHERE cp.chat_id = ?
      ORDER BY cp.sort_order ASC
    `)
    .all(chatId) as Array<Record<string, unknown>>;

  const messages = (
    db
      .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY seq ASC')
      .all(chatId) as unknown as MessageRow[]
  ).map(serializeMessage);

  const brutalParts = (
    db
      .prepare('SELECT * FROM brutal_memory_parts WHERE chat_id = ? ORDER BY part_number ASC')
      .all(chatId) as Array<Record<string, unknown>>
  ).map((p) => ({
    ...p,
    is_locked: Boolean(p.is_locked),
    talking_patterns: JSON.parse(String(p.talking_patterns_json || '[]')),
  }));

  const voiceProfiles = (
    db
      .prepare('SELECT * FROM character_voice_profiles WHERE chat_id = ? ORDER BY character_name ASC')
      .all(chatId) as Array<Record<string, unknown>>
  ).map((vp) => ({
    ...vp,
    is_locked: Boolean(vp.is_locked),
    signature_quotes: JSON.parse(String(vp.signature_quotes_json || '[]')),
  }));

  const attachedLorebookIds = (
    db.prepare('SELECT lorebook_id FROM chat_lorebooks WHERE chat_id = ?').all(chatId) as Array<{
      lorebook_id: string;
    }>
  ).map((r) => r.lorebook_id);

  const assembled = assemblePrompt(db, chatId);

  return {
    chat: {
      ...chat,
      is_group: Boolean(chat.is_group),
      narrator_enabled: Boolean(chat.narrator_enabled),
      ambient_locked: Boolean(chat.ambient_locked),
      auto_brutal_memory: Boolean(chat.auto_brutal_memory),
    },
    participants: participants.map((p) => ({
      ...p,
      is_muted: Boolean(p.is_muted),
      tags: JSON.parse(String(p.tags_json || '[]')),
      alternate_greetings: JSON.parse(String(p.alternate_greetings_json || '[]')),
    })),
    messages,
    brutalParts,
    voiceProfiles,
    attachedLorebookIds,
    memoryStatus: assembled.memoryStatus,
    triggeredLoreEntries: assembled.triggeredLoreEntries,
  };
}

export function createChatsRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const chats = db
      .prepare('SELECT * FROM chats ORDER BY updated_at DESC')
      .all() as Array<ChatRow & Record<string, unknown>>;

    const summaries = chats.map((c) => {
      const participants = db
        .prepare(`
          SELECT c.id, c.name, c.avatar_url
          FROM chat_participants cp
          JOIN characters c ON c.id = cp.character_id
          WHERE cp.chat_id = ?
          ORDER BY cp.sort_order ASC
        `)
        .all(c.id) as Array<{ id: string; name: string; avatar_url: string }>;

      const lastMsg = db
        .prepare('SELECT swipes_json, active_swipe, speaker_name FROM messages WHERE chat_id = ? ORDER BY seq DESC LIMIT 1')
        .get(c.id) as { swipes_json: string; active_swipe: number; speaker_name: string } | undefined;

      let preview = '';
      if (lastMsg) {
        try {
          const swipes = JSON.parse(lastMsg.swipes_json) as string[];
          preview = (swipes[lastMsg.active_swipe] ?? swipes[0] ?? '').slice(0, 90);
        } catch {
          preview = '';
        }
      }

      const assembled = assemblePrompt(db, c.id);

      return {
        id: c.id,
        title: c.title,
        is_group: Boolean(c.is_group),
        narrator_enabled: Boolean(c.narrator_enabled),
        background_url: c.background_url,
        accent_color: c.accent_color,
        parent_chat_id: c.parent_chat_id,
        updated_at: c.updated_at,
        participants,
        preview,
        memoryStatus: assembled.memoryStatus,
      };
    });

    res.json(summaries);
  });

  router.post('/', (req, res) => {
    const b = req.body ?? {};
    const charIds: string[] = Array.isArray(b.characterIds)
      ? b.characterIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      : typeof b.characterId === 'string' && b.characterId
        ? [b.characterId]
        : [];

    if (charIds.length === 0) {
      res.status(400).json({ error: 'Select at least one character to start a roleplay.' });
      return;
    }

    const chars = charIds
      .map((cid) => db.prepare('SELECT * FROM characters WHERE id = ?').get(cid) as CharacterRow | undefined)
      .filter((c): c is CharacterRow => Boolean(c));

    if (chars.length === 0) {
      res.status(404).json({ error: 'Selected character(s) not found.' });
      return;
    }

    const defaultPersona = db
      .prepare('SELECT * FROM personas ORDER BY is_default DESC, created_at ASC LIMIT 1')
      .get() as PersonaRow | undefined;

    const personaId = typeof b.personaId === 'string' && b.personaId ? b.personaId : (defaultPersona?.id ?? null);
    const persona = personaId
      ? (db.prepare('SELECT * FROM personas WHERE id = ?').get(personaId) as PersonaRow | undefined)
      : defaultPersona;

    const isGroup = Boolean(b.isGroup || chars.length > 1);
    const narratorEnabled = Boolean(b.narratorEnabled ?? false);
    const title =
      typeof b.title === 'string' && b.title.trim()
        ? b.title.trim()
        : isGroup
          ? chars.map((c) => c.name).join(' & ')
          : chars[0].name;

    const threshold = getSetting<number>(db, 'default_memory_threshold_tokens', 20000);
    const keepRecent = getSetting<number>(db, 'default_keep_recent_messages', 10);
    const now = Date.now();
    const chatId = newId();

    db.prepare(`
      INSERT INTO chats (
        id, title, is_group, narrator_enabled, group_turn_mode, persona_id,
        background_url, background_blur, background_dim, glass_opacity, accent_color,
        ambient_url, ambient_locked, ambient_volume,
        author_note, author_note_depth, system_prompt_override, model_override,
        temperature, top_p, top_k, max_output_tokens, thinking_budget,
        memory_threshold_tokens, keep_recent_messages, auto_brutal_memory,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'auto', ?, ?, 8, 0.52, 0.68, '', ?, 0, 0.35, '', 2, '', '', 0.9, 0.95, 40, 2048, -1, ?, ?, 1, ?, ?)
    `).run(
      chatId,
      title,
      isGroup ? 1 : 0,
      narratorEnabled ? 1 : 0,
      personaId,
      String(b.backgroundUrl ?? ''),
      String(b.ambientUrl ?? ''),
      threshold,
      keepRecent,
      now,
      now
    );

    const insertPart = db.prepare(
      'INSERT INTO chat_participants (id, chat_id, character_id, sort_order, is_muted) VALUES (?, ?, ?, ?, 0)'
    );
    chars.forEach((c, idx) => insertPart.run(newId(), chatId, c.id, idx));

    // Seed initial greeting(s)
    const userName = persona?.name || 'Traveler';
    let seq = 1;
    const primary = chars[0];
    const altGreetings: string[] = (() => {
      try {
        return JSON.parse(primary.alternate_greetings_json || '[]') as string[];
      } catch {
        return [];
      }
    })();

    const greetingSwipes = [primary.first_mes, ...altGreetings]
      .filter((g) => typeof g === 'string' && g.trim().length > 0)
      .map((g) => applyMacros(g, userName, primary.name));

    if (greetingSwipes.length > 0) {
      db.prepare(`
        INSERT INTO messages (
          id, chat_id, seq, role, character_id, speaker_name, swipes_json, active_swipe,
          is_ooc, summarized_in_part, token_count, created_at
        ) VALUES (?, ?, ?, 'assistant', ?, ?, ?, 0, 0, NULL, ?, ?)
      `).run(
        newId(),
        chatId,
        seq++,
        primary.id,
        primary.name,
        JSON.stringify(greetingSwipes),
        estimateTokens(greetingSwipes[0]),
        now
      );
    }

    const detail = serializeChatDetail(db, chatId);
    res.status(201).json(detail);
  });

  router.get('/:id', (req, res) => {
    const detail = serializeChatDetail(db, req.params.id);
    if (!detail) {
      res.status(404).json({ error: 'Chat not found' });
      return;
    }
    res.json(detail);
  });

  router.patch('/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id) as
      | (ChatRow & Record<string, unknown>)
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Chat not found' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE chats SET
        title = ?,
        is_group = ?,
        narrator_enabled = ?,
        group_turn_mode = ?,
        persona_id = ?,
        background_url = ?,
        background_blur = ?,
        background_dim = ?,
        glass_opacity = ?,
        accent_color = ?,
        ambient_url = ?,
        ambient_locked = ?,
        ambient_volume = ?,
        author_note = ?,
        author_note_depth = ?,
        system_prompt_override = ?,
        model_override = ?,
        temperature = ?,
        top_p = ?,
        top_k = ?,
        max_output_tokens = ?,
        thinking_budget = ?,
        memory_threshold_tokens = ?,
        keep_recent_messages = ?,
        auto_brutal_memory = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      String(b.title ?? existing.title),
      b.is_group !== undefined ? (b.is_group ? 1 : 0) : Number(existing.is_group),
      b.narrator_enabled !== undefined ? (b.narrator_enabled ? 1 : 0) : Number(existing.narrator_enabled),
      String(b.group_turn_mode ?? existing.group_turn_mode),
      (b.persona_id !== undefined ? b.persona_id : existing.persona_id) as string | null,
      String(b.background_url ?? existing.background_url),
      Number(b.background_blur ?? existing.background_blur),
      Number(b.background_dim ?? existing.background_dim),
      Number(b.glass_opacity ?? existing.glass_opacity),
      String(b.accent_color ?? existing.accent_color),
      String(b.ambient_url ?? existing.ambient_url),
      b.ambient_locked !== undefined ? (b.ambient_locked ? 1 : 0) : Number(existing.ambient_locked),
      Number(b.ambient_volume ?? existing.ambient_volume),
      String(b.author_note ?? existing.author_note),
      Number(b.author_note_depth ?? existing.author_note_depth),
      String(b.system_prompt_override ?? existing.system_prompt_override),
      String(b.model_override ?? existing.model_override),
      Number(b.temperature ?? existing.temperature),
      Number(b.top_p ?? existing.top_p),
      Number(b.top_k ?? existing.top_k),
      Number(b.max_output_tokens ?? existing.max_output_tokens),
      Number(b.thinking_budget ?? existing.thinking_budget),
      b.memory_threshold_tokens !== undefined
        ? Math.max(2000, Number(b.memory_threshold_tokens))
        : Number(existing.memory_threshold_tokens),
      b.keep_recent_messages !== undefined
        ? Math.max(2, Number(b.keep_recent_messages))
        : Number(existing.keep_recent_messages),
      b.auto_brutal_memory !== undefined ? (b.auto_brutal_memory ? 1 : 0) : Number(existing.auto_brutal_memory),
      Date.now(),
      String(req.params.id)
    );

    if (Array.isArray(b.lorebookIds)) {
      db.prepare('DELETE FROM chat_lorebooks WHERE chat_id = ?').run(req.params.id);
      const ins = db.prepare('INSERT OR IGNORE INTO chat_lorebooks (chat_id, lorebook_id) VALUES (?, ?)');
      for (const lbId of b.lorebookIds) {
        if (typeof lbId === 'string') ins.run(req.params.id, lbId);
      }
    }

    if (Array.isArray(b.participantIds)) {
      db.prepare('DELETE FROM chat_participants WHERE chat_id = ?').run(req.params.id);
      const ins = db.prepare(
        'INSERT INTO chat_participants (id, chat_id, character_id, sort_order, is_muted) VALUES (?, ?, ?, ?, 0)'
      );
      b.participantIds.forEach((cid: unknown, idx: number) => {
        if (typeof cid === 'string') ins.run(newId(), req.params.id, cid, idx);
      });
    }

    res.json(serializeChatDetail(db, req.params.id));
  });

  router.delete('/:id', (req, res) => {
    db.prepare('DELETE FROM chats WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // Branch / fork chat from a specific message
  router.post('/:id/branch', (req, res) => {
    const source = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.id) as
      | (ChatRow & Record<string, unknown>)
      | undefined;
    if (!source) {
      res.status(404).json({ error: 'Chat not found' });
      return;
    }
    const targetMsgId = typeof req.body?.messageId === 'string' ? req.body.messageId : '';
    const targetMsg = targetMsgId
      ? (db
          .prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?')
          .get(targetMsgId, req.params.id) as MessageRow | undefined)
      : undefined;

    const cutoffSeq = targetMsg ? targetMsg.seq : Number.MAX_SAFE_INTEGER;
    const newChatId = newId();
    const now = Date.now();
    const branchTitle =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : `${source.title} (Branch)`;

    db.prepare(`
      INSERT INTO chats (
        id, title, is_group, narrator_enabled, group_turn_mode, persona_id,
        background_url, background_blur, background_dim, glass_opacity, accent_color,
        ambient_url, ambient_locked, ambient_volume,
        author_note, author_note_depth, system_prompt_override, model_override,
        temperature, top_p, top_k, max_output_tokens, thinking_budget,
        memory_threshold_tokens, keep_recent_messages, auto_brutal_memory,
        parent_chat_id, branched_from_message_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newChatId,
      branchTitle,
      Number(source.is_group),
      Number(source.narrator_enabled),
      String(source.group_turn_mode),
      source.persona_id,
      String(source.background_url),
      Number(source.background_blur),
      Number(source.background_dim),
      Number(source.glass_opacity),
      String(source.accent_color),
      String(source.ambient_url),
      Number(source.ambient_locked),
      Number(source.ambient_volume),
      String(source.author_note),
      Number(source.author_note_depth),
      String(source.system_prompt_override),
      String(source.model_override),
      Number(source.temperature),
      Number(source.top_p),
      Number(source.top_k),
      Number(source.max_output_tokens),
      Number(source.thinking_budget),
      Number(source.memory_threshold_tokens),
      Number(source.keep_recent_messages),
      Number(source.auto_brutal_memory),
      source.id,
      targetMsg?.id ?? null,
      now,
      now
    );

    const parts = db
      .prepare('SELECT * FROM chat_participants WHERE chat_id = ?')
      .all(source.id) as Array<{ character_id: string; sort_order: number; is_muted: number }>;
    const insPart = db.prepare(
      'INSERT INTO chat_participants (id, chat_id, character_id, sort_order, is_muted) VALUES (?, ?, ?, ?, ?)'
    );
    for (const p of parts) {
      insPart.run(newId(), newChatId, p.character_id, p.sort_order, p.is_muted);
    }

    const loreIds = db
      .prepare('SELECT lorebook_id FROM chat_lorebooks WHERE chat_id = ?')
      .all(source.id) as Array<{ lorebook_id: string }>;
    const insLore = db.prepare('INSERT INTO chat_lorebooks (chat_id, lorebook_id) VALUES (?, ?)');
    for (const l of loreIds) insLore.run(newChatId, l.lorebook_id);

    const msgs = db
      .prepare('SELECT * FROM messages WHERE chat_id = ? AND seq <= ? ORDER BY seq ASC')
      .all(source.id, cutoffSeq) as unknown as MessageRow[];
    const insMsg = db.prepare(`
      INSERT INTO messages (
        id, chat_id, seq, role, character_id, speaker_name, swipes_json, active_swipe,
        is_ooc, summarized_in_part, token_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of msgs) {
      insMsg.run(
        newId(),
        newChatId,
        m.seq,
        m.role,
        m.character_id,
        m.speaker_name,
        m.swipes_json,
        m.active_swipe,
        m.is_ooc,
        m.summarized_in_part,
        m.token_count,
        m.created_at
      );
    }

    const maxPartInMsgs = msgs.reduce(
      (max, m) => (m.summarized_in_part && m.summarized_in_part > max ? m.summarized_in_part : max),
      0
    );
    if (maxPartInMsgs > 0) {
      const memParts = db
        .prepare('SELECT * FROM brutal_memory_parts WHERE chat_id = ? AND part_number <= ? ORDER BY part_number ASC')
        .all(source.id, maxPartInMsgs) as Array<Record<string, unknown>>;
      const insMem = db.prepare(`
        INSERT INTO brutal_memory_parts (
          id, chat_id, part_number, start_seq, end_seq, message_count,
          summary_text, talking_patterns_json, is_locked, token_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const mp of memParts) {
        insMem.run(
          newId(),
          newChatId,
          Number(mp.part_number),
          Number(mp.start_seq),
          Number(mp.end_seq),
          Number(mp.message_count),
          String(mp.summary_text),
          String(mp.talking_patterns_json),
          Number(mp.is_locked),
          Number(mp.token_count),
          Number(mp.created_at)
        );
      }

      const vps = db
        .prepare('SELECT * FROM character_voice_profiles WHERE chat_id = ?')
        .all(source.id) as Array<Record<string, unknown>>;
      const insVp = db.prepare(`
        INSERT INTO character_voice_profiles (
          id, chat_id, character_id, character_name, speech_style, verbal_tics,
          formatting_habits, relationship_tone, signature_quotes_json, is_locked, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const vp of vps) {
        insVp.run(
          newId(),
          newChatId,
          (vp.character_id as string | null) ?? null,
          String(vp.character_name),
          String(vp.speech_style),
          String(vp.verbal_tics),
          String(vp.formatting_habits),
          String(vp.relationship_tone),
          String(vp.signature_quotes_json),
          Number(vp.is_locked),
          Number(vp.updated_at)
        );
      }
    }

    res.status(201).json(serializeChatDetail(db, newChatId));
  });

  // Update a message (edit content or switch active swipe)
  router.patch('/:id/messages/:messageId', (req, res) => {
    const msg = db
      .prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?')
      .get(req.params.messageId, req.params.id) as MessageRow | undefined;
    if (!msg) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    const b = req.body ?? {};
    let swipes: string[] = [];
    try {
      swipes = JSON.parse(msg.swipes_json) as string[];
    } catch {
      swipes = [''];
    }
    let activeSwipe = msg.active_swipe;

    if (typeof b.active_swipe === 'number' && swipes.length > 0) {
      activeSwipe = Math.min(Math.max(0, b.active_swipe), swipes.length - 1);
    }
    if (typeof b.content === 'string') {
      if (swipes.length === 0) swipes = [''];
      swipes[activeSwipe] = b.content;
    }

    const activeText = swipes[activeSwipe] ?? '';
    const tokenCount = estimateTokens(activeText);

    db.prepare(
      'UPDATE messages SET swipes_json = ?, active_swipe = ?, token_count = ? WHERE id = ?'
    ).run(JSON.stringify(swipes), activeSwipe, tokenCount, msg.id);
    db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(Date.now(), req.params.id);

    const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(msg.id) as unknown as MessageRow;
    const assembled = assemblePrompt(db, req.params.id);
    res.json({ message: serializeMessage(updated), memoryStatus: assembled.memoryStatus });
  });

  router.delete('/:id/messages/:messageId', (req, res) => {
    const msg = db
      .prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?')
      .get(req.params.messageId, req.params.id) as MessageRow | undefined;
    if (!msg) {
      res.status(404).json({ error: 'Message not found' });
      return;
    }
    const deleteAfter = Boolean(req.query.truncate === '1');
    if (deleteAfter) {
      db.prepare('DELETE FROM messages WHERE chat_id = ? AND seq >= ?').run(req.params.id, msg.seq);
    } else {
      db.prepare('DELETE FROM messages WHERE id = ?').run(msg.id);
    }
    db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(Date.now(), req.params.id);
    const assembled = assemblePrompt(db, req.params.id);
    res.json({ ok: true, memoryStatus: assembled.memoryStatus });
  });

  // Prompt Inspector (plus optional live Gemini countTokens calibration)
  router.get('/:id/prompt-preview', async (req, res) => {
    try {
      const assembled = assemblePrompt(db, req.params.id);
      const chat = db
        .prepare('SELECT model_override FROM chats WHERE id = ?')
        .get(req.params.id) as { model_override: string };
      const apiKey = getSetting<string>(db, 'gemini_api_key', '');
      const model = chat?.model_override || getSetting<string>(db, 'default_model', 'gemini-2.5-flash');

      let exactGeminiTokens: number | null = null;
      if (req.query.live === '1' && apiKey) {
        exactGeminiTokens = await countGeminiTokens(
          apiKey,
          model,
          assembled.systemInstruction,
          assembled.contents
        );
      }

      res.json({
        model,
        exactGeminiTokens,
        sections: assembled.sections,
        triggeredLoreEntries: assembled.triggeredLoreEntries,
        memoryStatus: assembled.memoryStatus,
      });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  // Manual Brutal Memory compression
  router.post('/:id/brutal-memory/compress', async (_req, res) => {
    try {
      const result = await runBrutalMemoryCompression(db, _req.params.id, { force: true });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/:id/brutal-memory/parts/:partId', (req, res) => {
    const part = db
      .prepare('SELECT * FROM brutal_memory_parts WHERE id = ? AND chat_id = ?')
      .get(req.params.partId, req.params.id) as Record<string, unknown> | undefined;
    if (!part) {
      res.status(404).json({ error: 'Memory part not found' });
      return;
    }
    const b = req.body ?? {};
    const summaryText = typeof b.summary_text === 'string' ? b.summary_text : String(part.summary_text);
    const isLocked = b.is_locked !== undefined ? (b.is_locked ? 1 : 0) : Number(part.is_locked);
    db.prepare(
      'UPDATE brutal_memory_parts SET summary_text = ?, is_locked = ?, token_count = ? WHERE id = ?'
    ).run(summaryText, isLocked, estimateTokens(summaryText), req.params.partId);

    const updated = db
      .prepare('SELECT * FROM brutal_memory_parts WHERE id = ?')
      .get(req.params.partId) as Record<string, unknown>;
    const assembled = assemblePrompt(db, req.params.id);
    res.json({
      part: {
        ...updated,
        is_locked: Boolean(updated.is_locked),
        talking_patterns: JSON.parse(String(updated.talking_patterns_json || '[]')),
      },
      memoryStatus: assembled.memoryStatus,
    });
  });

  router.delete('/:id/brutal-memory/parts/:partId', (req, res) => {
    const part = db
      .prepare('SELECT * FROM brutal_memory_parts WHERE id = ? AND chat_id = ?')
      .get(req.params.partId, req.params.id) as { part_number: number } | undefined;
    if (!part) {
      res.status(404).json({ error: 'Memory part not found' });
      return;
    }
    db.prepare(
      'UPDATE messages SET summarized_in_part = NULL WHERE chat_id = ? AND summarized_in_part >= ?'
    ).run(req.params.id, part.part_number);
    db.prepare(
      'DELETE FROM brutal_memory_parts WHERE chat_id = ? AND part_number >= ?'
    ).run(req.params.id, part.part_number);

    const assembled = assemblePrompt(db, req.params.id);
    res.json({ ok: true, memoryStatus: assembled.memoryStatus });
  });

  // Voice Profiles (Talking Pattern DNA)
  router.post('/:id/voice-profiles', (req, res) => {
    const b = req.body ?? {};
    const name = typeof b.character_name === 'string' && b.character_name.trim() ? b.character_name.trim() : 'Character';
    const id = newId();
    db.prepare(`
      INSERT INTO character_voice_profiles (
        id, chat_id, character_id, character_name, speech_style, verbal_tics,
        formatting_habits, relationship_tone, signature_quotes_json, is_locked, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.params.id,
      b.character_id ?? null,
      name,
      String(b.speech_style ?? ''),
      String(b.verbal_tics ?? ''),
      String(b.formatting_habits ?? ''),
      String(b.relationship_tone ?? ''),
      JSON.stringify(Array.isArray(b.signature_quotes) ? b.signature_quotes : []),
      b.is_locked ? 1 : 0,
      Date.now()
    );
    const created = db
      .prepare('SELECT * FROM character_voice_profiles WHERE id = ?')
      .get(id) as Record<string, unknown>;
    res.status(201).json({
      ...created,
      is_locked: Boolean(created.is_locked),
      signature_quotes: JSON.parse(String(created.signature_quotes_json || '[]')),
    });
  });

  router.put('/:id/voice-profiles/:profileId', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM character_voice_profiles WHERE id = ? AND chat_id = ?')
      .get(req.params.profileId, req.params.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Voice profile not found' });
      return;
    }
    const b = req.body ?? {};
    db.prepare(`
      UPDATE character_voice_profiles
      SET character_name = ?, speech_style = ?, verbal_tics = ?, formatting_habits = ?,
          relationship_tone = ?, signature_quotes_json = ?, is_locked = ?, updated_at = ?
      WHERE id = ?
    `).run(
      String(b.character_name ?? existing.character_name),
      String(b.speech_style ?? existing.speech_style),
      String(b.verbal_tics ?? existing.verbal_tics),
      String(b.formatting_habits ?? existing.formatting_habits),
      String(b.relationship_tone ?? existing.relationship_tone),
      String(
        b.signature_quotes !== undefined
          ? JSON.stringify(b.signature_quotes)
          : existing.signature_quotes_json
      ),
      b.is_locked !== undefined ? (b.is_locked ? 1 : 0) : Number(existing.is_locked),
      Date.now(),
      String(req.params.profileId)
    );
    const updated = db
      .prepare('SELECT * FROM character_voice_profiles WHERE id = ?')
      .get(req.params.profileId) as Record<string, unknown>;
    res.json({
      ...updated,
      is_locked: Boolean(updated.is_locked),
      signature_quotes: JSON.parse(String(updated.signature_quotes_json || '[]')),
    });
  });

  router.delete('/:id/voice-profiles/:profileId', (req, res) => {
    db.prepare('DELETE FROM character_voice_profiles WHERE id = ? AND chat_id = ?').run(
      req.params.profileId,
      req.params.id
    );
    res.json({ ok: true });
  });

  // Main SSE streaming generation endpoint
  router.post('/:id/generate', async (req, res) => {
    const chatId = req.params.id;
    const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId) as ChatRow | undefined;
    if (!chat) {
      res.status(404).json({ error: 'Chat not found' });
      return;
    }

    const apiKey = getSetting<string>(db, 'gemini_api_key', '');
    if (!apiKey.trim()) {
      res.status(400).json({ error: 'Gemini API key is missing. Add your Google AI Studio API key first.' });
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const sendEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const b = req.body ?? {};
      const mode: 'send' | 'regenerate' | 'continue' | 'group_next' =
        b.mode ?? 'send';
      const userText = typeof b.userText === 'string' ? b.userText : '';
      const isOoc = Boolean(b.isOoc);
      const targetMessageId = typeof b.targetMessageId === 'string' ? b.targetMessageId : '';

      const participants = getChatParticipants(db, chatId);
      const persona = chat.persona_id
        ? (db.prepare('SELECT * FROM personas WHERE id = ?').get(chat.persona_id) as
            | PersonaRow
            | undefined)
        : undefined;
      const userName = persona?.name || 'Traveler';

      const model = chat.model_override || getSetting<string>(db, 'default_model', 'gemini-2.5-flash');
      const safetyMode = getSetting<SafetyMode>(db, 'default_safety_mode', 'off');

      // 1. Insert user message if mode === 'send'
      if (mode === 'send' && userText.trim()) {
        const formattedText = isOoc && !/^\s*\(OOC:/i.test(userText)
          ? `(OOC: ${userText.trim()})`
          : userText;

        const maxSeqRow = db
          .prepare('SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM messages WHERE chat_id = ?')
          .get(chatId) as { maxSeq: number };
        const seq = (maxSeqRow?.maxSeq ?? 0) + 1;
        const msgId = newId();
        const tok = estimateTokens(formattedText);
        const now = Date.now();

        db.prepare(`
          INSERT INTO messages (
            id, chat_id, seq, role, character_id, speaker_name, swipes_json, active_swipe,
            is_ooc, summarized_in_part, token_count, created_at
          ) VALUES (?, ?, ?, 'user', NULL, ?, ?, 0, ?, NULL, ?, ?)
        `).run(msgId, chatId, seq, userName, JSON.stringify([formattedText]), isOoc ? 1 : 0, tok, now);

        const savedUser = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as unknown as MessageRow;
        sendEvent('user_message', serializeMessage(savedUser));
      }

      // 2. Check if Brutal Memory auto-threshold was reached BEFORE generating next reply
      if (chat.auto_brutal_memory) {
        const check = assemblePrompt(db, chatId);
        if (check.memoryStatus.shouldTriggerBrutalMemory) {
          sendEvent('status', { phase: 'compressing_memory' });
          const compression = await runBrutalMemoryCompression(db, chatId, { force: false });
          if (compression.triggered && compression.part) {
            sendEvent('brutal_memory', {
              part: {
                ...compression.part,
                is_locked: Boolean(compression.part.is_locked),
                talking_patterns: JSON.parse(compression.part.talking_patterns_json || '[]'),
              },
              voiceProfiles: compression.voiceProfiles?.map((vp) => ({
                ...vp,
                is_locked: Boolean(vp.is_locked),
                signature_quotes: JSON.parse(vp.signature_quotes_json || '[]'),
              })),
              memoryStatus: compression.memoryStatus,
            });
          }
        }
      }

      // 3. Determine target speaker (solo vs group vs narrator vs regenerate/continue)
      let targetCharId: string | null =
        typeof b.targetCharacterId === 'string' && b.targetCharacterId ? b.targetCharacterId : null;
      let isNarratorTurn = b.speakerType === 'narrator';
      let existingTargetMsg: MessageRow | undefined;

      if ((mode === 'regenerate' || mode === 'continue') && targetMessageId) {
        existingTargetMsg = db
          .prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?')
          .get(targetMessageId, chatId) as MessageRow | undefined;
        if (existingTargetMsg) {
          isNarratorTurn = existingTargetMsg.role === 'narrator';
          targetCharId = existingTargetMsg.character_id;
        }
      } else if (!targetCharId && !isNarratorTurn) {
        if (chat.is_group && participants.length > 0) {
          const lastNonUser = db
            .prepare(
              "SELECT * FROM messages WHERE chat_id = ? AND role != 'user' ORDER BY seq DESC LIMIT 1"
            )
            .get(chatId) as MessageRow | undefined;

          if (chat.group_turn_mode === 'round_robin') {
            const lastIdx = lastNonUser?.character_id
              ? participants.findIndex((p) => p.id === lastNonUser.character_id)
              : -1;
            const nextIdx = (lastIdx + 1) % participants.length;
            targetCharId = participants[nextIdx].id;
          } else if (chat.group_turn_mode === 'auto') {
            sendEvent('status', { phase: 'picking_speaker' });
            const recentMsgs = (
              db
                .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY seq DESC LIMIT 6')
                .all(chatId) as unknown as MessageRow[]
            ).reverse();
            const recentTranscript = recentMsgs
              .map((m) => `${m.speaker_name}: ${getActiveMessageText(m)}`)
              .join('\n');
            const picked = await pickNextGroupSpeaker({
              apiKey,
              model,
              participants,
              narratorEnabled: Boolean(chat.narrator_enabled),
              recentTranscript,
              lastSpeakerName: lastNonUser?.speaker_name ?? '',
              safetyMode,
            });
            if (picked.speakerType === 'narrator') {
              isNarratorTurn = true;
            } else {
              targetCharId = picked.characterId ?? participants[0].id;
            }
          } else {
            targetCharId = participants[0].id;
          }
        } else {
          targetCharId = participants[0]?.id ?? null;
        }
      }

      const targetChar = targetCharId
        ? participants.find((p) => p.id === targetCharId) ?? participants[0]
        : participants[0];

      const speakerName = isNarratorTurn ? 'Narrator' : targetChar?.name || 'Assistant';
      const msgRole: 'assistant' | 'narrator' = isNarratorTurn ? 'narrator' : 'assistant';

      // 4. Assemble prompt (with Brutal Memory + Character Talking Pattern DNA first)
      const assembled = assemblePrompt(db, chatId, {
        targetCharacterId: targetChar?.id,
        isNarratorTurn,
        continueLastAssistant: mode === 'continue',
      });

      // Prepare target message record (either new message, new swipe on regenerate, or appending on continue)
      let messageId = '';
      let swipes: string[] = [];
      let swipeIndex = 0;
      let prefixText = '';

      if (mode === 'regenerate' && existingTargetMsg) {
        messageId = existingTargetMsg.id;
        swipes = JSON.parse(existingTargetMsg.swipes_json) as string[];
        swipeIndex = swipes.length;
        swipes.push('');
      } else if (mode === 'continue' && existingTargetMsg) {
        messageId = existingTargetMsg.id;
        swipes = JSON.parse(existingTargetMsg.swipes_json) as string[];
        swipeIndex = existingTargetMsg.active_swipe;
        prefixText = swipes[swipeIndex] ?? '';
      } else {
        const maxSeqRow = db
          .prepare('SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM messages WHERE chat_id = ?')
          .get(chatId) as { maxSeq: number };
        const seq = (maxSeqRow?.maxSeq ?? 0) + 1;
        messageId = newId();
        swipes = [''];
        swipeIndex = 0;
        db.prepare(`
          INSERT INTO messages (
            id, chat_id, seq, role, character_id, speaker_name, swipes_json, active_swipe,
            is_ooc, summarized_in_part, token_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, 0, ?)
        `).run(
          messageId,
          chatId,
          seq,
          msgRole,
          isNarratorTurn ? null : targetChar?.id ?? null,
          speakerName,
          JSON.stringify(swipes),
          Date.now()
        );
      }

      sendEvent('status', { phase: 'generating', speakerName });
      sendEvent('assistant_start', {
        messageId,
        role: msgRole,
        character_id: isNarratorTurn ? null : targetChar?.id ?? null,
        speaker_name: speakerName,
        swipeIndex,
        prefixText,
      });

      const streamRes = await streamGeminiResponse({
        apiKey,
        model,
        systemInstruction: assembled.systemInstruction,
        contents: assembled.contents,
        temperature: chat.temperature ?? 0.9,
        topP: chat.top_p ?? 0.95,
        topK: chat.top_k ?? 40,
        maxOutputTokens: chat.max_output_tokens ?? 2048,
        thinkingBudget: chat.thinking_budget ?? -1,
        safetyMode,
        signal: abortController.signal,
        onChunk: (delta) => sendEvent('delta', { text: delta }),
      });

      const finalContent =
        mode === 'continue' && prefixText
          ? `${prefixText}${prefixText.endsWith(' ') || streamRes.fullText.startsWith(' ') ? '' : ' '}${streamRes.fullText}`
          : streamRes.fullText;

      swipes[swipeIndex] = finalContent || '(Empty response from Gemini — try adjusting safety settings or swiping.)';
      const tokenCount =
        mode !== 'continue' && streamRes.candidateTokens
          ? streamRes.candidateTokens
          : estimateTokens(swipes[swipeIndex]);

      db.prepare(
        'UPDATE messages SET swipes_json = ?, active_swipe = ?, token_count = ? WHERE id = ?'
      ).run(JSON.stringify(swipes), swipeIndex, tokenCount, messageId);
      db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(Date.now(), chatId);

      const finalMsg = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId) as unknown as MessageRow;
      const updatedAssembled = assemblePrompt(db, chatId);

      sendEvent('done', {
        message: serializeMessage(finalMsg),
        memoryStatus: updatedAssembled.memoryStatus,
        triggeredLoreEntries: updatedAssembled.triggeredLoreEntries,
      });
    } catch (err) {
      sendEvent('error', { error: (err as Error).message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  return router;
}
