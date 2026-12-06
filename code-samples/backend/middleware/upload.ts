// Demonstrates: in-memory uploads with a MIME filter, a magic-byte check and a per-user upload rate limit.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../utils/ApiError';
import { AuthRequest } from '../types';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_SIZE_BYTES,
    fields: 20,
    parts: 25,
    headerPairs: 100,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'Only JPEG, PNG, and WebP images are allowed'));
    }
  },
});

const MAGIC_BYTES: Record<string, number[][]> = {
  jpeg: [[0xff, 0xd8, 0xff]],
  png: [[0x89, 0x50, 0x4e, 0x47]],
  webp: [], // checked separately
};

function isWebP(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  );
}

function isValidMagicBytes(buf: Buffer): boolean {
  for (const sigs of Object.values(MAGIC_BYTES)) {
    for (const sig of sigs) {
      if (sig.every((byte, i) => buf[i] === byte)) return true;
    }
  }
  return isWebP(buf);
}

export const validateMagicBytes = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const files = req.files as Express.Multer.File[] | undefined;
  const single = req.file;

  const toCheck = files ?? (single ? [single] : []);

  for (const file of toCheck) {
    if (!isValidMagicBytes(file.buffer)) {
      return next(new ApiError(400, 'Uploaded file has an invalid format'));
    }
  }

  next();
};

// 20 uploads per minute per authenticated user (keyed by user ID, not IP).
// This runs after authenticate so req.user is always available.
export const uploadRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  keyGenerator: (req) => {
    const authReq = req as AuthRequest;
    return (authReq.user?._id as string | undefined)?.toString() ?? req.ip ?? 'unknown';
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many uploads. Please wait before uploading more images.' },
});
