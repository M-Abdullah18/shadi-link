import { DatabaseUnavailableError } from './weddings';

export interface InviteLinkResponse {
  enabled: boolean;
  ready: boolean;
  url: string | null;
  expiresAt: string;
}

export interface PublicInvitationEvent {
  type: 'mehndi' | 'nikah' | 'barat' | 'shaadi' | 'walima';
  startsAt: string; // ISO string
  venueName: string;
  venueAddress?: string;
  venueImageUrl: string | null;
  mapUrl: string;
}

export interface PublicRsvpParty {
  mode: 'none' | 'count' | 'family';
  count?: number;
}

export interface PublicRsvpRecord {
  guestName: string;
  message?: string;
  attending: boolean;
  party?: PublicRsvpParty;
  updatedAt?: string;
}

export interface PublicInvitationData {
  groomName: string;
  groomFatherName: string;
  brideName: string;
  brideFatherName: string;
  language: 'en' | 'ur';
  designSlug: string;
  guestLabel: string;
  personal?: boolean;
  rsvpEnabled?: boolean;
  myRsvp?: PublicRsvpRecord | null;
  musicUrl?: string | null;
  events: PublicInvitationEvent[];
  schedule?: { title: string; time: string }[];
}

export type PublicInvitationResult =
  | { kind: 'ok'; data: PublicInvitationData }
  | { kind: 'invalid'; message: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'not_configured'; message: string }
  | { kind: 'error'; message: string };

export class InviteSecretNotConfiguredError extends Error {
  code: string;
  status: number;

  constructor(message = 'Invitation link service is not configured. Please add INVITE_LINK_SECRET.') {
    super(message);
    this.name = 'InviteSecretNotConfiguredError';
    this.code = 'InviteLinkNotConfigured';
    this.status = 503;
  }
}

/**
 * Fetch current invite link info for a wedding (Admin)
 */
export async function getInviteLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/invite-link`, {
    headers: { Accept: 'application/json' },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 503 && data.error === 'InviteLinkNotConfigured') {
      throw new InviteSecretNotConfiguredError(data.message);
    }
    if (res.status === 503 || data.error === 'DatabaseUnavailable') {
      throw new DatabaseUnavailableError(data.message);
    }
    throw new Error(data.message || 'Failed to fetch invite link');
  }
  return data;
}

/**
 * Enable/create invite link for a wedding (Admin)
 */
export async function createInviteLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/invite-link`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 503 && data.error === 'InviteLinkNotConfigured') {
      throw new InviteSecretNotConfiguredError(data.message);
    }
    if (res.status === 503 || data.error === 'DatabaseUnavailable') {
      throw new DatabaseUnavailableError(data.message);
    }
    throw new Error(data.message || 'Failed to create invite link');
  }
  return data;
}

/**
 * Revoke/disable invite link for a wedding (Admin)
 */
export async function revokeInviteLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/invite-link/revoke`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 503 && data.error === 'InviteLinkNotConfigured') {
      throw new InviteSecretNotConfiguredError(data.message);
    }
    if (res.status === 503 || data.error === 'DatabaseUnavailable') {
      throw new DatabaseUnavailableError(data.message);
    }
    throw new Error(data.message || 'Failed to revoke invite link');
  }
  return data;
}

/**
 * Regenerate a new invite link (increments version, invalidates old token) (Admin)
 */
export async function regenerateInviteLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/invite-link/regenerate`, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 503 && data.error === 'InviteLinkNotConfigured') {
      throw new InviteSecretNotConfiguredError(data.message);
    }
    if (res.status === 503 || data.error === 'DatabaseUnavailable') {
      throw new DatabaseUnavailableError(data.message);
    }
    throw new Error(data.message || 'Failed to regenerate invite link');
  }
  return data;
}

/**
 * Public invitation fetcher. NEVER throws.
 */
export async function fetchPublicInvitation(token: string): Promise<PublicInvitationResult> {
  try {
    const res = await fetch(`/api/public/invitations/${encodeURIComponent(token)}`, {
      headers: { Accept: 'application/json' },
    });

    const body = await res.json().catch(() => ({}));

    if (res.status === 200) {
      return { kind: 'ok', data: body as PublicInvitationData };
    }

    if (res.status === 404) {
      return { kind: 'invalid', message: body.message || 'This invitation link is not valid.' };
    }

    if (res.status === 410) {
      return { kind: 'unavailable', message: body.message || 'This invitation is no longer available.' };
    }

    if (res.status === 503 && body.error === 'InviteLinkNotConfigured') {
      return { kind: 'not_configured', message: body.message || 'Invitation link service is not configured.' };
    }

    return { kind: 'error', message: body.message || 'Unable to load invitation. Please check your connection and try again.' };
  } catch (_err) {
    return {
      kind: 'error',
      message: 'Unable to load invitation. Please check your connection and try again.',
    };
  }
}

export interface SubmitPublicRsvpPayload {
  guestName: string;
  message?: string;
  attending: boolean;
  party?: PublicRsvpParty;
}

/**
 * Submits a public RSVP (common or personal link). NEVER throws.
 */
export async function submitPublicRsvp(
  token: string,
  payload: SubmitPublicRsvpPayload
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/public/invitations/${encodeURIComponent(token)}/rsvp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      return { ok: true };
    }

    return {
      ok: false,
      error: body.message || 'Could not send your response. Please try again.',
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to connect. Please check your internet connection and try again.',
    };
  }
}

