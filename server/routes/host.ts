import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { WeddingModel, IWedding } from '../models/wedding.js';
import {
  GuestModel,
  MAX_GUESTS_PER_WEDDING,
  validateCreateGuestBody,
} from '../models/guest.js';
import { RsvpModel } from '../models/rsvp.js';
import { AudioModel } from '../models/audio.js';
import {
  isValidMp3MagicBytes,
  MAX_AUDIO_BYTES,
  MIN_AUDIO_BYTES,
  sanitizeAudioFileName,
} from './audio.js';
import { connectDb, handleSafeRouteError } from '../db.js';
import {
  buildInviteToken,
  buildInviteUrl,
  buildGuestToken,
  buildGuestInviteUrl,
  hashInviteToken,
  isWellFormedToken,
  isHostLinkExpired,
  InviteSecretMissingError,
  getInviteLinkSecret,
} from '../invite.js';

function getOrigin(req: Request): string {
  const publicBase = process.env.PUBLIC_BASE_URL?.trim();
  if (publicBase) return publicBase;

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) return appUrl;

  const protocol = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

function setHostPrivacyHeaders(res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

type HostResolution =
  | { ok: true; wedding: IWedding }
  | { ok: false; status: 404 | 410; error: string; message: string };

async function resolveHostWedding(token: string | undefined): Promise<HostResolution> {
  if (!token || !isWellFormedToken(token)) {
    return {
      ok: false,
      status: 404,
      error: 'NotFound',
      message: 'This host link is not valid.',
    };
  }

  getInviteLinkSecret();
  const hash = hashInviteToken(token);

  await connectDb();
  const wedding = await WeddingModel.findOne({ hostTokenHash: hash }).lean();
  if (!wedding) {
    return {
      ok: false,
      status: 404,
      error: 'NotFound',
      message: 'This host link is not valid.',
    };
  }

  if (!wedding.hostLinkEnabled || wedding.status !== 'ready' || isHostLinkExpired(wedding.expiresAt)) {
    return {
      ok: false,
      status: 410,
      error: 'LinkUnavailable',
      message: 'This host link is no longer available.',
    };
  }

  return { ok: true, wedding: wedding as IWedding };
}

function handleHostError(routeName: string, error: unknown, res: Response, fallbackMessage: string) {
  if (error instanceof InviteSecretMissingError) {
    console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
    res.status(503).json({
      error: 'InviteLinkNotConfigured',
      message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
    });
    return;
  }
  handleSafeRouteError(routeName, error, res, fallbackMessage);
}

/**
 * Host Panel Router (no session; the host token in the URL is the credential).
 * Mounted at /api/host
 */
export function createHostRouter(): Router {
  const router = Router();

  const hostRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'RateLimitExceeded', message: 'Too many requests, please try again later.' },
  });

  const musicUploadRateLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => {
      const ip = ipKeyGenerator(req.ip || '127.0.0.1');
      const token = typeof req.params.token === 'string' ? req.params.token : '';
      return `${ip}:${token}`;
    },
    message: {
      error: 'RateLimitExceeded',
      message: 'Too many music uploads. Please try again later.',
    },
  });

  router.use('/:token', hostRateLimiter);

  // GET /api/host/:token
  router.get('/:token', async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { wedding } = resolved;
      const origin = getOrigin(req);

      const musicIdStr = wedding.musicId ? String(wedding.musicId) : null;

      const [guestRecords, rsvpRecords, audioDoc] = await Promise.all([
        GuestModel.find({ weddingId: wedding._id }).sort({ createdAt: -1 }).lean(),
        RsvpModel.find({ weddingId: wedding._id }).sort({ createdAt: -1 }).lean(),
        musicIdStr && mongoose.Types.ObjectId.isValid(musicIdStr)
          ? AudioModel.findOne({
              _id: new mongoose.Types.ObjectId(musicIdStr),
              weddingId: wedding._id,
            })
              .select('originalName size createdAt')
              .lean()
          : Promise.resolve(null),
      ]);

      const music = audioDoc
        ? {
            name: audioDoc.originalName,
            size: audioDoc.size,
            url: `/api/audio/${String(audioDoc._id)}`,
            updatedAt: audioDoc.createdAt,
          }
        : null;

      const rsvpByGuestId = new Map<string, (typeof rsvpRecords)[number]>();
      for (const r of rsvpRecords) {
        if (r.guestId) {
          rsvpByGuestId.set(String(r.guestId), r);
        }
      }

      let attendingCount = 0;
      let declinedCount = 0;
      let totalPeople = 0;
      let familyResponses = 0;

      for (const r of rsvpRecords) {
        if (r.attending) {
          attendingCount++;
          if (r.party?.mode === 'count' && typeof r.party.count === 'number') {
            totalPeople += r.party.count;
          } else {
            totalPeople += 1;
          }
          if (r.party?.mode === 'family') {
            familyResponses++;
          }
        } else {
          declinedCount++;
        }
      }

      const sentCount = guestRecords.filter((g) => Boolean(g.sentAt)).length;

      const commonUrl = wedding.inviteLinkEnabled
        ? buildInviteUrl(origin, buildInviteToken(String(wedding._id), wedding.inviteLinkVersion || 1))
        : null;

      const guests = guestRecords.map((g) => {
        const guestRsvp = rsvpByGuestId.get(String(g._id));
        const status: 'none' | 'attending' | 'declined' = guestRsvp
          ? guestRsvp.attending
            ? 'attending'
            : 'declined'
          : 'none';
        const guestToken = buildGuestToken(String(g._id), g.version || 1);

        return {
          id: String(g._id),
          name: g.name,
          phoneHint: g.phone && g.phone.length >= 3 ? g.phone.slice(-3) : null,
          sent: Boolean(g.sentAt),
          status,
          url: buildGuestInviteUrl(origin, guestToken),
        };
      });

      const responses = rsvpRecords.map((r) => ({
        guestName: r.guestName,
        message: r.message || '',
        attending: Boolean(r.attending),
        party:
          r.party?.mode === 'count'
            ? { mode: 'count' as const, count: r.party.count }
            : { mode: (r.party?.mode || 'none') as 'none' | 'family' },
        createdAt: r.createdAt,
        isPersonal: Boolean(r.guestId),
      }));

      res.status(200).json({
        coupleTitle: `${wedding.groomName || ''} & ${wedding.brideName || ''}`.trim(),
        language: wedding.language || 'en',
        expiresAt: wedding.expiresAt,
        stats: {
          guests: guestRecords.length,
          sent: sentCount,
          responded: rsvpRecords.length,
          attending: attendingCount,
          declined: declinedCount,
          totalPeople,
          familyResponses,
        },
        commonUrl,
        music,
        guests,
        responses,
      });
    } catch (error) {
      handleHostError('GET /api/host/:token', error, res, 'Failed to load host dashboard');
    }
  });

  // POST /api/host/:token/guests
  router.post('/:token/guests', async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const validated = validateCreateGuestBody(req.body);
      if (!validated.ok) {
        res.status(400).json({
          error: 'ValidationError',
          message: validated.message,
        });
        return;
      }

      const { wedding } = resolved;
      const existingCount = await GuestModel.countDocuments({ weddingId: wedding._id });
      if (existingCount >= MAX_GUESTS_PER_WEDDING) {
        res.status(400).json({
          error: 'GuestLimitReached',
          message: `Maximum ${MAX_GUESTS_PER_WEDDING} guests allowed per wedding.`,
        });
        return;
      }

      const guestId = new mongoose.Types.ObjectId();
      const guestToken = buildGuestToken(String(guestId), 1);
      const tokenHash = hashInviteToken(guestToken);

      await GuestModel.create({
        _id: guestId,
        weddingId: wedding._id,
        name: validated.name,
        phone: validated.phone,
        version: 1,
        tokenHash,
        revoked: false,
        sentAt: null,
      });

      const url = buildGuestInviteUrl(getOrigin(req), guestToken);

      res.status(201).json({
        id: String(guestId),
        name: validated.name,
        phoneHint: validated.phone ? validated.phone.slice(-3) : null,
        sent: false,
        status: 'none',
        url,
      });
    } catch (error) {
      handleHostError('POST /api/host/:token/guests', error, res, 'Failed to add guest');
    }
  });

  // POST /api/host/:token/guests/:guestId/sent
  router.post('/:token/guests/:guestId/sent', async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { guestId } = req.params;
      if (!guestId || typeof guestId !== 'string' || !mongoose.Types.ObjectId.isValid(guestId)) {
        res.status(404).json({ error: 'NotFound', message: 'Guest not found' });
        return;
      }

      const updated = await GuestModel.findOneAndUpdate(
        { _id: new mongoose.Types.ObjectId(guestId), weddingId: resolved.wedding._id },
        { $set: { sentAt: new Date() } },
        { new: true }
      );

      if (!updated) {
        res.status(404).json({ error: 'NotFound', message: 'Guest not found' });
        return;
      }

      res.status(200).json({
        ok: true,
        sent: true,
        sentAt: updated.sentAt,
      });
    } catch (error) {
      handleHostError('POST /api/host/:token/guests/:guestId/sent', error, res, 'Failed to update guest status');
    }
  });

  // POST /api/host/:token/guests/:guestId/regenerate
  router.post('/:token/guests/:guestId/regenerate', async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { guestId } = req.params;
      if (!guestId || typeof guestId !== 'string' || !mongoose.Types.ObjectId.isValid(guestId)) {
        res.status(404).json({ error: 'NotFound', message: 'Guest not found' });
        return;
      }

      const guest = await GuestModel.findOne({
        _id: new mongoose.Types.ObjectId(guestId),
        weddingId: resolved.wedding._id,
      });

      if (!guest) {
        res.status(404).json({ error: 'NotFound', message: 'Guest not found' });
        return;
      }

      guest.version = (guest.version || 1) + 1;
      const newToken = buildGuestToken(String(guest._id), guest.version);
      guest.tokenHash = hashInviteToken(newToken);
      guest.revoked = false;
      await guest.save();

      const url = buildGuestInviteUrl(getOrigin(req), newToken);

      res.status(200).json({
        id: String(guest._id),
        url,
      });
    } catch (error) {
      handleHostError('POST /api/host/:token/guests/:guestId/regenerate', error, res, 'Failed to regenerate guest link');
    }
  });

  // DELETE /api/host/:token/guests/:guestId
  router.delete('/:token/guests/:guestId', async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { guestId } = req.params;
      if (!guestId || typeof guestId !== 'string' || !mongoose.Types.ObjectId.isValid(guestId)) {
        res.status(404).json({ error: 'NotFound', message: 'Guest not found' });
        return;
      }

      const guestObjId = new mongoose.Types.ObjectId(guestId);
      const deleted = await GuestModel.findOneAndDelete({
        _id: guestObjId,
        weddingId: resolved.wedding._id,
      });

      if (!deleted) {
        res.status(404).json({ error: 'NotFound', message: 'Guest not found' });
        return;
      }

      await RsvpModel.deleteMany({
        weddingId: resolved.wedding._id,
        guestId: guestObjId,
      });

      res.status(200).json({ ok: true });
    } catch (error) {
      handleHostError('DELETE /api/host/:token/guests/:guestId', error, res, 'Failed to delete guest');
    }
  });

  // PUT /api/host/:token/music
  router.put('/:token/music', musicUploadRateLimiter, async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const buffer = req.body;
      if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
        res.status(400).json({
          error: 'BadRequest',
          message: 'Please upload an MP3 file.',
        });
        return;
      }

      if (buffer.length > MAX_AUDIO_BYTES) {
        res.status(413).json({
          error: 'PayloadTooLarge',
          message: 'The MP3 file is larger than 4 MB.',
        });
        return;
      }

      if (buffer.length < MIN_AUDIO_BYTES) {
        res.status(400).json({
          error: 'BadRequest',
          message: 'The MP3 file is too small or invalid.',
        });
        return;
      }

      if (!isValidMp3MagicBytes(buffer)) {
        res.status(400).json({
          error: 'UnsupportedMediaType',
          message: 'Please upload a valid MP3 file.',
        });
        return;
      }

      const { wedding } = resolved;
      const originalName = sanitizeAudioFileName(req.get('x-file-name'));
      const previousMusicId = wedding.musicId ? String(wedding.musicId) : null;

      const audioId = new mongoose.Types.ObjectId();
      const createdAudio = await AudioModel.create({
        _id: audioId,
        weddingId: wedding._id,
        data: buffer,
        contentType: 'audio/mpeg',
        size: buffer.length,
        originalName,
      });

      await WeddingModel.findByIdAndUpdate(wedding._id, {
        $set: { musicId: createdAudio._id },
      });

      if (
        previousMusicId &&
        mongoose.Types.ObjectId.isValid(previousMusicId) &&
        previousMusicId !== String(createdAudio._id)
      ) {
        await AudioModel.findOneAndDelete({
          _id: new mongoose.Types.ObjectId(previousMusicId),
          weddingId: wedding._id,
        }).catch(() => {});
      }

      res.status(200).json({
        music: {
          name: createdAudio.originalName,
          size: createdAudio.size,
          url: `/api/audio/${String(createdAudio._id)}`,
          updatedAt: createdAudio.createdAt,
        },
      });
    } catch (error) {
      handleHostError('PUT /api/host/:token/music', error, res, 'Failed to upload music');
    }
  });

  // DELETE /api/host/:token/music
  router.delete('/:token/music', async (req: Request, res: Response) => {
    setHostPrivacyHeaders(res);
    try {
      const resolved = await resolveHostWedding(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { wedding } = resolved;
      await WeddingModel.findByIdAndUpdate(wedding._id, {
        $set: { musicId: null },
      });

      await AudioModel.deleteMany({ weddingId: wedding._id }).catch(() => {});

      res.status(200).json({ ok: true });
    } catch (error) {
      handleHostError('DELETE /api/host/:token/music', error, res, 'Failed to remove music');
    }
  });

  return router;
}
