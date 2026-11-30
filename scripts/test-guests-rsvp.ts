/**
 * Test suite for Step 5A: Host Panel, Personal Guest Links & RSVP
 * Runs offline with stubbed Mongoose database operations.
 */

import http from 'http';
import mongoose from 'mongoose';
import {
  buildInviteToken,
  buildHostToken,
  buildGuestToken,
  hashInviteToken,
  isWellFormedToken,
} from '../server/invite.js';
import { WeddingModel } from '../server/models/wedding.js';
import { GuestModel, normalizePakistanPhone } from '../server/models/guest.js';
import { RsvpModel } from '../server/models/rsvp.js';
import { initializeAdminAuth } from '../server/auth.js';
import { createApp } from '../server/app.js';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-string-32-chars!!';
process.env.ADMIN_EMAIL = 'admin@shaadilink.pk';
process.env.ADMIN_PASSWORD = 'TestPassword123!';
process.env.INVITE_LINK_SECRET = 'a_very_secret_signing_key_that_is_at_least_32_characters_long';
process.env.MONGODB_URI = 'mongodb://localhost:27017/shaadilink_test_db';

// Stub mongoose.connect for offline testing
(mongoose as any).connect = async () => mongoose;

let passed = 0;
let failed = 0;

function assert(condition: boolean, title: string, details?: unknown) {
  if (condition) {
    console.log(`[PASS] ${title}`);
    passed++;
  } else {
    console.error(`[FAIL] ${title}`, details || '');
    failed++;
  }
}

function matchesQuery(doc: Record<string, any>, query: Record<string, any>): boolean {
  for (const [key, val] of Object.entries(query)) {
    if (String(doc[key]) !== String(val)) return false;
  }
  return true;
}

