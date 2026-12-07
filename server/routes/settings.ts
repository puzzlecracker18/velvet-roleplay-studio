import { Router } from 'express';
import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { getAllSettings, getSetting, setSetting } from '../db.ts';
import { FALLBACK_GEMINI_MODELS, listGeminiModels } from '../gemini.ts';
import { syncFromSillyTavern } from '../cards.ts';

function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

export function createSettingsRouter(db: DatabaseSync, dataDir: string): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const all = getAllSettings(db);
    const rawKey = String(all.gemini_api_key ?? '');
    const stPath = String(all.sillytavern_path ?? '');
    res.json({
      hasApiKey: rawKey.trim().length > 0,
      apiKeyMasked: maskApiKey(rawKey),
      defaultModel: all.default_model ?? 'gemini-2.5-flash',
      defaultMemoryThresholdTokens: Number(all.default_memory_threshold_tokens ?? 20000),
      defaultKeepRecentMessages: Number(all.default_keep_recent_messages ?? 10),
      defaultSafetyMode: all.default_safety_mode ?? 'off',
      sillytavernPath: stPath,
      sillytavernExists: Boolean(stPath && fs.existsSync(stPath)),
      defaultSystemPrompt: String(all.default_system_prompt ?? ''),
    });
  });

  router.put('/', (req, res) => {
    const body = req.body ?? {};
    if (typeof body.geminiApiKey === 'string') {
      setSetting(db, 'gemini_api_key', body.geminiApiKey.trim());
    }
    if (typeof body.defaultModel === 'string' && body.defaultModel.trim()) {
      setSetting(db, 'default_model', body.defaultModel.trim());
    }
    if (body.defaultMemoryThresholdTokens !== undefined) {
      const val = Math.max(2000, Number(body.defaultMemoryThresholdTokens) || 20000);
      setSetting(db, 'default_memory_threshold_tokens', val);
    }
    if (body.defaultKeepRecentMessages !== undefined) {
      const val = Math.max(2, Math.min(50, Number(body.defaultKeepRecentMessages) || 10));
      setSetting(db, 'default_keep_recent_messages', val);
    }
    if (body.defaultSafetyMode === 'off' || body.defaultSafetyMode === 'low' || body.defaultSafetyMode === 'medium') {
      setSetting(db, 'default_safety_mode', body.defaultSafetyMode);
    }
    if (typeof body.sillytavernPath === 'string') {
      setSetting(db, 'sillytavern_path', body.sillytavernPath.trim());
    }
    if (typeof body.defaultSystemPrompt === 'string') {
      setSetting(db, 'default_system_prompt', body.defaultSystemPrompt);
    }

    const rawKey = getSetting<string>(db, 'gemini_api_key', '');
    const stPath = getSetting<string>(db, 'sillytavern_path', '');
    res.json({
      ok: true,
      hasApiKey: rawKey.trim().length > 0,
      apiKeyMasked: maskApiKey(rawKey),
      sillytavernExists: Boolean(stPath && fs.existsSync(stPath)),
    });
  });

  router.post('/test-gemini', async (req, res) => {
    const bodyKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const key = bodyKey || getSetting<string>(db, 'gemini_api_key', '');
    if (!key) {
      res.status(400).json({ ok: false, error: 'Please enter a Gemini API key first.' });
      return;
    }
    try {
      const models = await listGeminiModels(key);
      if (bodyKey) {
        setSetting(db, 'gemini_api_key', bodyKey);
      }
      res.json({ ok: true, modelCount: models.length, models });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  router.get('/models', async (_req, res) => {
    const key = getSetting<string>(db, 'gemini_api_key', '');
    if (!key.trim()) {
      res.json({ live: false, models: FALLBACK_GEMINI_MODELS });
      return;
    }
    try {
      const models = await listGeminiModels(key);
      res.json({ live: true, models });
    } catch {
      res.json({ live: false, models: FALLBACK_GEMINI_MODELS });
    }
  });

  router.post('/import-sillytavern', (req, res) => {
    const customPath = typeof req.body?.path === 'string' ? req.body.path.trim() : '';
    const stPath = customPath || getSetting<string>(db, 'sillytavern_path', '');
    if (!stPath) {
      res.status(400).json({ error: 'SillyTavern data path is empty.' });
      return;
    }
    try {
      const report = syncFromSillyTavern(db, stPath, dataDir);
      if (customPath) {
        setSetting(db, 'sillytavern_path', customPath);
      }
      res.json({ ok: true, report });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  return router;
}
