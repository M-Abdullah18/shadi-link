import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { AudioModel } from '../models/audio.js';
import { WeddingModel } from '../models/wedding.js';
import { connectDb, handleSafeRouteError } from '../db.js';

export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const MIN_AUDIO_BYTES = 1024;

/**
 * Checks MP3 magic bytes:
 * - Starts with "ID3" (0x49 0x44 0x33)
 * - OR starts with MPEG audio frame sync:
 *   byte[0] === 0xFF,
 *   top 3 bits of byte[1] set ((byte[1] & 0xE0) === 0xE0),
 *   version bits !== 01 (((byte[1] >> 3) & 0x03) !== 0x01),
 *   layer bits !== 00 (((byte[1] >> 1) & 0x03) !== 0x00).
 */
export function isValidMp3MagicBytes(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 3) return false;

  // ID3v2 header ("ID3")
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) {
    return true;
  }

  // Raw MPEG audio frame sync
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    const versionBits = (buffer[1] >> 3) & 0x03;
    const layerBits = (buffer[1] >> 1) & 0x03;
    if (versionBits !== 0x01 && layerBits !== 0x00) {
      return true;
    }
  }

  return false;
}

/**
 * Safely decodes X-File-Name, strips path separators and control characters,
 * enforces max 80 characters, and falls back to "music.mp3".
 */
export function sanitizeAudioFileName(rawHeader: string | undefined): string {
  if (!rawHeader || typeof rawHeader !== 'string') return 'music.mp3';

  let decoded = rawHeader;
  try {
    decoded = decodeURIComponent(rawHeader);
  } catch {
    // Fall back to raw header string if percent-encoding is malformed
  }

  const cleaned = decoded
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[/\\]/g, '')
    .trim()
    .slice(0, 80);

  return cleaned || 'music.mp3';
}

type ParsedByteRange =
  | { kind: 'full' }
  | { kind: 'partial'; start: number; end: number }
  | { kind: 'invalid' };

function parseByteRange(rangeHeader: string | undefined, totalSize: number): ParsedByteRange {
  if (!rangeHeader) {
    return { kind: 'full' };
  }

  const trimmed = rangeHeader.trim();
  const prefixMatch = trimmed.match(/^bytes=(.+)$/i);
  if (!prefixMatch) {
    return { kind: 'invalid' };
  }

  const spec = prefixMatch[1].trim();
  // Ignore multi-range requests by answering 200
  if (spec.includes(',')) {
    return { kind: 'full' };
  }

  if (totalSize <= 0) {
    return { kind: 'invalid' };
  }

  const partsMatch = spec.match(/^(\d*)-(\d*)$/);
  if (!partsMatch) {
    return { kind: 'invalid' };
  }

  const startStr = partsMatch[1];
  const endStr = partsMatch[2];

  if (!startStr && !endStr) {
    return { kind: 'invalid' };
  }

  // bytes=-SUFFIX
  if (!startStr && endStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) {
      return { kind: 'invalid' };
    }
    const start = Math.max(0, totalSize - suffix);
    const end = totalSize - 1;
    return { kind: 'partial', start, end };
  }

  // bytes=START-
  if (startStr && !endStr) {
    const start = Number(startStr);
    if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) {
      return { kind: 'invalid' };
    }
    return { kind: 'partial', start, end: totalSize - 1 };
  }

  // bytes=START-END
  const start = Number(startStr);
  const rawEnd = Number(endStr);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(rawEnd) ||
    start < 0 ||
    start > rawEnd ||
    start >= totalSize
  ) {
    return { kind: 'invalid' };
  }

  const end = Math.min(rawEnd, totalSize - 1);
  return { kind: 'partial', start, end };
}

async function handlePublicAudio(req: Request, res: Response) {
  try {
    const id = req.params.id;
    if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ error: 'NotFound', message: 'Audio not found' });
      return;
    }

    await connectDb();
    const audio = await AudioModel.findById(new mongoose.Types.ObjectId(id)).lean();
    if (!audio || !audio.data || !audio.weddingId) {
      res.status(404).json({ error: 'NotFound', message: 'Audio not found' });
      return;
    }

    const wedding = await WeddingModel.findById(audio.weddingId);
    if (!wedding) {
      res.status(404).json({ error: 'NotFound', message: 'Audio not found' });
      return;
    }

    if (new Date() > new Date(wedding.expiresAt)) {
      res.status(410).json({ error: 'Gone', message: 'This audio is no longer available.' });
      return;
    }

    const rawData: unknown = audio.data;
    const dataBuf = Buffer.isBuffer(rawData)
      ? rawData
      : Buffer.from((rawData as { buffer?: Uint8Array }).buffer || (rawData as Uint8Array));

    const totalSize = dataBuf.length;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    const parsedRange = parseByteRange(req.headers.range, totalSize);

    if (parsedRange.kind === 'invalid') {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }

    if (parsedRange.kind === 'partial') {
      const { start, end } = parsedRange;
      const chunk = dataBuf.subarray(start, end + 1);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunk.length));
      if (req.method === 'HEAD') {
        res.status(206).end();
      } else {
        res.status(206).send(chunk);
      }
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    if (req.method === 'HEAD') {
      res.status(200).end();
    } else {
      res.status(200).send(dataBuf);
    }
  } catch (error) {
    handleSafeRouteError(`${req.method} /api/audio/:id`, error, res, 'Audio could not be retrieved');
  }
}

export function createPublicAudioRouter(): Router {
  const router = Router();

  router.head('/:id', handlePublicAudio);
  router.get('/:id', handlePublicAudio);

  return router;
}
