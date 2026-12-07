import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './db.ts';
import { createSettingsRouter } from './routes/settings.ts';
import { createCharactersRouter } from './routes/characters.ts';
import { createPersonasRouter } from './routes/personas.ts';
import { createLorebooksRouter } from './routes/lorebooks.ts';
import { createAssetsRouter } from './routes/assets.ts';
import { createChatsRouter } from './routes/chats.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const dbPath = path.join(dataDir, 'roleplay.db');

fs.mkdirSync(path.join(dataDir, 'avatars'), { recursive: true });
fs.mkdirSync(path.join(dataDir, 'backgrounds'), { recursive: true });
fs.mkdirSync(path.join(dataDir, 'ambient'), { recursive: true });

const db = createDatabase(dbPath);
const app = express();
const PORT = Number(process.env.PORT || 3847);

app.use(cors());
app.use(express.json({ limit: '15mb' }));

// Serve uploaded / imported local assets (avatars, backgrounds, ambient audio)
app.use('/assets-local', express.static(dataDir));

// API routes
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.use('/api/settings', createSettingsRouter(db, dataDir));
app.use('/api/characters', createCharactersRouter(db, dataDir));
app.use('/api/personas', createPersonasRouter(db, dataDir));
app.use('/api/lorebooks', createLorebooksRouter(db));
app.use('/api/assets', createAssetsRouter(dataDir));
app.use('/api/chats', createChatsRouter(db));

// Serve built frontend in production
const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/assets-local/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Velvet Roleplay Studio server listening on http://127.0.0.1:${PORT}`);
});
