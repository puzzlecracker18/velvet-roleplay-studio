import type { DatabaseSync } from 'node:sqlite';
import { Type } from '@google/genai';
import { newId, getSetting } from './db.ts';
import { generateStructuredJson, type SafetyMode } from './gemini.ts';
import {
  assemblePrompt,
  estimateTokens,
  getActiveMessageText,
  getChatParticipants,
  type BrutalPartRow,
  type MessageRow,
  type VoiceProfileRow,
} from './promptEngine.ts';

export interface ExtractedTalkingPattern {
  characterName: string;
  speechStyle: string;
  verbalTics: string;
  formattingHabits: string;
  relationshipTone: string;
  signatureQuotes: string[];
}

export interface BrutalExtractionPayload {
  partSummary: string;
  talkingPatterns: ExtractedTalkingPattern[];
}

const BRUTAL_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    partSummary: {
      type: Type.STRING,
      description:
        'Brutally concise, chronological factual ledger of everything important that happened in this chunk: key plot events, locations, physical state/injuries, items gained/lost, promises/secrets, and relationship shifts. Zero fluff.',
    },
    talkingPatterns: {
      type: Type.ARRAY,
      description:
        'Updated talking pattern DNA for each non-player character (and narrator if present) appearing in this chunk.',
      items: {
        type: Type.OBJECT,
        properties: {
          characterName: { type: Type.STRING },
          speechStyle: {
            type: Type.STRING,
            description: 'Sentence length, cadence, formality, accent/dialect, pacing.',
          },
          verbalTics: {
            type: Type.STRING,
            description: 'Recurring catchphrases, pet names, pauses, filler words, vocabulary quirks.',
          },
          formattingHabits: {
            type: Type.STRING,
            description: 'How narration vs dialogue is styled (e.g. *actions* vs "speech", ellipses, italics).',
          },
          relationshipTone: {
            type: Type.STRING,
            description: 'Current emotional attitude & way of addressing the player character.',
          },
          signatureQuotes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2 to 4 verbatim short dialogue lines from the chunk showing their exact voice.',
          },
        },
        required: [
          'characterName',
          'speechStyle',
          'verbalTics',
          'formattingHabits',
          'relationshipTone',
          'signatureQuotes',
        ],
      },
    },
  },
  required: ['partSummary', 'talkingPatterns'],
};

/**
 * Selects the oldest unsummarized messages to compress while strictly preserving
 * the latest `keepRecent` messages verbatim for immediate scene continuity.
 */
export function selectOverflowMessages(
  unsummarized: MessageRow[],
  keepRecent: number
): MessageRow[] {
  const safeKeep = Math.max(2, keepRecent);
  if (unsummarized.length <= safeKeep) return [];
  return unsummarized.slice(0, unsummarized.length - safeKeep);
}

/**
 * Merges newly extracted character talking patterns into existing per-chat voice profiles,
 * respecting locked profiles and deduplicating verbatim signature quotes.
 */