async function runTests() {
  console.log('\n=== Running ShaadiLink Step 5A Guests, Host Panel & RSVP Tests ===\n');

  try {
    // ------------------------------------------------------------------
    // Test 1: Distinct HMAC domains & phone normalization
    // ------------------------------------------------------------------
    console.log('--- Test 1: Domain-Separated Tokens & Phone Normalization ---');
    const sharedId = '507f1f77bcf86cd799439011';
    const inviteTok = buildInviteToken(sharedId, 1);
    const hostTok = buildHostToken(sharedId, 1);
    const guestTok = buildGuestToken(sharedId, 1);

    assert(isWellFormedToken(inviteTok) && isWellFormedToken(hostTok) && isWellFormedToken(guestTok), 'All three token types are well-formed 43-char tokens');
    assert(inviteTok !== hostTok && inviteTok !== guestTok && hostTok !== guestTok, 'Host, guest, and common invite tokens are all distinct even for identical ID & version');

    const p1 = normalizePakistanPhone('0300-1234567');
    const p2 = normalizePakistanPhone('+92 300 123 4567');
    const p3 = normalizePakistanPhone('3001234567');
    const p4 = normalizePakistanPhone('923001234567');
    const pEmpty = normalizePakistanPhone('   ');
    const pNull = normalizePakistanPhone(null);

    assert(p1.ok && p1.value === '923001234567', 'Normalizes 0300-1234567 to 923001234567');
    assert(p2.ok && p2.value === '923001234567', 'Normalizes +92 300 123 4567 to 923001234567');
    assert(p3.ok && p3.value === '923001234567', 'Normalizes 3001234567 to 923001234567');
    assert(p4.ok && p4.value === '923001234567', 'Accepts 923001234567');
    assert(pEmpty.ok && pEmpty.value === null, 'Blank phone normalizes to null');
    assert(pNull.ok && pNull.value === null, 'Null phone normalizes to null');

    assert(!normalizePakistanPhone('02135551234').ok, 'Rejects landline 02135551234');
    assert(!normalizePakistanPhone('+14155551234').ok, 'Rejects foreign number +14155551234');
    assert(!normalizePakistanPhone('030012345').ok, 'Rejects short mobile number');
    assert(!normalizePakistanPhone('0300abcdefg').ok, 'Rejects letters in phone');

    // ------------------------------------------------------------------
    // Setup In-Memory Express Server & Mongoose Store Mocks
    // ------------------------------------------------------------------
    const authState = await initializeAdminAuth();
    const app = createApp(authState);
    const server = http.createServer(app);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@shaadilink.pk',
        password: 'TestPassword123!',
      }),
    });
    const adminCookie = loginRes.headers.get('set-cookie') || '';
    assert(loginRes.status === 200, 'Admin login successful');

    const mockWeddings = new Map<string, any>();
    const mockGuests = new Map<string, any>();
    const mockRsvps = new Map<string, any>();

    function attachWeddingSave(w: any) {
      w.save = async function () {
        mockWeddings.set(String(w._id), w);
        return w;
      };
      return w;
    }

    function attachGuestSave(g: any) {
      g.save = async function () {
        mockGuests.set(String(g._id), g);
        return g;
      };
      return g;
    }

    (WeddingModel as any).findById = (id: any) => {
      const w = mockWeddings.get(String(id));
      return Promise.resolve(w ? attachWeddingSave(w) : null);
    };

    (WeddingModel as any).findOne = (query: any) => {
      for (const w of mockWeddings.values()) {
        if (matchesQuery(w, query)) {
          return { lean: () => Promise.resolve(attachWeddingSave(w)) };
        }
      }
      return { lean: () => Promise.resolve(null) };
    };

    (GuestModel as any).findOne = (query: any) => {
      for (const g of mockGuests.values()) {
        if (matchesQuery(g, query)) {
          const found = attachGuestSave(g);
          const p = Promise.resolve(found);
          (p as any).lean = () => Promise.resolve(found);
          return p;
        }
      }
      const pNull = Promise.resolve(null);
      (pNull as any).lean = () => Promise.resolve(null);
      return pNull;
    };

    (GuestModel as any).find = (query: any) => {
      const items = [...mockGuests.values()]
        .filter((g) => matchesQuery(g, query))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return {
        sort: () => ({
          lean: () => Promise.resolve(items),
        }),
      };
    };

    (GuestModel as any).countDocuments = async (query: any) => {
      return [...mockGuests.values()].filter((g) => matchesQuery(g, query)).length;
    };

    (GuestModel as any).create = async (doc: any) => {
      const idStr = String(doc._id || new mongoose.Types.ObjectId());
      const now = new Date();
      const record = attachGuestSave({
        ...doc,
        _id: idStr,
        createdAt: now,
        updatedAt: now,
      });
      mockGuests.set(idStr, record);
      return record;
    };

    (GuestModel as any).findOneAndUpdate = async (query: any, update: any) => {
      for (const g of mockGuests.values()) {
        if (matchesQuery(g, query)) {
          Object.assign(g, update.$set || {});
          g.updatedAt = new Date();
          return attachGuestSave(g);
        }
      }
      return null;
    };

    (GuestModel as any).findOneAndDelete = async (query: any) => {
      for (const [id, g] of mockGuests.entries()) {
        if (matchesQuery(g, query)) {
          mockGuests.delete(id);
          return g;
        }
      }
      return null;
    };

    (RsvpModel as any).find = (query: any) => {
      const items = [...mockRsvps.values()]
        .filter((r) => matchesQuery(r, query))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return {
        sort: () => ({
          lean: () => Promise.resolve(items),
        }),
      };
    };

    (RsvpModel as any).findOne = (query: any) => {
      for (const r of mockRsvps.values()) {
        if (matchesQuery(r, query)) {
          return { lean: () => Promise.resolve(r) };
        }
      }
      return { lean: () => Promise.resolve(null) };
    };

    (RsvpModel as any).create = async (doc: any) => {
      const idStr = String(new mongoose.Types.ObjectId());
      const now = new Date();
      const record = {
        ...doc,
        _id: idStr,
        createdAt: now,
        updatedAt: now,
      };
      mockRsvps.set(idStr, record);
      return record;
    };

    (RsvpModel as any).findOneAndUpdate = async (query: any, update: any) => {
      for (const r of mockRsvps.values()) {
        if (matchesQuery(r, query)) {
          Object.assign(r, update.$set || {});
          r.updatedAt = new Date();
          return r;
        }
      }
      const idStr = String(new mongoose.Types.ObjectId());
      const now = new Date();
      const created = {
        _id: idStr,
        weddingId: query.weddingId,
        guestId: query.guestId,
        ...(update.$set || {}),
        createdAt: now,
        updatedAt: now,
      };
      mockRsvps.set(idStr, created);
      return created;
    };

    (RsvpModel as any).deleteMany = async (query: any) => {
      let deletedCount = 0;
      for (const [id, r] of mockRsvps.entries()) {
        if (matchesQuery(r, query)) {
          mockRsvps.delete(id);
          deletedCount++;
        }
      }
      return { deletedCount };
    };

    // Seed weddings
    const weddingAId = '507f1f77bcf86cd799439011';
    const weddingBId = '507f1f77bcf86cd799439022';
    const draftWeddingId = '507f1f77bcf86cd799439033';
    const graceWeddingId = '507f1f77bcf86cd799439044'; // expired 2 days ago (host still valid, invite 410)
    const oldExpiredWeddingId = '507f1f77bcf86cd799439055'; // expired 9 days ago (both 410)

    const inviteTokA = buildInviteToken(weddingAId, 1);
    mockWeddings.set(weddingAId, {
      _id: weddingAId,
      groomName: 'Bilal',
      groomFatherName: 'Farooq',
      brideName: 'Zainab',
      brideFatherName: 'Tariq',
      language: 'en',
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(inviteTokA),
      hostLinkEnabled: false,
      hostLinkVersion: 1,
      hostTokenHash: null,
      events: [
        {
          type: 'nikah',
          startsAt: new Date('2026-12-20T18:00:00+05:00'),
          venueName: 'Pearl Banquet',
          venueAddress: 'Gulberg, Lahore',
          venueImageId: null,
          mapUrl: 'https://maps.google.com/?q=Lahore',
        },
      ],
      schedule: [],
    });

    const hostTokB = buildHostToken(weddingBId, 1);
    mockWeddings.set(weddingBId, {
      _id: weddingBId,
      groomName: 'Hamza',
      groomFatherName: 'Nadeem',
      brideName: 'Ayesha',
      brideFatherName: 'Khalid',
      language: 'ur',
      designSlug: 'shahi-darbar',
      status: 'ready',
      expiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(weddingBId, 1)),
      hostLinkEnabled: true,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(hostTokB),
      events: [],
      schedule: [],
    });

    mockWeddings.set(draftWeddingId, {
      _id: draftWeddingId,
      groomName: 'Draft',
      groomFatherName: 'F',
      brideName: 'Bride',
      brideFatherName: 'BF',
      language: 'en',
      designSlug: 'sea-breeze',
      status: 'draft',
      expiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: false,
      inviteLinkVersion: 1,
      inviteTokenHash: null,
      hostLinkEnabled: false,
      hostLinkVersion: 1,
      hostTokenHash: null,
      events: [],
      schedule: [],
    });

    const graceHostTok = buildHostToken(graceWeddingId, 1);
    mockWeddings.set(graceWeddingId, {
      _id: graceWeddingId,
      groomName: 'Grace',
      groomFatherName: 'Father',
      brideName: 'Bride',
      brideFatherName: 'Father2',
      language: 'en',
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), // 2 days after wedding expiry -> within 7d grace
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(graceWeddingId, 1)),
      hostLinkEnabled: true,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(graceHostTok),
      events: [],
      schedule: [],
    });

    const oldExpiredHostTok = buildHostToken(oldExpiredWeddingId, 1);
    mockWeddings.set(oldExpiredWeddingId, {
      _id: oldExpiredWeddingId,
      groomName: 'Expired',
      groomFatherName: 'F',
      brideName: 'Bride',
      brideFatherName: 'BF',
      language: 'en',
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000), // 9 days after wedding expiry -> past 7d grace
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(oldExpiredWeddingId, 1)),
      hostLinkEnabled: true,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(oldExpiredHostTok),
      events: [],
      schedule: [],
    });

    // ------------------------------------------------------------------
    // Test 2: Admin Host-Link Endpoints & 401 Without Login
    // ------------------------------------------------------------------
    console.log('\n--- Test 2: Admin Host-Link Endpoints ---');
    const unauthGet = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link`);
    const unauthPost = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link`, { method: 'POST' });
    const unauthRevoke = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link/revoke`, { method: 'POST' });
    const unauthRegen = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link/regenerate`, { method: 'POST' });

    assert(unauthGet.status === 401, 'GET /host-link returns 401 without login');
    assert(unauthPost.status === 401, 'POST /host-link returns 401 without login');
    assert(unauthRevoke.status === 401, 'POST /host-link/revoke returns 401 without login');
    assert(unauthRegen.status === 401, 'POST /host-link/regenerate returns 401 without login');

    const draftHostRes = await fetch(`${baseUrl}/api/admin/weddings/${draftWeddingId}/host-link`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    assert(draftHostRes.status === 400, 'Draft wedding rejects POST /host-link with 400');

    const createHostRes = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    const createHostBody = await createHostRes.json();
    assert(createHostRes.status === 200 && createHostBody.enabled === true && String(createHostBody.url).includes('/host/'), 'Admin creates host link for ready wedding');
    const hostTokA = createHostBody.url.split('/host/')[1];
    assert(isWellFormedToken(hostTokA), 'Created host token is well-formed');
    assert(mockWeddings.get(weddingAId).hostTokenHash === hashInviteToken(hostTokA), 'Stores SHA-256 hash of host token (never plaintext)');

    // ------------------------------------------------------------------
    // Test 3: Host API Bad Token, Grace Window, Expiry & Revoke
    // ------------------------------------------------------------------
    console.log('\n--- Test 3: Host API Auth, 7-Day Grace Window & Revoke ---');
    const badHostRes = await fetch(`${baseUrl}/api/host/not-a-valid-token`);
    assert(badHostRes.status === 404, 'Host API returns 404 on malformed token');

    const unknownHostRes = await fetch(`${baseUrl}/api/host/${buildHostToken('507f1f77bcf86cd799439099', 1)}`);
    assert(unknownHostRes.status === 404, 'Host API returns 404 on unknown token');

    const graceHostRes = await fetch(`${baseUrl}/api/host/${graceHostTok}`);
    assert(graceHostRes.status === 200, 'Host API works during 7-day window after wedding.expiresAt');

    const graceInviteRes = await fetch(`${baseUrl}/api/public/invitations/${buildInviteToken(graceWeddingId, 1)}`);
    assert(graceInviteRes.status === 410, 'Public invite returns 410 immediately after wedding.expiresAt');

    const oldExpiredHostRes = await fetch(`${baseUrl}/api/host/${oldExpiredHostTok}`);
    assert(oldExpiredHostRes.status === 410, 'Host API returns 410 after wedding.expiresAt + 7 days');

    // Revoke and regenerate on Wedding A
    const revokeHostRes = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link/revoke`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    assert(revokeHostRes.status === 200, 'Admin revoke host link succeeds');

    const revokedHostFetch = await fetch(`${baseUrl}/api/host/${hostTokA}`);
    assert(revokedHostFetch.status === 410, 'Revoked host link returns 410');

    const regenHostRes = await fetch(`${baseUrl}/api/admin/weddings/${weddingAId}/host-link/regenerate`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    const regenHostBody = await regenHostRes.json();
    const activeHostTokA = regenHostBody.url.split('/host/')[1];
    assert(regenHostRes.status === 200 && activeHostTokA !== hostTokA, 'Regenerated host link issues new distinct token');

    const oldHostAfterRegen = await fetch(`${baseUrl}/api/host/${hostTokA}`);
    assert(oldHostAfterRegen.status === 404, 'Old host token returns 404 after regenerate');

    // ------------------------------------------------------------------
    // Test 4: Host Guest Creation, Phone Validation & Privacy
    // ------------------------------------------------------------------
    console.log('\n--- Test 4: Guest Creation, Phone Validation & Host Privacy ---');
    const badGuestPhone = await fetch(`${baseUrl}/api/host/${activeHostTokA}/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Uncle Tariq', phone: '02135551234' }),
    });
    assert(badGuestPhone.status === 400, 'Rejects invalid Pakistan mobile phone with 400');

    const addGuest1Res = await fetch(`${baseUrl}/api/host/${activeHostTokA}/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Aunt\x00 Salma', phone: '0300-1234567' }),
    });
    const guest1 = await addGuest1Res.json();
    assert(addGuest1Res.status === 201, 'Creates guest 1 with valid normalized phone');
    assert(guest1.name === 'Aunt Salma', 'Strips control characters from guest name');
    assert(guest1.phoneHint === '567' && guest1.phone === undefined, 'Returns phoneHint (last 3 digits) and omits full phone');
    assert(typeof guest1.url === 'string' && guest1.url.includes('/i/'), 'Returns personal invitation URL');
    const guest1Token = guest1.url.split('/i/')[1];

    const addGuest2Res = await fetch(`${baseUrl}/api/host/${activeHostTokA}/guests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Cousin Umar' }),
    });
    const guest2 = await addGuest2Res.json();
    assert(addGuest2Res.status === 201 && guest2.phoneHint === null, 'Creates guest 2 without phone');
    const guest2Token = guest2.url.split('/i/')[1];

    // Mark guest 1 as sent
    const markSentRes = await fetch(`${baseUrl}/api/host/${activeHostTokA}/guests/${guest1.id}/sent`, {
      method: 'POST',
    });
    assert(markSentRes.status === 200, 'Marks guest 1 as sent');

    // ------------------------------------------------------------------
    // Test 5: Cross-Wedding Isolation
    // ------------------------------------------------------------------
    console.log('\n--- Test 5: Cross-Wedding Isolation ---');
    const hostBView = await fetch(`${baseUrl}/api/host/${hostTokB}`);
    const hostBData = await hostBView.json();
    assert(hostBView.status === 200 && hostBData.guests.length === 0, 'Wedding B host dashboard sees zero guests from Wedding A');

    const crossSent = await fetch(`${baseUrl}/api/host/${hostTokB}/guests/${guest1.id}/sent`, { method: 'POST' });
    const crossRegen = await fetch(`${baseUrl}/api/host/${hostTokB}/guests/${guest1.id}/regenerate`, { method: 'POST' });
    const crossDelete = await fetch(`${baseUrl}/api/host/${hostTokB}/guests/${guest1.id}`, { method: 'DELETE' });

    assert(crossSent.status === 404, 'Wedding B host cannot mark Wedding A guest sent (404)');
    assert(crossRegen.status === 404, 'Wedding B host cannot regenerate Wedding A guest link (404)');
    assert(crossDelete.status === 404, 'Wedding B host cannot delete Wedding A guest (404)');

    // ------------------------------------------------------------------
    // Test 6: Personal vs Common Public Invitation Payloads
    // ------------------------------------------------------------------
    console.log('\n--- Test 6: Personal vs Common Public Invitation Endpoints ---');
    const pubPersonalRes = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}`);
    const pubPersonal = await pubPersonalRes.json();
    assert(pubPersonalRes.status === 200, 'Personal guest token returns 200');
    assert(pubPersonal.guestLabel === 'Aunt Salma', 'Personal token shows guest name as guestLabel');
    assert(pubPersonal.personal === true && pubPersonal.rsvpEnabled === true && pubPersonal.myRsvp === null, 'Personal token includes personal=true, rsvpEnabled=true, myRsvp=null');

    const rawPersonalJson = JSON.stringify(pubPersonal);
    assert(!rawPersonalJson.includes('923001234567') && !rawPersonalJson.includes('1234567'), 'Public personal response NEVER leaks guest phone number');
    assert(pubPersonal._id === undefined && pubPersonal.id === undefined && pubPersonal.guestId === undefined && pubPersonal.weddingId === undefined && pubPersonal.ownerId === undefined, 'Public personal response leaks no IDs or ownerId');

    const pubCommonRes = await fetch(`${baseUrl}/api/public/invitations/${inviteTokA}`);
    const pubCommon = await pubCommonRes.json();
    assert(pubCommonRes.status === 200, 'Common token returns 200');
    assert(pubCommon.guestLabel === 'Respected Guest' && pubCommon.personal === false && pubCommon.myRsvp === null, 'Common token shows Respected Guest & personal=false');

    // ------------------------------------------------------------------
    // Test 7: Public RSVP Validation, Upsert vs Insert, Stats
    // ------------------------------------------------------------------
    console.log('\n--- Test 7: RSVP Validation, Upsert vs Insert & Host Stats ---');
    const badExtraField = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attending: true, weddingId: weddingBId }),
    });
    assert(badExtraField.status === 400, 'RSVP rejects extra top-level fields with 400');

    const badPartyExtra = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attending: true, party: { mode: 'none', count: 2 } }),
    });
    assert(badPartyExtra.status === 400, 'RSVP rejects count when mode is "none"');

    const badCountMissing = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attending: true, party: { mode: 'count' } }),
    });
    assert(badCountMissing.status === 400, 'RSVP rejects mode="count" without count');

    const badCountOutOfRange = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attending: true, party: { mode: 'count', count: 25 } }),
    });
    assert(badCountOutOfRange.status === 400, 'RSVP rejects count > 20');

    const missingCommonName = await fetch(`${baseUrl}/api/public/invitations/${inviteTokA}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attending: true }),
    });
    assert(missingCommonName.status === 400, 'Common link RSVP requires guestName');

    // Personal RSVP #1 (guest 1) - omitted guestName defaults to guest.name
    const rsvp1Res = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attending: true,
        message: 'Mubarak\x07!',
        party: { mode: 'count', count: 4 },
      }),
    });
    const rsvp1Body = await rsvp1Res.json();
    assert(rsvp1Res.status === 200 && rsvp1Body.ok === true, 'Personal RSVP #1 succeeds with { ok: true }');

    // Personal RSVP #2 (guest 1 updates answer to attending: true with 3 people -> no duplicate!)
    const rsvp1UpdateRes = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: 'Aunt Salma & Family',
        attending: true,
        message: 'See you there',
        party: { mode: 'count', count: 3 },
      }),
    });
    assert(rsvp1UpdateRes.status === 200, 'Second RSVP from same personal token updates existing RSVP');

    // Check myRsvp on GET personal invitation
    const pubPersonalAfter = await (await fetch(`${baseUrl}/api/public/invitations/${guest1Token}`)).json();
    assert(
      pubPersonalAfter.myRsvp?.guestName === 'Aunt Salma & Family' &&
        pubPersonalAfter.myRsvp?.party?.count === 3,
      'GET personal invitation returns updated myRsvp without internal IDs'
    );
    assert(pubPersonalAfter.myRsvp?._id === undefined && pubPersonalAfter.myRsvp?.guestId === undefined, 'myRsvp omits internal IDs');

    // Personal RSVP (guest 2 declines)
    const rsvp2Res = await fetch(`${baseUrl}/api/public/invitations/${guest2Token}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attending: false, party: { mode: 'none' } }),
    });
    assert(rsvp2Res.status === 200, 'Personal RSVP decline succeeds');

    // Common link RSVPs (2 separate guests -> should create 2 rows)
    const commonRsvp1 = await fetch(`${baseUrl}/api/public/invitations/${inviteTokA}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: 'Colleague Saad',
        attending: true,
        party: { mode: 'family' },
      }),
    });
    const commonRsvp2 = await fetch(`${baseUrl}/api/public/invitations/${inviteTokA}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        guestName: 'Friend Zain',
        attending: true,
        party: { mode: 'none' },
      }),
    });
    assert(commonRsvp1.status === 200 && commonRsvp2.status === 200, 'Common link creates separate RSVP rows');

    // Check Host Dashboard stats & privacy
    const hostARes = await fetch(`${baseUrl}/api/host/${activeHostTokA}`);
    const hostA = await hostARes.json();
    assert(hostARes.status === 200, 'GET /api/host/:token returns 200');
    assert(hostA.coupleTitle === 'Bilal & Zainab', 'Host response includes coupleTitle');
    assert(hostA.stats.guests === 2, `stats.guests is 2 (got ${hostA.stats.guests})`);
    assert(hostA.stats.sent === 1, `stats.sent is 1 (got ${hostA.stats.sent})`);
    assert(hostA.stats.responded === 4, `stats.responded is 4 (no personal duplicate) (got ${hostA.stats.responded})`);
    assert(hostA.stats.attending === 3, `stats.attending is 3 (got ${hostA.stats.attending})`);
    assert(hostA.stats.declined === 1, `stats.declined is 1 (got ${hostA.stats.declined})`);
    assert(hostA.stats.totalPeople === 5, `stats.totalPeople is 5 (3 + 1 + 1) (got ${hostA.stats.totalPeople})`);
    assert(hostA.stats.familyResponses === 1, `stats.familyResponses is 1 (got ${hostA.stats.familyResponses})`);
    assert(typeof hostA.commonUrl === 'string' && hostA.commonUrl.includes('/i/'), 'Host response includes commonUrl');

    const rawHostJson = JSON.stringify(hostA);
    assert(!rawHostJson.includes('923001234567') && !rawHostJson.includes('0300'), 'Host payload never leaks full phone number');

    // ------------------------------------------------------------------
    // Test 8: Revoked Guest, Regenerated Guest Link & Delete Cascade
    // ------------------------------------------------------------------
    console.log('\n--- Test 8: Revoke Guest, Regenerate Guest Link & Delete Cascade ---');
    // Revoke guest 2 directly in store
    mockGuests.get(guest2.id).revoked = true;
    const revokedGuestFetch = await fetch(`${baseUrl}/api/public/invitations/${guest2Token}`);
    assert(revokedGuestFetch.status === 410, 'Revoked guest link returns 410');

    // Regenerate guest 1 link
    const regenGuest1Res = await fetch(`${baseUrl}/api/host/${activeHostTokA}/guests/${guest1.id}/regenerate`, {
      method: 'POST',
    });
    const regenGuest1 = await regenGuest1Res.json();
    const newGuest1Token = regenGuest1.url.split('/i/')[1];
    assert(regenGuest1Res.status === 200 && newGuest1Token !== guest1Token, 'Regenerate guest link returns new token');

    const oldGuest1Fetch = await fetch(`${baseUrl}/api/public/invitations/${guest1Token}`);
    assert(oldGuest1Fetch.status === 404, 'Old personal guest token returns 404 after regenerate');

    const newGuest1Fetch = await fetch(`${baseUrl}/api/public/invitations/${newGuest1Token}`);
    assert(newGuest1Fetch.status === 200, 'New personal guest token returns 200');

    // Delete guest 1 -> removes guest AND its Rsvp
    const delGuest1Res = await fetch(`${baseUrl}/api/host/${activeHostTokA}/guests/${guest1.id}`, {
      method: 'DELETE',
    });
    assert(delGuest1Res.status === 200, 'DELETE guest succeeds');

    const deletedGuestFetch = await fetch(`${baseUrl}/api/public/invitations/${newGuest1Token}`);
    assert(deletedGuestFetch.status === 404, 'Deleted guest token returns 404');

    const hostAAfterDelete = await (await fetch(`${baseUrl}/api/host/${activeHostTokA}`)).json();
    assert(hostAAfterDelete.stats.guests === 1 && hostAAfterDelete.stats.responded === 3, 'Deleting guest also deletes its RSVP');

    server.close();
  } catch (error: any) {
    console.error('[ERROR] Unexpected failure in test execution:', error?.message || error);
    failed++;
  }

  console.log(`\n=== Test Results: ${passed} Passed, ${failed} Failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
