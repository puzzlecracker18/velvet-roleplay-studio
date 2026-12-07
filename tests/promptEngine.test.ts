import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase, newId } from '../server/db.ts';
import { applyMacros, assemblePrompt, estimateTokens } from '../server/promptEngine.ts';
import { applyBrutalMemoryPart } from '../server/brutalMemory.ts';

test('applyMacros replaces {{user}} and {{char}} accurately', () => {
  const out = applyMacros('{{user}} greets {{char}} while <USER> watches <BOT>.', 'Aria', 'Zeta');
  assert.equal(out, 'Aria greets Zeta while Aria watches Zeta.');
});

test('assemblePrompt places Brutal Memory and Talking Pattern DNA before recent messages and tracks countdown', () => {
  const db = createDatabase(':memory:');
  const charId = newId();
  const chatId = newId();
  const now = Date.now();

  db.prepare(`
    INSERT INTO characters (
      id, name, description, personality, scenario, first_mes, created_at
    ) VALUES (?, 'Vesper', 'A sharp-tongued rogue.', 'Witty, guarded', 'Rainy alley', 'Stay sharp.', ?)
  `).run(charId, now);

  db.prepare(`
    INSERT INTO chats (
      id, title, is_group, narrator_enabled, group_turn_mode,
      memory_threshold_tokens, keep_recent_messages, auto_brutal_memory, created_at, updated_at
    ) VALUES (?, 'Vesper Test', 0, 0, 'auto', 4000, 4, 1, ?, ?)
  `).run(chatId, now, now);

  db.prepare(
    'INSERT INTO chat_participants (id, chat_id, character_id, sort_order, is_muted) VALUES (?, ?, ?, 0, 0)'
  ).run(newId(), chatId, charId);

  // Add 6 messages of ~200 chars each (~53 tokens each)
  for (let i = 1; i <= 6; i++) {
    const text = `Message ${i}: `.padEnd(200, 'x');
    db.prepare(`
      INSERT INTO messages (
        id, chat_id, seq, role, character_id, speaker_name, swipes_json, active_swipe,
        is_ooc, summarized_in_part, token_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?, ?)
    `).run(
      newId(),
      chatId,
      i,
      i % 2 === 1 ? 'user' : 'assistant',
      i % 2 === 1 ? null : charId,
      i % 2 === 1 ? 'Traveler' : 'Vesper',
      JSON.stringify([text]),
      estimateTokens(text),
      now + i
    );
  }

  // Compress first 2 messages into Brutal Memory Part 1
  const allMsgs = db
    .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY seq ASC')
    .all(chatId) as never[];

  applyBrutalMemoryPart(db, chatId, allMsgs.slice(0, 2), {
    partSummary: 'Traveler met Vesper under the broken clocktower and handed over the brass key.',
    talkingPatterns: [
      {
        characterName: 'Vesper',
        speechStyle: 'Clipped, dry, sarcastic one-liners mixed with quiet vigilance.',
        verbalTics: 'Calls the player "rookie", uses short pauses.',
        formattingHabits: '*actions in italics*, "dialogue in quotes"',
        relationshipTone: 'Reluctantly protective.',
        signatureQuotes: ['"Touch that lock again and you keep fewer fingers, rookie."'],
      },
    ],
  });

  const assembled = assemblePrompt(db, chatId);

  // Brutal Memory must appear as the very first memory turn in contents!
  assert.ok(assembled.contents.length >= 3);
  const firstTurnText = assembled.contents[0].parts?.[0]?.text ?? '';
  assert.match(firstTurnText, /BRUTAL MEMORY/);
  assert.match(firstTurnText, /Character Talking Pattern DNA/);
  assert.match(firstTurnText, /Part 1/);
  assert.match(firstTurnText, /Touch that lock again/);

  // Only the 4 unsummarized messages remain in recent verbatim history
  assert.equal(assembled.memoryStatus.partsCount, 1);
  assert.equal(assembled.memoryStatus.unsummarizedMessageCount, 4);
  assert.equal(assembled.memoryStatus.totalMessageCount, 6);
  assert.ok(assembled.memoryStatus.messagesPendingUntilForgetting > 0);
});
