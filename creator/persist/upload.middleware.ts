import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Connect } from 'vite';

import { paths } from './paths.js';

export function registerUploadMiddleware(server: { middlewares: Connect.Server }): void {
  server.middlewares.use('/api/upload', async (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (req.method !== 'POST') return;

    const url = new URL(req.url || '', `http://${req.headers.host}`);
    const type = url.searchParams.get('type');

    let targetDir: string;
    switch (type) {
      case 'cover':
        targetDir = paths.coversDir;
        break;
      case 'sound':
        targetDir = paths.soundsDir;
        break;
      default:
        targetDir = paths.musicDir;
    }

    const defaultName = type === 'cover' ? 'cover.jpg' : 'audio.mp3';
    const filename = decodeURIComponent((req.headers['x-file-name'] as string) || defaultName);

    fs.mkdirSync(targetDir, { recursive: true });
    const targetPath = path.join(targetDir, filename);
    const temporaryPath = path.join(targetDir, `.upload-${randomUUID()}.tmp`);

    try {
      await pipeline(req, fs.createWriteStream(temporaryPath, { flags: 'wx' }));
      await fs.promises.rename(temporaryPath, targetPath);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ filename }));
    } catch (error) {
      try {
        await fs.promises.rm(temporaryPath, { force: true });
      } catch (cleanupError) {
        console.error('Failed to remove incomplete upload:', cleanupError);
      }

      console.error('Upload failed:', error);
      if (!res.destroyed) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Failed to upload file' }));
      }
    }
  });
}