export function upsertVoiceProfiles(
  db: DatabaseSync,
  chatId: string,
  extracted: ExtractedTalkingPattern[]
): VoiceProfileRow[] {
  const participants = getChatParticipants(db, chatId);
  const now = Date.now();

  for (const pattern of extracted) {
    if (!pattern.characterName.trim()) continue;

    const existing = db
      .prepare(
        'SELECT * FROM character_voice_profiles WHERE chat_id = ? AND lower(character_name) = lower(?)'
      )
      .get(chatId, pattern.characterName.trim()) as VoiceProfileRow | undefined;

    if (existing && existing.is_locked) {
      continue;
    }

    const matchedChar = participants.find(
      (p) => p.name.toLowerCase() === pattern.characterName.trim().toLowerCase()
    );

    const prevQuotes: string[] = existing
      ? (() => {
          try {
            return JSON.parse(existing.signature_quotes_json) as string[];
          } catch {
            return [];
          }
        })()
      : [];

    const mergedQuotes = Array.from(
      new Set([...prevQuotes, ...pattern.signatureQuotes].map((q) => q.trim()).filter(Boolean))
    ).slice(-4);

    if (existing) {
      db.prepare(`
        UPDATE character_voice_profiles
        SET speech_style = ?,
            verbal_tics = ?,
            formatting_habits = ?,
            relationship_tone = ?,
            signature_quotes_json = ?,
            updated_at = ?
        WHERE id = ?
      `).run(
        pattern.speechStyle || existing.speech_style,
        pattern.verbalTics || existing.verbal_tics,
        pattern.formattingHabits || existing.formatting_habits,
        pattern.relationshipTone || existing.relationship_tone,
        JSON.stringify(mergedQuotes),
        now,
        existing.id
      );
    } else {
      db.prepare(`
        INSERT INTO character_voice_profiles (
          id, chat_id, character_id, character_name, speech_style, verbal_tics,
          formatting_habits, relationship_tone, signature_quotes_json, is_locked, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        newId(),
        chatId,
        matchedChar?.id ?? null,
        pattern.characterName.trim(),
        pattern.speechStyle,
        pattern.verbalTics,
        pattern.formattingHabits,
        pattern.relationshipTone,
        JSON.stringify(mergedQuotes),
        now
      );
    }
  }

  return db
    .prepare('SELECT * FROM character_voice_profiles WHERE chat_id = ? ORDER BY character_name ASC')
    .all(chatId) as unknown as VoiceProfileRow[];
}

export function applyBrutalMemoryPart(
  db: DatabaseSync,
  chatId: string,
  overflow: MessageRow[],
  payload: BrutalExtractionPayload
): { part: BrutalPartRow; voiceProfiles: VoiceProfileRow[] } {
  const maxPartRow = db
    .prepare('SELECT COALESCE(MAX(part_number), 0) AS maxPart FROM brutal_memory_parts WHERE chat_id = ?')
    .get(chatId) as { maxPart: number };

  const partNumber = (maxPartRow?.maxPart ?? 0) + 1;
  const startSeq = overflow[0].seq;
  const endSeq = overflow[overflow.length - 1].seq;
  const id = newId();
  const now = Date.now();
  const tokenCount = estimateTokens(payload.partSummary);

  db.prepare(`
    INSERT INTO brutal_memory_parts (
      id, chat_id, part_number, start_seq, end_seq, message_count,
      summary_text, talking_patterns_json, is_locked, token_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    id,
    chatId,
    partNumber,
    startSeq,
    endSeq,
    overflow.length,
    payload.partSummary.trim(),
    JSON.stringify(payload.talkingPatterns),
    tokenCount,
    now
  );

  const markStmt = db.prepare('UPDATE messages SET summarized_in_part = ? WHERE id = ?');
  for (const m of overflow) {
    markStmt.run(partNumber, m.id);
  }

  const voiceProfiles = upsertVoiceProfiles(db, chatId, payload.talkingPatterns);
  const part = db
    .prepare('SELECT * FROM brutal_memory_parts WHERE id = ?')
    .get(id) as unknown as BrutalPartRow;

  return { part, voiceProfiles };
}

export async function runBrutalMemoryCompression(
  db: DatabaseSync,
  chatId: string,
  options: { force?: boolean } = {}
): Promise<{
  triggered: boolean;
  part?: BrutalPartRow;
  voiceProfiles?: VoiceProfileRow[];
  memoryStatus: ReturnType<typeof assemblePrompt>['memoryStatus'];
}> {
  const assembled = assemblePrompt(db, chatId);
  if (!options.force && !assembled.memoryStatus.shouldTriggerBrutalMemory) {
    return { triggered: false, memoryStatus: assembled.memoryStatus };
  }

  const chat = db
    .prepare('SELECT keep_recent_messages, model_override FROM chats WHERE id = ?')
    .get(chatId) as { keep_recent_messages: number; model_override: string } | undefined;
  if (!chat) {
    throw new Error(`Chat not found: ${chatId}`);
  }

  const unsummarized = db
    .prepare('SELECT * FROM messages WHERE chat_id = ? AND summarized_in_part IS NULL ORDER BY seq ASC')
    .all(chatId) as unknown as MessageRow[];

  const overflow = selectOverflowMessages(unsummarized, chat.keep_recent_messages || 10);
  if (overflow.length === 0) {
    return { triggered: false, memoryStatus: assembled.memoryStatus };
  }

  const apiKey = getSetting<string>(db, 'gemini_api_key', '');
  const defaultModel = getSetting<string>(db, 'default_model', 'gemini-2.5-flash');
  const safetyMode = getSetting<SafetyMode>(db, 'default_safety_mode', 'off');
  const model = chat.model_override || defaultModel;

  const existingVoices = db
    .prepare('SELECT * FROM character_voice_profiles WHERE chat_id = ?')
    .all(chatId) as unknown as VoiceProfileRow[];

  const existingParts = db
    .prepare('SELECT part_number, summary_text FROM brutal_memory_parts WHERE chat_id = ? ORDER BY part_number ASC')
    .all(chatId) as Array<{ part_number: number; summary_text: string }>;

  const chunkTranscript = overflow
    .map((m) => `[#${m.seq} | ${m.speaker_name || m.role}${m.is_ooc ? ' (OOC)' : ''}]: ${getActiveMessageText(m)}`)
    .join('\n\n');

  const priorContext =
    existingParts.length > 0
      ? `Previous Brutal Memory Parts (do not repeat old events; focus on what happened NEXT in this new chunk):\n${existingParts
          .slice(-2)
          .map((p) => `Part ${p.part_number}: ${p.summary_text}`)
          .join('\n\n')}`
      : 'This is Part 1 (the start of the chat history).';

  const priorVoices =
    existingVoices.length > 0
      ? `Existing Character Voice Profiles (refine and enrich with new observations from this chunk):\n${existingVoices
          .map((v) => `- ${v.character_name}: ${v.speech_style} | Tics: ${v.verbal_tics}`)
          .join('\n')}`
      : '';

  const userPrompt = `${priorContext}

${priorVoices}

NEW MESSAGE CHUNK TO COMPRESS (Messages #${overflow[0].seq}–#${overflow[overflow.length - 1].seq}):
${chunkTranscript}

Produce:
1. "partSummary": A brutally concise, dense, factual ledger of every plot beat, location change, item/injury/status, promise, secret, and emotional shift in this chunk. Use crisp bullet points. Never omit concrete facts or names.
2. "talkingPatterns": For each non-player character (and Narrator if active) who spoke in this chunk, capture their exact talking pattern DNA (speech rhythm, diction, verbal tics, formatting habits, attitude toward the player) AND 2–4 short verbatim quote lines from the chunk that exemplify how they talk.`;

  const payload = await generateStructuredJson<BrutalExtractionPayload>({
    apiKey,
    model,
    systemInstruction:
      'You are a precision memory archivist for a roleplay engine. Extract dense factual continuity and exact character speech fingerprints without censoring or softening story facts.',
    userPrompt,
    responseSchema: BRUTAL_EXTRACTION_SCHEMA,
    safetyMode,
  });

  const applied = applyBrutalMemoryPart(db, chatId, overflow, payload);
  const updatedStatus = assemblePrompt(db, chatId).memoryStatus;

  return {
    triggered: true,
    part: applied.part,
    voiceProfiles: applied.voiceProfiles,
    memoryStatus: updatedStatus,
  };
}
