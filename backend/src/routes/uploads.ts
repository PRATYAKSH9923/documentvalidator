import express, { Router } from 'express';
import { actorOf, requireAuth, requireRole } from '../auth/middleware.js';
import type { TokenStore } from '../auth/tokenStore.js';
import type { Config } from '../config.js';
import { HttpError } from '../middleware/errorHandler.js';
import { InitUploadBody, type UploadService } from '../uploads/uploadService.js';

export function uploadsRouter(service: UploadService, tokens: TokenStore, config: Config): Router {
  const router = Router();
  router.use(requireAuth(tokens), requireRole('ANALYST'));

  // The client needs the chunk size before init, because init must state how many chunks it will send.
  router.get('/uploads/config', (_req, res) => {
    res.json({ chunkSize: config.MAX_CHUNK_BYTES, maxBytes: config.MAX_UPLOAD_BYTES });
  });

  router.post('/uploads', (req, res) => {
    const body = InitUploadBody.parse(req.body);
    res.status(201).json(service.init(body, actorOf(req).username));
  });

  // Raw bytes, not JSON or base64: a 1 MB chunk is exactly 1 MB on the wire.
  router.put(
    '/uploads/:id/chunks/:index',
    express.raw({ type: 'application/octet-stream', limit: config.MAX_CHUNK_BYTES }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body)) {
        throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the chunk as application/octet-stream');
      }
      const index = Number(req.params['index']);
      res.json(service.putChunk(String(req.params['id']), index, req.body, actorOf(req).username));
    },
  );

  router.get('/uploads/:id', (req, res) => {
    res.json(service.status(String(req.params['id']), actorOf(req).username));
  });

  // Express 4 does not catch rejected promises, so forward them to the error handler.
  router.post('/uploads/:id/complete', (req, res, next) => {
    service
      .complete(String(req.params['id']), actorOf(req).username)
      .then((result) => res.status(201).json(result))
      .catch(next);
  });

  return router;
}
