import { DatabaseUnavailableError } from './weddings';
import { InviteLinkResponse, InviteSecretNotConfiguredError } from './invites';

/**
 * Fetch current couple host link info for a wedding (Admin)
 */
export async function getHostLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/host-link`, {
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
    throw new Error(data.message || 'Failed to fetch couple link');
  }
  return data;
}

/**
 * Enable/create couple host link for a wedding (Admin)
 */
export async function createHostLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/host-link`, {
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
    throw new Error(data.message || 'Failed to create couple link');
  }
  return data;
}

/**
 * Revoke/disable couple host link for a wedding (Admin)
 */
export async function revokeHostLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/host-link/revoke`, {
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
    throw new Error(data.message || 'Failed to disable couple link');
  }
  return data;
}

/**
 * Regenerate a new couple host link (increments version, invalidates old token) (Admin)
 */
export async function regenerateHostLink(id: string): Promise<InviteLinkResponse> {
  const res = await fetch(`/api/admin/weddings/${encodeURIComponent(id)}/host-link/regenerate`, {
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
    throw new Error(data.message || 'Failed to create a new couple link');
  }
  return data;
}
