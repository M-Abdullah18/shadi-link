export interface HostGuestItem {
  id: string;
  name: string;
  phoneHint: string | null;
  sent: boolean;
  status: 'none' | 'attending' | 'declined';
  url: string;
}

export interface HostRsvpResponseItem {
  guestName: string;
  message: string;
  attending: boolean;
  party: {
    mode: 'none' | 'count' | 'family';
    count?: number;
  };
  createdAt: string;
  isPersonal: boolean;
}

export interface HostPanelStats {
  guests: number;
  sent: number;
  responded: number;
  attending: number;
  declined: number;
  totalPeople: number;
  familyResponses: number;
}

export interface HostMusicInfo {
  name: string;
  size: number;
  url: string;
  updatedAt: string;
}

export interface HostPanelData {
  coupleTitle: string;
  language: 'en' | 'ur';
  expiresAt: string;
  stats: HostPanelStats;
  commonUrl: string | null;
  music: HostMusicInfo | null;
  guests: HostGuestItem[];
  responses: HostRsvpResponseItem[];
}

export type HostPanelFetchResult =
  | { kind: 'ok'; data: HostPanelData }
  | { kind: 'invalid'; message: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'not_configured'; message: string }
  | { kind: 'error'; message: string };

export class HostActionError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'HostActionError';
    this.status = status;
    this.code = code;
  }
}

export async function fetchHostPanel(token: string): Promise<HostPanelFetchResult> {
  try {
    const res = await fetch(`/api/host/${encodeURIComponent(token)}`, {
      headers: { Accept: 'application/json' },
    });
    const body = await res.json().catch(() => ({}));

    if (res.status === 200) {
      return { kind: 'ok', data: body as HostPanelData };
    }
    if (res.status === 404) {
      return { kind: 'invalid', message: body.message || 'This couple link is not valid.' };
    }
    if (res.status === 410) {
      return { kind: 'unavailable', message: body.message || 'This couple link is no longer available.' };
    }
    if (res.status === 503 && body.error === 'InviteLinkNotConfigured') {
      return { kind: 'not_configured', message: body.message || 'Service is not configured.' };
    }
    return {
      kind: 'error',
      message: body.message || 'Could not load the couple panel. Please try again.',
    };
  } catch {
    return {
      kind: 'error',
      message: 'Unable to connect. Please check your internet connection and try again.',
    };
  }
}

export async function addHostGuest(
  token: string,
  payload: { name: string; phone?: string }
): Promise<HostGuestItem> {
  const res = await fetch(`/api/host/${encodeURIComponent(token)}/guests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HostActionError(body.message || 'Could not add guest.', res.status, body.error);
  }
  return body as HostGuestItem;
}

export async function markGuestSent(token: string, guestId: string): Promise<void> {
  const res = await fetch(
    `/api/host/${encodeURIComponent(token)}/guests/${encodeURIComponent(guestId)}/sent`,
    {
      method: 'POST',
      headers: { Accept: 'application/json' },
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HostActionError(body.message || 'Could not update guest status.', res.status, body.error);
  }
}

export async function regenerateGuestLink(token: string, guestId: string): Promise<{ id: string; url: string }> {
  const res = await fetch(
    `/api/host/${encodeURIComponent(token)}/guests/${encodeURIComponent(guestId)}/regenerate`,
    {
      method: 'POST',
      headers: { Accept: 'application/json' },
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HostActionError(body.message || 'Could not create a new link.', res.status, body.error);
  }
  return body as { id: string; url: string };
}

export async function deleteHostGuest(token: string, guestId: string): Promise<void> {
  const res = await fetch(
    `/api/host/${encodeURIComponent(token)}/guests/${encodeURIComponent(guestId)}`,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HostActionError(body.message || 'Could not delete guest.', res.status, body.error);
  }
}

export async function uploadHostMusic(token: string, file: File): Promise<HostMusicInfo> {
  const res = await fetch(`/api/host/${encodeURIComponent(token)}/music`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'audio/mpeg',
      'X-File-Name': encodeURIComponent(file.name),
      Accept: 'application/json',
    },
    body: file,
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HostActionError(
      body.message || 'Could not upload the MP3 file. Please try again.',
      res.status,
      body.error
    );
  }

  return body.music as HostMusicInfo;
}

export async function deleteHostMusic(token: string): Promise<void> {
  const res = await fetch(`/api/host/${encodeURIComponent(token)}/music`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HostActionError(body.message || 'Could not remove the music.', res.status, body.error);
  }
}
