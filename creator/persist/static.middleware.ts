import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Connect } from 'vite';

import { paths } from './paths.js';

const audioContentTypes: Record<string, string> = {
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.oga': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
};

export function registerStaticMiddlewares(server: { middlewares: Connect.Server }): void {
  server.middlewares.use(
    '/music',
    (req: http.IncomingMessage, res: http.ServerResponse, next: Connect.NextFunction) => {
      const filePath = path.join(paths.musicDir, req.url || '');
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return next();

      const fileSize = fs.statSync(filePath).size;
      const contentType = audioContentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', contentType);

      const streamFile = (options?: { start: number; end: number }) => {
        const stream = options ? fs.createReadStream(filePath, options) : fs.createReadStream(filePath);
        stream.on('error', error => {
          console.error(`Unable to stream audio file "${path.basename(filePath)}":`, error);
          if (res.headersSent) {
            res.destroy();
          } else {
            res.statusCode = 500;
            res.end();
          }
        });
        return stream.pipe(res);
      };

      const rangeHeader = req.method === 'GET' ? req.headers.range : undefined;
      const range = typeof rangeHeader === 'string' ? /^bytes=(\d*)-(\d*)$/.exec(rangeHeader) : null;
      if (range) {
        const [, startText, endText] = range;
        let start: number;
        let end: number;

        if (startText === '') {
          const suffixLength = Number(endText);
          if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0 || fileSize === 0) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${fileSize}`);
            res.setHeader('Content-Length', '0');
            return res.end();
          }
          start = Math.max(fileSize - suffixLength, 0);
          end = fileSize - 1;
        } else {
          start = Number(startText);
          end = endText === '' ? fileSize - 1 : Number(endText);
          if (
            !Number.isSafeInteger(start) ||
            !Number.isSafeInteger(end) ||
            start < 0 ||
            end < start ||
            start >= fileSize
          ) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${fileSize}`);
            res.setHeader('Content-Length', '0');
            return res.end();
          }
          end = Math.min(end, fileSize - 1);
        }

        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        return streamFile({ start, end });
      }

      res.setHeader('Content-Length', String(fileSize));
      if (req.method === 'HEAD') return res.end();
      return streamFile();
    }
  );

  server.middlewares.use(
    '/covers',
    (req: http.IncomingMessage, res: http.ServerResponse, next: Connect.NextFunction) => {
      const filePath = path.join(paths.coversDir, req.url || '');
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        return fs.createReadStream(filePath).pipe(res);
      }
      next();
    }
  );
}
