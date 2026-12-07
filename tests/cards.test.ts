import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {
  extractCardJsonFromPng,
  normalizeCharacterCard,
  normalizeLorebookJson,
} from '../server/cards.ts';

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'latin1');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildMinimalPngWithText(key: string, payload: unknown, compressed = false): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const b64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64');
  let textChunk: Buffer;
  if (compressed) {
    const z = zlib.deflateSync(Buffer.from(b64, 'utf-8'));
    textChunk = makePngChunk('zTXt', Buffer.concat([Buffer.from(key + '\x00\x00', 'latin1'), z]));
  } else {
    textChunk = makePngChunk('tEXt', Buffer.from(`${key}\x00${b64}`, 'latin1'));
  }

  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    textChunk,
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('extracts SillyTavern chara tEXt metadata and normalizes V2 card', () => {
  const png = buildMinimalPngWithText('chara', {
    spec: 'chara_card_v2',
    data: {
      name: 'Lyra',
      description: 'Silver-tongued archivist of {{char}} tower.',
      first_mes: '"Well met, {{user}}."',
      alternate_greetings: ['"You are late."'],
      tags: ['fantasy', 'mystery'],
      character_book: {
        name: 'Lyra Lore',
        entries: [
          {
            keys: ['archive', 'lantern'],
            content: 'The Lantern Archive floats above the misty valley.',
            comment: 'Lantern Archive',
          },
        ],
      },
    },
  });

  const parsed = extractCardJsonFromPng(png);
  const card = normalizeCharacterCard(parsed);
  assert.equal(card.name, 'Lyra');
  assert.equal(card.alternate_greetings.length, 1);
  assert.equal(card.character_book?.entries.length, 1);
  assert.deepEqual(card.character_book?.entries[0].keys, ['archive', 'lantern']);
});

test('extracts zTXt compressed ccv3 PNG chunk', () => {
  const png = buildMinimalPngWithText(
    'ccv3',
    { data: { name: 'Kaelen', first_mes: 'Hello there.' } },
    true
  );
  const parsed = extractCardJsonFromPng(png);
  const card = normalizeCharacterCard(parsed);
  assert.equal(card.name, 'Kaelen');
});

test('parses real SillyTavern PNG card and world file if present on disk', () => {
  const stCharsDir = 'C:\\Users\\rsfor\\SillyTavern\\data\\default-user\\characters';
  const stWorldFile = 'C:\\Users\\rsfor\\SillyTavern\\data\\default-user\\worlds\\Eldoria.json';
  if (fs.existsSync(stCharsDir)) {
    const pngName = fs.readdirSync(stCharsDir).find((f) => f.endsWith('.png'));
    if (pngName) {
      const buf = fs.readFileSync(`${stCharsDir}\\${pngName}`);
      const card = normalizeCharacterCard(extractCardJsonFromPng(buf));
      assert.ok(card.name.length > 0);
    }
  }
  if (fs.existsSync(stWorldFile)) {
    const raw = JSON.parse(fs.readFileSync(stWorldFile, 'utf-8'));
    const book = normalizeLorebookJson(raw, 'Eldoria');
    assert.ok(book.entries.length > 0);
  }
});
