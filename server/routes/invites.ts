import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import { WeddingModel } from '../models/wedding.js';
import { requireAdmin } from '../auth.js';
import { connectDb, handleSafeRouteError } from '../db.js';
import {
  buildInviteToken,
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

/**
 * Admin Router for invitation link management.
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

  return router;
}

/**
 * Public Router for fetching public invitations by token.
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

  router.use('/invitations/:token', inviteRateLimiter);

  // GET /api/public/invitations/:token
  router.get('/invitations/:token', async (req: Request, res: Response) => {
    // Set privacy & security response headers
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Referrer-Policy', 'no-referrer');

    try {
      const token = req.params.token;

      if (!isWellFormedToken(token)) {
        res.status(404).json({
          error: 'NotFound',
          message: 'This invitation link is not valid.',
        });
        return;
      }

      // Check secret before hashing
      getInviteLinkSecret();
      const hash = hashInviteToken(token);

      await connectDb();
      const wedding = await WeddingModel.findOne({ inviteTokenHash: hash }).lean({ virtuals: true });

      if (!wedding) {
        res.status(404).json({
          error: 'NotFound',
          message: 'This invitation link is not valid.',
        });
        return;
      }

      const isExpired = new Date() > new Date(wedding.expiresAt);
      if (!wedding.inviteLinkEnabled || wedding.status !== 'ready' || isExpired) {
        res.status(410).json({
          error: 'LinkUnavailable',
          message: 'This invitation is no longer available.',
        });
        return;
      }

      const guestLabel = wedding.language === 'ur' ? 'محترم مہمان' : 'Respected Guest';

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

      // Return ONLY necessary fields. NEVER leak _id, ownerId, hashes, tokens, version, or timestamps.
      res.status(200).json({
        groomName: wedding.groomName,
        groomFatherName: wedding.groomFatherName,
        brideName: wedding.brideName,
        brideFatherName: wedding.brideFatherName,
        language: wedding.language || 'en',
        designSlug: wedding.designSlug,
        guestLabel,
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

  return router;
}
