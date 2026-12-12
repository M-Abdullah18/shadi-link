import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { WeddingModel, IWedding } from '../models/wedding.js';
import { GuestModel, IGuest } from '../models/guest.js';
import { RsvpModel, validateRsvpSubmission } from '../models/rsvp.js';
import { requireAdmin } from '../auth.js';
import { connectDb, handleSafeRouteError } from '../db.js';
import {
  buildInviteToken,
  buildHostToken,
  buildHostUrl,
  hashInviteToken,
  isWellFormedToken,
  buildInviteUrl,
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

function setPublicPrivacyHeaders(res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

/**
 * Admin Router for invitation link and couple host link management.
 * Mounted at /api/admin/weddings (before standard wedding routes)
 */
export function createAdminInvitesRouter(): Router {
  const router = Router();

  router.use(requireAdmin);

  // GET /api/admin/weddings/:id/invite-link
  router.get('/:id/invite-link', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      const ready = wedding.status === 'ready';
      const enabled = Boolean(wedding.inviteLinkEnabled);

      let url: string | null = null;
      if (enabled) {
        const token = buildInviteToken(String(wedding._id), wedding.inviteLinkVersion || 1);
        url = buildInviteUrl(getOrigin(req), token);
      }

      res.status(200).json({
        enabled,
        ready,
        url,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('GET /api/admin/weddings/:id/invite-link', error, res, 'Failed to fetch invite link');
    }
  });

  // POST /api/admin/weddings/:id/invite-link
  router.post('/:id/invite-link', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      if (wedding.status !== 'ready') {
        res.status(400).json({
          error: 'NotReady',
          message: 'Wedding invitation details must be complete (status: ready) before generating a link.',
        });
        return;
      }

      const version = wedding.inviteLinkVersion || 1;
      const token = buildInviteToken(String(wedding._id), version);
      const hash = hashInviteToken(token);

      wedding.inviteTokenHash = hash;
      wedding.inviteLinkEnabled = true;
      await wedding.save();

      const url = buildInviteUrl(getOrigin(req), token);

      res.status(200).json({
        enabled: true,
        ready: true,
        url,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/admin/weddings/:id/invite-link', error, res, 'Failed to create invite link');
    }
  });

  // POST /api/admin/weddings/:id/invite-link/revoke
  router.post('/:id/invite-link/revoke', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      wedding.inviteLinkEnabled = false;
      await wedding.save();

      res.status(200).json({
        enabled: false,
        ready: wedding.status === 'ready',
        url: null,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/admin/weddings/:id/invite-link/revoke', error, res, 'Failed to revoke invite link');
    }
  });

  // POST /api/admin/weddings/:id/invite-link/regenerate
  router.post('/:id/invite-link/regenerate', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      if (wedding.status !== 'ready') {
        res.status(400).json({
          error: 'NotReady',
          message: 'Wedding invitation details must be complete (status: ready) before generating a link.',
        });
        return;
      }

      wedding.inviteLinkVersion = (wedding.inviteLinkVersion || 1) + 1;
      const token = buildInviteToken(String(wedding._id), wedding.inviteLinkVersion);
      const hash = hashInviteToken(token);

      wedding.inviteTokenHash = hash;
      wedding.inviteLinkEnabled = true;
      await wedding.save();

      const url = buildInviteUrl(getOrigin(req), token);

      res.status(200).json({
        enabled: true,
        ready: true,
        url,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/admin/weddings/:id/invite-link/regenerate', error, res, 'Failed to regenerate invite link');
    }
  });

  // ------------------------------------------------------------------
  // Couple Private Host Link Endpoints
  // ------------------------------------------------------------------

  // GET /api/admin/weddings/:id/host-link
  router.get('/:id/host-link', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      getInviteLinkSecret();

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      const ready = wedding.status === 'ready';
      const enabled = Boolean(wedding.hostLinkEnabled);

      let url: string | null = null;
      if (enabled) {
        const token = buildHostToken(String(wedding._id), wedding.hostLinkVersion || 1);
        url = buildHostUrl(getOrigin(req), token);
      }

      res.status(200).json({
        enabled,
        ready,
        url,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('GET /api/admin/weddings/:id/host-link', error, res, 'Failed to fetch host link');
    }
  });

  // POST /api/admin/weddings/:id/host-link
  router.post('/:id/host-link', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      getInviteLinkSecret();

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      if (wedding.status !== 'ready') {
        res.status(400).json({
          error: 'NotReady',
          message: 'Wedding invitation details must be complete (status: ready) before generating a host link.',
        });
        return;
      }

      const version = wedding.hostLinkVersion || 1;
      const token = buildHostToken(String(wedding._id), version);
      const hash = hashInviteToken(token);

      wedding.hostTokenHash = hash;
      wedding.hostLinkEnabled = true;
      await wedding.save();

      const url = buildHostUrl(getOrigin(req), token);

      res.status(200).json({
        enabled: true,
        ready: true,
        url,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/admin/weddings/:id/host-link', error, res, 'Failed to create host link');
    }
  });

  // POST /api/admin/weddings/:id/host-link/revoke
  router.post('/:id/host-link/revoke', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      getInviteLinkSecret();

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      wedding.hostLinkEnabled = false;
      await wedding.save();

      res.status(200).json({
        enabled: false,
        ready: wedding.status === 'ready',
        url: null,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/admin/weddings/:id/host-link/revoke', error, res, 'Failed to revoke host link');
    }
  });

  // POST /api/admin/weddings/:id/host-link/regenerate
  router.post('/:id/host-link/regenerate', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      getInviteLinkSecret();

      await connectDb();
      const wedding = await WeddingModel.findById(new mongoose.Types.ObjectId(id));
      if (!wedding) {
        res.status(404).json({ error: 'NotFound', message: 'Wedding not found' });
        return;
      }

      if (wedding.status !== 'ready') {
        res.status(400).json({
          error: 'NotReady',
          message: 'Wedding invitation details must be complete (status: ready) before generating a host link.',
        });
        return;
      }

      wedding.hostLinkVersion = (wedding.hostLinkVersion || 1) + 1;
      const token = buildHostToken(String(wedding._id), wedding.hostLinkVersion);
      const hash = hashInviteToken(token);

      wedding.hostTokenHash = hash;
      wedding.hostLinkEnabled = true;
      await wedding.save();

      const url = buildHostUrl(getOrigin(req), token);

      res.status(200).json({
        enabled: true,
        ready: true,
        url,
        expiresAt: wedding.expiresAt,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/admin/weddings/:id/host-link/regenerate', error, res, 'Failed to regenerate host link');
    }
  });

  return router;
}

type PublicTokenResolution =
  | { ok: true; personal: false; wedding: IWedding; guest: null }
  | { ok: true; personal: true; wedding: IWedding; guest: IGuest }
  | { ok: false; status: 404 | 410; error: string; message: string };

async function resolvePublicToken(token: string | undefined): Promise<PublicTokenResolution> {
  if (!token || !isWellFormedToken(token)) {
    return {
      ok: false,
      status: 404,
      error: 'NotFound',
      message: 'This invitation link is not valid.',
    };
  }

  getInviteLinkSecret();
  const hash = hashInviteToken(token);

  await connectDb();
  const commonWedding = await WeddingModel.findOne({ inviteTokenHash: hash }).lean({ virtuals: true });

  if (commonWedding) {
    const isExpired = new Date() > new Date(commonWedding.expiresAt);
    if (!commonWedding.inviteLinkEnabled || commonWedding.status !== 'ready' || isExpired) {
      return {
        ok: false,
        status: 410,
        error: 'LinkUnavailable',
        message: 'This invitation is no longer available.',
      };
    }

    return {
      ok: true,
      personal: false,
      wedding: commonWedding as IWedding,
      guest: null,
    };
  }

  const guest = await GuestModel.findOne({ tokenHash: hash }).lean();
  if (!guest) {
    return {
      ok: false,
      status: 404,
      error: 'NotFound',
      message: 'This invitation link is not valid.',
    };
  }

  const wedding = await WeddingModel.findById(guest.weddingId);
  if (!wedding) {
    return {
      ok: false,
      status: 404,
      error: 'NotFound',
      message: 'This invitation link is not valid.',
    };
  }

  const isExpired = new Date() > new Date(wedding.expiresAt);
  if (guest.revoked || !wedding.inviteLinkEnabled || wedding.status !== 'ready' || isExpired) {
    return {
      ok: false,
      status: 410,
      error: 'LinkUnavailable',
      message: 'This invitation is no longer available.',
    };
  }

  return {
    ok: true,
    personal: true,
    wedding: wedding as IWedding,
    guest: guest as IGuest,
  };
}

/**
 * Public Router for fetching public invitations by token and submitting RSVPs.
 * Mounted at /api/public
 */
export function createPublicInvitesRouter(): Router {
  const router = Router();

  const inviteRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'RateLimitExceeded', message: 'Too many requests, please try again later.' },
  });

  const rsvpRateLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) => {
      const ip = ipKeyGenerator(req.ip || '127.0.0.1');
      const token = typeof req.params.token === 'string' ? req.params.token : '';
      return `${ip}:${token}`;
    },
    message: { error: 'RateLimitExceeded', message: 'Too many RSVP submissions. Please try again later.' },
  });

  // GET /api/public/invitations/:token
  router.get('/invitations/:token', inviteRateLimiter, async (req: Request, res: Response) => {
    setPublicPrivacyHeaders(res);

    try {
      const resolved = await resolvePublicToken(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { wedding, personal, guest } = resolved;

      let myRsvp: {
        guestName: string;
        message: string;
        attending: boolean;
        party: { mode: string; count?: number };
        updatedAt: Date;
      } | null = null;

      if (personal && guest) {
        const existingRsvp = await RsvpModel.findOne({
          weddingId: wedding._id,
          guestId: guest._id,
        }).lean();

        if (existingRsvp) {
          myRsvp = {
            guestName: existingRsvp.guestName,
            message: existingRsvp.message || '',
            attending: Boolean(existingRsvp.attending),
            party:
              existingRsvp.party?.mode === 'count'
                ? { mode: 'count', count: existingRsvp.party.count }
                : { mode: existingRsvp.party?.mode || 'none' },
            updatedAt: existingRsvp.updatedAt,
          };
        }
      }

      const guestLabel =
        personal && guest
          ? guest.name
          : wedding.language === 'ur'
            ? 'محترم مہمان'
            : 'Respected Guest';

      const events = (wedding.events || []).map((e) => ({
        type: e.type,
        startsAt: new Date(e.startsAt).toISOString(),
        venueName: e.venueName,
        venueAddress: e.venueAddress || '',
        venueImageUrl: e.venueImageId ? `/api/images/${e.venueImageId}` : null,
        mapUrl: e.mapUrl,
      }));

      const schedule = [...(wedding.schedule || [])]
        .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
        .map((s) => ({
          title: s.title,
          time: s.time,
        }));

      // Return ONLY necessary fields. NEVER leak _id, id, ownerId, phone, hashes, tokens, version, or other guests' data.
      res.status(200).json({
        groomName: wedding.groomName,
        groomFatherName: wedding.groomFatherName,
        brideName: wedding.brideName,
        brideFatherName: wedding.brideFatherName,
        language: wedding.language || 'en',
        designSlug: wedding.designSlug,
        guestLabel,
        personal,
        rsvpEnabled: true,
        myRsvp,
        musicUrl: wedding.musicId ? `/api/audio/${String(wedding.musicId)}` : null,
        events,
        schedule,
      });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('GET /api/public/invitations/:token', error, res, 'Failed to load public invitation');
    }
  });

  // POST /api/public/invitations/:token/rsvp
  router.post('/invitations/:token/rsvp', rsvpRateLimiter, async (req: Request, res: Response) => {
    setPublicPrivacyHeaders(res);

    try {
      const resolved = await resolvePublicToken(req.params.token);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, message: resolved.message });
        return;
      }

      const { wedding, personal, guest } = resolved;
      const validated = validateRsvpSubmission(req.body, personal && guest ? guest.name : null);
      if (!validated.ok) {
        res.status(400).json({
          error: 'ValidationError',
          message: validated.message,
        });
        return;
      }

      if (personal && guest) {
        await RsvpModel.findOneAndUpdate(
          { weddingId: wedding._id, guestId: guest._id },
          {
            $set: {
              guestName: validated.data.guestName,
              message: validated.data.message,
              attending: validated.data.attending,
              party: validated.data.party,
            },
          },
          { upsert: true, new: true }
        );
      } else {
        await RsvpModel.create({
          weddingId: wedding._id,
          guestId: null,
          guestName: validated.data.guestName,
          message: validated.data.message,
          attending: validated.data.attending,
          party: validated.data.party,
        });
      }

      res.status(200).json({ ok: true });
    } catch (error) {
      if (error instanceof InviteSecretMissingError) {
        console.error('[ShaadiLink Error] INVITE_LINK_SECRET is missing or shorter than 32 characters in process.env');
        res.status(503).json({
          error: 'InviteLinkNotConfigured',
          message: 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.',
        });
        return;
      }
      handleSafeRouteError('POST /api/public/invitations/:token/rsvp', error, res, 'Failed to submit RSVP');
    }
  });

  return router;
}

