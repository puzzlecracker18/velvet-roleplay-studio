import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';

function normalizeStem(filename: string): string {
  return path
    .basename(filename, path.extname(filename))
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

export function createAssetsRouter(dataDir: string): Router {
  const router = Router();
  const backgroundsDir = path.join(dataDir, 'backgrounds');
  const ambientDir = path.join(dataDir, 'ambient');
  fs.mkdirSync(backgroundsDir, { recursive: true });
  fs.mkdirSync(ambientDir, { recursive: true });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
  });

  router.get('/backgrounds', (_req, res) => {
    const bgFiles = fs
      .readdirSync(backgroundsDir)
      .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f))
      .sort((a, b) => a.localeCompare(b));

    const ambientFiles = fs
      .readdirSync(ambientDir)
      .filter((f) => /\.(mp3|ogg|wav|m4a|flac|webm)$/i.test(f));

    const ambientMap = new Map<string, string>();
    for (const af of ambientFiles) {
      ambientMap.set(normalizeStem(af), `/assets-local/ambient/${encodeURIComponent(af)}`);
    }

    const items = bgFiles.map((file) => {
      const stem = normalizeStem(file);
      return {
        name: file,
        label: path.basename(file, path.extname(file)),
        url: `/assets-local/backgrounds/${encodeURIComponent(file)}`,
        matchedAmbientUrl: ambientMap.get(stem) ?? '',
      };
    });

    res.json(items);
  });

  router.get('/ambient', (_req, res) => {
    const files = fs
      .readdirSync(ambientDir)
      .filter((f) => /\.(mp3|ogg|wav|m4a|flac|webm)$/i.test(f))
      .sort((a, b) => a.localeCompare(b));
    res.json(
      files.map((file) => ({
        name: file,
        label: path.basename(file, path.extname(file)),
        url: `/assets-local/ambient/${encodeURIComponent(file)}`,
      }))
    );
  });

  router.post('/backgrounds/upload', upload.single('file'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No background image uploaded.' });
      return;
    }
    const safeName = file.originalname.replace(/[^a-zA-Z0-9 ._-]/g, '_');
    fs.writeFileSync(path.join(backgroundsDir, safeName), file.buffer);
    res.status(201).json({
      name: safeName,
      label: path.basename(safeName, path.extname(safeName)),
      url: `/assets-local/backgrounds/${encodeURIComponent(safeName)}`,
    });
  });

  router.post('/ambient/upload', upload.single('file'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No audio file uploaded.' });
      return;
    }
    const safeName = file.originalname.replace(/[^a-zA-Z0-9 ._-]/g, '_');
    fs.writeFileSync(path.join(ambientDir, safeName), file.buffer);
    res.status(201).json({
      name: safeName,
      label: path.basename(safeName, path.extname(safeName)),
      url: `/assets-local/ambient/${encodeURIComponent(safeName)}`,
    });
  });

  return router;
}
