import type { DatabaseSync } from 'node:sqlite';
import type { Content } from '@google/genai';
import { DEFAULT_SYSTEM_PROMPT, getSetting } from './db.ts';

export interface CharacterRow {
  id: string;
  name: string;
  avatar_url: string;
  description: string;
  personality: string;
  scenario: string;
  first_mes: string;
  alternate_greetings_json: string;
  mes_example: string;
  system_prompt: string;
  post_history_instructions: string;
  creator_notes: string;
  tags_json: string;
  talkativeness: number;
  embedded_lorebook_id: string | null;
}

export interface PersonaRow {
  id: string;
  name: string;
  avatar_url: string;
  description: string;
}

export interface ChatRow {
  id: string;
  title: string;
  is_group: number;
  narrator_enabled: number;
  group_turn_mode: string;
  persona_id: string | null;
  author_note: string;
  author_note_depth: number;
  system_prompt_override: string;
  model_override: string;
  temperature: number;
  top_p: number;
  top_k: number;
  max_output_tokens: number;
  thinking_budget: number;
  memory_threshold_tokens: number;
  keep_recent_messages: number;
  auto_brutal_memory: number;
}

export interface MessageRow {
  id: string;
  chat_id: string;
  seq: number;
  role: 'user' | 'assistant' | 'narrator' | 'system';
  character_id: string | null;
  speaker_name: string;
  swipes_json: string;
  active_swipe: number;
  is_ooc: number;
  summarized_in_part: number | null;
  token_count: number;
  created_at: number;
}

export interface BrutalPartRow {
  id: string;
  chat_id: string;
  part_number: number;
  start_seq: number;
  end_seq: number;
  message_count: number;
  summary_text: string;
  talking_patterns_json: string;
  is_locked: number;
  token_count: number;
  created_at: number;
}

export interface VoiceProfileRow {
  id: string;
  chat_id: string;
  character_id: string | null;
  character_name: string;
  speech_style: string;
  verbal_tics: string;
  formatting_habits: string;
  relationship_tone: string;
  signature_quotes_json: string;
  is_locked: number;
  updated_at: number;
}

export interface LoreEntryRow {
  id: string;
  lorebook_id: string;
  keys_json: string;
  secondary_keys_json: string;
  comment: string;
  content: string;
  constant: number;
  selective: number;
  enabled: number;
  sort_order: number;
  position: number;
  depth: number;
  scan_depth: number | null;
  case_sensitive: number;
  match_whole_words: number;
  lorebook_name?: string;
}

export interface MemoryStatus {
  thresholdTokens: number;
  keepRecentMessages: number;
  autoBrutalMemory: boolean;
  fixedPromptTokens: number;
  recentMessagesTokens: number;
  totalActiveTokens: number;
  remainingTokens: number;
  avgTokensPerMessage: number;
  messagesPendingUntilForgetting: number;
  unsummarizedMessageCount: number;
  totalMessageCount: number;
  partsCount: number;
  overflowMessageCount: number;
  shouldTriggerBrutalMemory: boolean;
  percentUsed: number;
}

export interface PromptSectionPreview {
  key: string;
  label: string;
  tokens: number;
  content: string;
}

export interface AssembledPrompt {
  systemInstruction: string;
  contents: Content[];
  sections: PromptSectionPreview[];
  triggeredLoreEntries: Array<{ id: string; comment: string; lorebookName: string; keys: string[] }>;
  memoryStatus: MemoryStatus;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // ~3.8 characters per token is a slightly conservative estimate for English/prose roleplay
  return Math.max(1, Math.ceil(text.length / 3.8));
}

export function getActiveMessageText(msg: MessageRow): string {
  try {
    const swipes = JSON.parse(msg.swipes_json) as string[];
    if (Array.isArray(swipes) && swipes.length > 0) {
      const idx = Math.min(Math.max(0, msg.active_swipe), swipes.length - 1);
      return swipes[idx] ?? '';
    }
  } catch {
    // ignore malformed json
  }
  return '';
}

