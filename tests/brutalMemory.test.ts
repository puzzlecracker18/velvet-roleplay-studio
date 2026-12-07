import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, newId } from '../server/db.ts';
import {
  selectOverflowMessages,
  upsertVoiceProfiles,
} from '../server/brutalMemory.ts';
import type { MessageRow } from '../server/promptEngine.ts';

test('selectOverflowMessages keeps latest K verbatim messages intact', () => {
  const msgs = Array.from({ length: 14 }, (_, idx) => ({
    id: `m-${idx + 1}`,
    chat_id: 'c1',
    seq: idx + 1,
    role: idx % 2 === 0 ? 'user' : 'assistant',
    character_id: null,
    speaker_name: idx % 2 === 0 ? 'User' : 'Char',
    swipes_json: '["hi"]',
    active_swipe: 0,
    is_ooc: 0,
    summarized_in_part: null,
    token_count: 10,
    created_at: idx,
  })) as MessageRow[];

  const overflow = selectOverflowMessages(msgs, 10);
  assert.equal(overflow.length, 4);
  assert.deepEqual(
    overflow.map((m) => m.seq),
    [1, 2, 3, 4]
  );
});

test('upsertVoiceProfiles preserves locked talking pattern profiles and deduplicates quotes', () => {
  const db = createDatabase(':memory:');
  const chatId = newId();
  const now = Date.now();

  db.prepare(`
    INSERT INTO chats (
      id, title, is_group, narrator_enabled, group_turn_mode,
      memory_threshold_tokens, keep_recent_messages, auto_brutal_memory, created_at, updated_at
    ) VALUES (?, 'Voice Lock Test', 0, 0, 'auto', 20000, 10, 1, ?, ?)
  `).run(chatId, now, now);

  upsertVoiceProfiles(db, chatId, [
    {
      characterName: 'Zeta',
      speechStyle: 'Sardonic, rapid-fire',
      verbalTics: 'Sighs dramatically',
      formattingHabits: '*italics*',
      relationshipTone: 'Teasing',
      signatureQuotes: ['"Oh brilliant, another genius plan."'],
    },
  ]);

  // Lock Zeta's profile
  db.prepare('UPDATE character_voice_profiles SET is_locked = 1 WHERE chat_id = ?').run(chatId);

  const afterLockedUpdate = upsertVoiceProfiles(db, chatId, [
    {
      characterName: 'Zeta',
      speechStyle: 'Completely different style that should be ignored',
      verbalTics: 'None',
      formattingHabits: 'Plain',
      relationshipTone: 'Cold',
      signatureQuotes: ['"New quote"'],
    },
  ]);

  assert.equal(afterLockedUpdate.length, 1);
  assert.equal(afterLockedUpdate[0].speech_style, 'Sardonic, rapid-fire');
});