export function applyMacros(text: string, userName: string, charName: string): string {
  if (!text) return '';
  return text
    .replace(/\{\{user\}\}/gi, userName || 'User')
    .replace(/<USER>/g, userName || 'User')
    .replace(/\{\{char\}\}/gi, charName || 'Character')
    .replace(/<BOT>/g, charName || 'Character');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(
  haystack: string,
  keyword: string,
  caseSensitive: boolean,
  wholeWord: boolean
): boolean {
  const k = keyword.trim();
  if (!k) return false;
  if (wholeWord) {
    const flags = caseSensitive ? '' : 'i';
    const rx = new RegExp(`\\b${escapeRegExp(k)}\\b`, flags);
    return rx.test(haystack);
  }
  if (caseSensitive) {
    return haystack.includes(k);
  }
  return haystack.toLowerCase().includes(k.toLowerCase());
}

export function matchLoreEntries(
  entries: LoreEntryRow[],
  recentTexts: string[],
  scenarioContext: string
): LoreEntryRow[] {
  const matched: LoreEntryRow[] = [];

  for (const entry of entries) {
    if (!entry.enabled || !entry.content.trim()) continue;
    if (entry.constant) {
      matched.push(entry);
      continue;
    }

    let keys: string[] = [];
    let secondaryKeys: string[] = [];
    try {
      keys = JSON.parse(entry.keys_json) as string[];
      secondaryKeys = JSON.parse(entry.secondary_keys_json) as string[];
    } catch {
      continue;
    }
    if (keys.length === 0) continue;

    const scanDepth = entry.scan_depth && entry.scan_depth > 0 ? entry.scan_depth : 6;
    const windowText = [
      ...recentTexts.slice(-scanDepth),
      scenarioContext,
    ].join('\n');

    const cs = Boolean(entry.case_sensitive);
    const ww = Boolean(entry.match_whole_words);
    const primaryHit = keys.some((k) => matchesKeyword(windowText, k, cs, ww));
    if (!primaryHit) continue;

    if (entry.selective && secondaryKeys.length > 0) {
      const secondaryHit = secondaryKeys.some((k) => matchesKeyword(windowText, k, cs, ww));
      if (!secondaryHit) continue;
    }

    matched.push(entry);
  }

  return matched.sort((a, b) => a.sort_order - b.sort_order);
}

export function getChatParticipants(db: DatabaseSync, chatId: string): CharacterRow[] {
  return db
    .prepare(`
      SELECT c.*
      FROM chat_participants cp
      JOIN characters c ON c.id = cp.character_id
      WHERE cp.chat_id = ? AND cp.is_muted = 0
      ORDER BY cp.sort_order ASC
    `)
    .all(chatId) as unknown as CharacterRow[];
}

export function getApplicableLoreEntries(
  db: DatabaseSync,
  chatId: string,
  participants: CharacterRow[]
): LoreEntryRow[] {
  const bookIds = new Set<string>();

  const globals = db
    .prepare('SELECT id FROM lorebooks WHERE is_global = 1')
    .all() as Array<{ id: string }>;
  for (const b of globals) bookIds.add(b.id);

  const attached = db
    .prepare('SELECT lorebook_id FROM chat_lorebooks WHERE chat_id = ?')
    .all(chatId) as Array<{ lorebook_id: string }>;
  for (const b of attached) bookIds.add(b.lorebook_id);

  for (const p of participants) {
    if (p.embedded_lorebook_id) {
      bookIds.add(p.embedded_lorebook_id);
    }
  }

  if (bookIds.size === 0) return [];

  const placeholders = Array.from(bookIds)
    .map(() => '?')
    .join(', ');
  return db
    .prepare(`
      SELECT le.*, lb.name AS lorebook_name
      FROM lore_entries le
      JOIN lorebooks lb ON lb.id = le.lorebook_id
      WHERE le.lorebook_id IN (${placeholders}) AND le.enabled = 1
      ORDER BY le.sort_order ASC
    `)
    .all(...Array.from(bookIds)) as unknown as LoreEntryRow[];
}

export function assemblePrompt(
  db: DatabaseSync,
  chatId: string,
  options: {
    targetCharacterId?: string | null;
    isNarratorTurn?: boolean;
    continueLastAssistant?: boolean;
  } = {}
): AssembledPrompt {
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId) as ChatRow | undefined;
  if (!chat) {
    throw new Error(`Chat not found: ${chatId}`);
  }

  const participants = getChatParticipants(db, chatId);
  const targetChar =
    (options.targetCharacterId
      ? participants.find((p) => p.id === options.targetCharacterId)
      : undefined) ?? participants[0];

  const persona = chat.persona_id
    ? (db.prepare('SELECT * FROM personas WHERE id = ?').get(chat.persona_id) as
        | PersonaRow
        | undefined)
    : undefined;

  const userName = persona?.name || 'Traveler';
  const charName = options.isNarratorTurn
    ? 'Narrator'
    : targetChar?.name || participants[0]?.name || 'Character';

  const defaultSys = getSetting<string>(db, 'default_system_prompt', DEFAULT_SYSTEM_PROMPT);
  const allMessages = db
    .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY seq ASC')
    .all(chatId) as unknown as MessageRow[];

  const brutalParts = db
    .prepare('SELECT * FROM brutal_memory_parts WHERE chat_id = ? ORDER BY part_number ASC')
    .all(chatId) as unknown as BrutalPartRow[];

  const voiceProfiles = db
    .prepare('SELECT * FROM character_voice_profiles WHERE chat_id = ? ORDER BY character_name ASC')
    .all(chatId) as unknown as VoiceProfileRow[];

  // 1. System Rules
  const sysParts: string[] = [applyMacros(chat.system_prompt_override || defaultSys, userName, charName)];
  if (targetChar?.system_prompt) {
    sysParts.push(applyMacros(targetChar.system_prompt, userName, charName));
  }
  if (chat.is_group) {
    const names = participants.map((p) => p.name).join(', ');
    if (options.isNarratorTurn) {
      sysParts.push(
        `[GROUP ROLEPLAY — NARRATOR TURN]\nActive cast: ${names}.\nYou are acting purely as the atmospheric Narrator. Describe sensory details, environmental shifts, tension, and NPC reactions without hijacking {{user}} (${userName}) or taking long dialogue monologues for named cast members.`
      );
    } else if (targetChar) {
      sysParts.push(
        `[GROUP ROLEPLAY — ACTIVE SPEAKER: ${targetChar.name}]\nActive cast in this scene: ${names}.\nWrite ONLY ${targetChar.name}'s next response/actions. Stay faithful to ${targetChar.name}'s distinct voice and never write dialogue for other cast members or ${userName}.`
      );
    }
  }
  const systemSection = sysParts.filter(Boolean).join('\n\n');

  // 2. Character Card(s) & Persona
  const castBlocks: string[] = [];
  for (const p of participants) {
    const focusTag = targetChar && p.id === targetChar.id ? ' (ACTIVE SPEAKER)' : '';
    const pieces = [
      `### Character: ${p.name}${focusTag}`,
      p.description ? `Description:\n${applyMacros(p.description, userName, p.name)}` : '',
      p.personality ? `Personality:\n${applyMacros(p.personality, userName, p.name)}` : '',
      p.scenario ? `Scenario:\n${applyMacros(p.scenario, userName, p.name)}` : '',
      p.mes_example ? `Example Dialogue:\n${applyMacros(p.mes_example, userName, p.name)}` : '',
    ].filter(Boolean);
    castBlocks.push(pieces.join('\n\n'));
  }

  if (persona) {
    castBlocks.push(
      `### Player Persona (${persona.name})\n${applyMacros(persona.description, persona.name, charName)}`
    );
  }
  const characterPersonaSection = castBlocks.join('\n\n---\n\n');

  // 3. BRUTAL MEMORY (First thing in memory!) & Character Talking Pattern DNA
  const brutalLines: string[] = [];
  if (brutalParts.length > 0 || voiceProfiles.length > 0) {
    brutalLines.push(
      '=== BRUTAL MEMORY (READ FIRST — CANONICAL PLOT HISTORY & CHARACTER TALKING PATTERNS) ==='
    );
    brutalLines.push(
      'CRITICAL INSTRUCTION: Read this Brutal Memory and every Character Talking Pattern DNA profile FIRST before continuing the recent chat. Never violate established facts below, and strictly maintain each character’s exact speech cadence, diction, verbal tics, and formatting style.'
    );

    if (voiceProfiles.length > 0) {
      brutalLines.push('\n## Character Talking Pattern DNA');
      for (const vp of voiceProfiles) {
        let quotes: string[] = [];
        try {
          quotes = JSON.parse(vp.signature_quotes_json) as string[];
        } catch {
          quotes = [];
        }
        brutalLines.push(
          [
            `### ${vp.character_name} — Voice & Mannerisms`,
            vp.speech_style ? `- Speech Style & Rhythm: ${vp.speech_style}` : '',
            vp.verbal_tics ? `- Verbal Tics / Vocabulary: ${vp.verbal_tics}` : '',
            vp.formatting_habits ? `- Formatting Habits: ${vp.formatting_habits}` : '',
            vp.relationship_tone ? `- Tone Toward ${userName}: ${vp.relationship_tone}` : '',
            quotes.length > 0
              ? `- Signature Verbatim Lines (preserve this voice):\n${quotes.map((q) => `  > ${q}`).join('\n')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        );
      }
    }

    if (brutalParts.length > 0) {
      brutalLines.push('\n## Part-Wise Brutal Plot & State Ledger');
      for (const part of brutalParts) {
        brutalLines.push(
          `### Part ${part.part_number} (Messages ${part.start_seq}–${part.end_seq})\n${part.summary_text}`
        );
      }
    }
    brutalLines.push('=== END BRUTAL MEMORY ===');
  }
  const brutalMemorySection = brutalLines.join('\n');

  // 4. World Info / Lorebooks
  const unsummarizedMessages = allMessages.filter((m) => m.summarized_in_part === null);
  const recentTexts = unsummarizedMessages.map((m) => getActiveMessageText(m));
  const scenarioCtx = participants.map((p) => `${p.scenario}\n${p.description}`).join('\n');
  const candidateLore = getApplicableLoreEntries(db, chatId, participants);
  const triggeredLore = matchLoreEntries(candidateLore, recentTexts, scenarioCtx);

  const loreSection =
    triggeredLore.length > 0
      ? `[WORLD INFO / LOREBOOK CONTEXT]\n${triggeredLore
          .map((e) => `• ${e.comment || 'Lore'}: ${applyMacros(e.content, userName, charName)}`)
          .join('\n\n')}`
      : '';

  // 5. Author's Note + Post-history instructions
  const authorNoteText = chat.author_note?.trim()
    ? `[Author's Note / Priority Direction: ${applyMacros(chat.author_note.trim(), userName, charName)}]`
    : '';
  const postHistoryText = targetChar?.post_history_instructions?.trim()
    ? `[Post-History Rule: ${applyMacros(targetChar.post_history_instructions.trim(), userName, charName)}]`
    : '';
  const combinedAuthorSection = [authorNoteText, postHistoryText].filter(Boolean).join('\n');

  // Build Gemini systemInstruction (System + Character Cards + Persona + Brutal Memory FIRST + Lorebooks)
  // Note: Placing Brutal Memory inside systemInstruction OR as the first pinned memory block right before recent turns ensures it is literally the FIRST memory context the model processes!
  // Let's put System + Character/Persona in systemInstruction, AND inject Brutal Memory + Lorebooks as the very first memory framing turn (and anchor) before recent verbatim messages so the conversation starts directly with Brutal Memory!
  const fullSystemInstruction = [systemSection, characterPersonaSection, loreSection]
    .filter(Boolean)
    .join('\n\n========================================\n\n');

  const contents: Content[] = [];

  if (brutalMemorySection) {
    contents.push({
      role: 'user',
      parts: [{ text: brutalMemorySection }],
    });
    contents.push({
      role: 'model',
      parts: [
        {
          text: `[Memory & Voice Lock Acknowledged: I have loaded Brutal Memory Parts 1–${brutalParts.length} and will preserve every character's exact talking pattern and all established plot facts.]`,
        },
      ],
    });
  }

  // Convert unsummarized messages into alternating Gemini Content turns
  const activeHistoryLines: Array<{ role: 'user' | 'model'; text: string; msg: MessageRow }> = [];
  for (const m of unsummarizedMessages) {
    const rawText = applyMacros(getActiveMessageText(m), userName, m.speaker_name || charName);
    if (!rawText.trim()) continue;
    const geminiRole: 'user' | 'model' = m.role === 'user' ? 'user' : 'model';
    const labeled =
      chat.is_group || m.role === 'narrator'
        ? `${m.speaker_name || (m.role === 'user' ? userName : 'Narrator')}: ${rawText}`
        : rawText;
    activeHistoryLines.push({ role: geminiRole, text: labeled, msg: m });
  }

  // Inject Author's Note at configured depth from the end
  if (combinedAuthorSection) {
    const depth = Math.max(0, chat.author_note_depth ?? 2);
    const insertIdx = Math.max(0, activeHistoryLines.length - depth);
    activeHistoryLines.splice(insertIdx, 0, {
      role: 'user',
      text: combinedAuthorSection,
      msg: {
        id: 'author-note',
        chat_id: chatId,
        seq: 0,
        role: 'system',
        character_id: null,
        speaker_name: "Author's Note",
        swipes_json: '[]',
        active_swipe: 0,
        is_ooc: 1,
        summarized_in_part: null,
        token_count: 0,
        created_at: 0,
      },
    });
  }

  // Merge consecutive same-role messages so Gemini's strict user/model turn rules stay valid
  for (const item of activeHistoryLines) {
    const last = contents[contents.length - 1];
    if (last && last.role === item.role) {
      const prevText = last.parts?.[0]?.text ?? '';
      last.parts = [{ text: `${prevText}\n\n${item.text}` }];
    } else {
      contents.push({
        role: item.role,
        parts: [{ text: item.text }],
      });
    }
  }

  if (options.continueLastAssistant && contents.length > 0 && contents[contents.length - 1].role === 'model') {
    contents.push({
      role: 'user',
      parts: [
        {
          text: '(OOC: Continue seamlessly from the exact end of your previous message without repeating yourself.)',
        },
      ],
    });
  } else if (contents.length === 0 || contents[contents.length - 1].role === 'model') {
    // If user triggers AI to speak again (e.g., group next speaker or continue), add a minimal cue
    const cue = options.isNarratorTurn
      ? `[Continue the scene as Narrator.]`
      : `[Continue the scene as ${charName}.]`;
    contents.push({
      role: 'user',
      parts: [{ text: cue }],
    });
  }

  // Ensure first turn in contents is 'user' (Gemini requirement)
  if (contents.length > 0 && contents[0].role !== 'user') {
    contents.unshift({
      role: 'user',
      parts: [{ text: '[Begin scene.]' }],
    });
  }

  // Compute section breakdowns & MemoryStatus countdown
  const recentHistoryPreview = unsummarizedMessages
    .map((m) => `${m.speaker_name || m.role}: ${getActiveMessageText(m)}`)
    .join('\n\n');

  const sections: PromptSectionPreview[] = [
    { key: 'system', label: 'System & Group Rules', tokens: estimateTokens(systemSection), content: systemSection },
    {
      key: 'characters',
      label: 'Character Card(s) & Persona',
      tokens: estimateTokens(characterPersonaSection),
      content: characterPersonaSection,
    },
    {
      key: 'brutal_memory',
      label: `Brutal Memory (${brutalParts.length} parts, ${voiceProfiles.length} voice profiles)`,
      tokens: estimateTokens(brutalMemorySection),
      content: brutalMemorySection || '(No Brutal Memory parts yet — will trigger at threshold.)',
    },
    {
      key: 'lore',
      label: `Triggered Lorebooks (${triggeredLore.length})`,
      tokens: estimateTokens(loreSection),
      content: loreSection || '(No lorebook keywords triggered yet.)',
    },
    {
      key: 'history',
      label: `Recent Verbatim History (${unsummarizedMessages.length} messages)`,
      tokens: unsummarizedMessages.reduce(
        (sum, m) => sum + (m.token_count > 0 ? m.token_count : estimateTokens(getActiveMessageText(m))),
        0
      ),
      content: recentHistoryPreview || '(No messages yet.)',
    },
    {
      key: 'author_note',
      label: "Author's Note & Post-History",
      tokens: estimateTokens(combinedAuthorSection),
      content: combinedAuthorSection || '(Empty)',
    },
  ];

  const fixedPromptTokens =
    sections[0].tokens +
    sections[1].tokens +
    sections[2].tokens +
    sections[3].tokens +
    sections[5].tokens;
  const recentMessagesTokens = sections[4].tokens;
  const totalActiveTokens = fixedPromptTokens + recentMessagesTokens;
  const thresholdTokens = Math.max(2000, chat.memory_threshold_tokens || 20000);
  const keepRecent = Math.max(2, chat.keep_recent_messages || 10);
  const remainingTokens = Math.max(0, thresholdTokens - totalActiveTokens);

  const nonEmptyMsgTokens = unsummarizedMessages
    .map((m) => (m.token_count > 0 ? m.token_count : estimateTokens(getActiveMessageText(m))))
    .filter((t) => t > 0);

  // Use rolling average of recent messages (last 12) so countdown reflects current prose length
  const sample = nonEmptyMsgTokens.slice(-12);
  const avgTokensPerMessage =
    sample.length >= 2
      ? Math.max(30, Math.round(sample.reduce((a, b) => a + b, 0) / sample.length))
      : 160;

  const messagesPendingUntilForgetting =
    remainingTokens <= 0 ? 0 : Math.floor(remainingTokens / avgTokensPerMessage);

  const overflowMessageCount = Math.max(0, unsummarizedMessages.length - keepRecent);
  const shouldTriggerBrutalMemory =
    totalActiveTokens >= thresholdTokens && overflowMessageCount >= 2;

  const memoryStatus: MemoryStatus = {
    thresholdTokens,
    keepRecentMessages: keepRecent,
    autoBrutalMemory: Boolean(chat.auto_brutal_memory),
    fixedPromptTokens,
    recentMessagesTokens,
    totalActiveTokens,
    remainingTokens,
    avgTokensPerMessage,
    messagesPendingUntilForgetting,
    unsummarizedMessageCount: unsummarizedMessages.length,
    totalMessageCount: allMessages.length,
    partsCount: brutalParts.length,
    overflowMessageCount,
    shouldTriggerBrutalMemory,
    percentUsed: Math.min(100, Math.round((totalActiveTokens / thresholdTokens) * 100)),
  };

  return {
    systemInstruction: fullSystemInstruction,
    contents,
    sections,
    triggeredLoreEntries: triggeredLore.map((e) => ({
      id: e.id,
      comment: e.comment,
      lorebookName: e.lorebook_name ?? 'Lorebook',
      keys: (() => {
        try {
          return JSON.parse(e.keys_json) as string[];
        } catch {
          return [];
        }
      })(),
    })),
    memoryStatus,
  };
}
