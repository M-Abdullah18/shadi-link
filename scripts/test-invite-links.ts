/**
 * Test suite for Step 4A: Public Invitation Links
 * Runs offline with stubbed Mongoose database operations.
 */

import express from 'express';
import http from 'http';
import mongoose from 'mongoose';
import {
  buildInviteToken,
  hashInviteToken,
  isWellFormedToken,
  buildInviteUrl,
  InviteSecretMissingError,
} from '../server/invite.js';
import { WeddingModel } from '../server/models/wedding.js';
import { GuestModel } from '../server/models/guest.js';
import { initializeAdminAuth } from '../server/auth.js';
import { createApp } from '../server/app.js';
import * as dbModule from '../server/db.js';

// Set environment for test
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-string-32-chars!!';
process.env.ADMIN_EMAIL = 'admin@shaadilink.pk';
process.env.ADMIN_PASSWORD = 'TestPassword123!';
process.env.INVITE_LINK_SECRET = 'a_very_secret_signing_key_that_is_at_least_32_characters_long';
process.env.MONGODB_URI = 'mongodb://localhost:27017/shaadilink_test_db';

// Stub mongoose.connect so connectDb() succeeds completely offline without real MongoDB
(mongoose as any).connect = async () => mongoose;

let passed = 0;
let failed = 0;

function assert(condition: boolean, title: string, details?: any) {
  if (condition) {
    console.log(`[PASS] ${title}`);
    passed++;
  } else {
    console.error(`[FAIL] ${title}`, details || '');
    failed++;
  }
}

async function runTests() {
  console.log('\n=== Running ShaadiLink Step 4A Invitation Link Tests ===\n');

  try {
    // ------------------------------------------------------------------
    // Test 1: Deterministic token generation, length & hashing
    // ------------------------------------------------------------------
    console.log('--- Test 1: Token Generation & Hashing ---');
    const weddingId1 = '507f1f77bcf86cd799439011';
    const tokenV1 = buildInviteToken(weddingId1, 1);
    const tokenV1Again = buildInviteToken(weddingId1, 1);
    const tokenV2 = buildInviteToken(weddingId1, 2);

    assert(tokenV1 === tokenV1Again, 'Token generation is strictly deterministic for same id & version');
    assert(tokenV1 !== tokenV2, 'Token changes when inviteLinkVersion is incremented');
    assert(tokenV1.length === 43, `Token length is exactly 43 chars (got ${tokenV1.length})`);
    assert(isWellFormedToken(tokenV1), 'buildInviteToken produces a well-formed base64url token');

    const hashV1 = hashInviteToken(tokenV1);
    assert(typeof hashV1 === 'string' && hashV1.length === 64, 'hashInviteToken produces a 64-char SHA-256 hex string');
    assert(hashV1 !== tokenV1, 'Stored hash is never equal to plain token');

    // ------------------------------------------------------------------
    // Test 2: Token well-formedness validation
    // ------------------------------------------------------------------
    console.log('\n--- Test 2: Token Format Validation ---');
    assert(isWellFormedToken(tokenV1), 'Valid 43-char token is accepted');
    assert(!isWellFormedToken('too-short'), 'Short token is rejected');
    assert(!isWellFormedToken('a'.repeat(44)), '44-char token is rejected');
    assert(!isWellFormedToken('a'.repeat(42)), '42-char token is rejected');
    assert(!isWellFormedToken('{ "$gt": "" }'), 'NoSQL injection string is rejected');
    assert(!isWellFormedToken('../../etc/passwd'), 'Path traversal string is rejected');

    // ------------------------------------------------------------------
    // Setup In-Memory Express Server with Mocked Mongoose
    // ------------------------------------------------------------------
    const authState = await initializeAdminAuth();
    const app = createApp(authState);
    const server = http.createServer(app);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Helper for login
    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@shaadilink.pk',
        password: 'TestPassword123!',
      }),
    });

    const adminCookie = loginRes.headers.get('set-cookie') || '';
    assert(loginRes.status === 200, 'Admin login successful for test suite');

    // Mock Wedding Records Store for In-Memory Testing
    const mockWeddings = new Map<string, any>();

    // Mock Wedding model queries
    (WeddingModel as any).findById = (id: any) => {
      const idStr = String(id);
      const w = mockWeddings.get(idStr);
      if (!w) return Promise.resolve(null);
      w.save = async function () {
        mockWeddings.set(idStr, w);
        return w;
      };
      return Promise.resolve(w);
    };

    (WeddingModel as any).findOne = (query: any) => {
      for (const w of mockWeddings.values()) {
        if (query.inviteTokenHash && w.inviteTokenHash === query.inviteTokenHash) {
          return {
            lean: () => Promise.resolve(w),
          };
        }
      }
      return {
        lean: () => Promise.resolve(null),
      };
    };

    (GuestModel as any).findOne = () => ({
      lean: () => Promise.resolve(null),
    });

    // Seed mock weddings
    const readyWeddingId = '507f1f77bcf86cd799439011';
    const draftWeddingId = '507f1f77bcf86cd799439022';
    const expiredWeddingId = '507f1f77bcf86cd799439033';

    mockWeddings.set(readyWeddingId, {
      _id: readyWeddingId,
      groomName: 'Bilal',
      groomFatherName: 'Farooq Ahmad',
      brideName: 'Zainab',
      brideFatherName: 'Tariq Mahmood',
      language: 'en',
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: false,
      inviteLinkVersion: 1,
      inviteTokenHash: null,
      events: [
        {
          type: 'barat',
          startsAt: new Date('2026-12-25T18:00:00+05:00'),
          venueName: 'PC Hotel Lahore',
          venueAddress: 'Canal Bank Road, Lahore',
          venueImageId: '607f1f77bcf86cd799439099',
          mapUrl: 'https://maps.google.com/?q=PC+Lahore',
        },
      ],
      schedule: [
        { title: 'Dinner', time: '21:00' },
        { title: 'Nikah', time: '18:00' },
      ],
    });

    mockWeddings.set(draftWeddingId, {
      _id: draftWeddingId,
      groomName: 'Usman',
      groomFatherName: 'Aslam',
      brideName: 'Fatima',
      brideFatherName: 'Rashid',
      language: 'ur',
      designSlug: 'sea-breeze',
      status: 'draft',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: false,
      inviteLinkVersion: 1,
      inviteTokenHash: null,
      events: [],
    });

    mockWeddings.set(expiredWeddingId, {
      _id: expiredWeddingId,
      groomName: 'Ali',
      groomFatherName: 'Hassan',
      brideName: 'Maryam',
      brideFatherName: 'Ibrahim',
      language: 'en',
      designSlug: 'shahi-darbar',
      status: 'ready',
      expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // Expired yesterday
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(expiredWeddingId, 1)),
      events: [],
    });

    // ------------------------------------------------------------------
    // Test 3: Unauthenticated admin invite endpoints return 401
    // ------------------------------------------------------------------
    console.log('\n--- Test 3: Unauthenticated Admin Endpoints Return 401 ---');
    const resNoAuth1 = await fetch(`${baseUrl}/api/admin/weddings/${readyWeddingId}/invite-link`);
    assert(resNoAuth1.status === 401, 'GET invite-link returns 401 without auth cookie');

    const resNoAuth2 = await fetch(`${baseUrl}/api/admin/weddings/${readyWeddingId}/invite-link`, {
      method: 'POST',
    });
    assert(resNoAuth2.status === 401, 'POST invite-link returns 401 without auth cookie');

    // ------------------------------------------------------------------
    // Test 4: Draft wedding cannot generate invite link (returns 400)
    // ------------------------------------------------------------------
    console.log('\n--- Test 4: Draft Wedding Rejection ---');
    const resDraftLink = await fetch(`${baseUrl}/api/admin/weddings/${draftWeddingId}/invite-link`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    const draftData = await resDraftLink.json();
    assert(resDraftLink.status === 400, 'Draft wedding returns HTTP 400 when creating invite link');
    assert(draftData.error === 'NotReady', 'Returns error code NotReady for draft wedding');

    // ------------------------------------------------------------------
    // Test 5: Create and Get Invite Link for Ready Wedding
    // ------------------------------------------------------------------
    console.log('\n--- Test 5: Create & Get Invite Link ---');
    const resCreate = await fetch(`${baseUrl}/api/admin/weddings/${readyWeddingId}/invite-link`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    const createBody = await resCreate.json();

    assert(resCreate.status === 200, 'POST /invite-link returns 200 for ready wedding');
    assert(createBody.enabled === true, 'Response indicates link is enabled');
    assert(createBody.ready === true, 'Response indicates wedding is ready');
    assert(typeof createBody.url === 'string' && createBody.url.includes('/i/'), 'Returns valid URL containing /i/');

    // Extracted token from URL
    const token = createBody.url.split('/i/')[1];
    assert(isWellFormedToken(token), 'Extracted token from generated URL is well-formed');

    // Get link again returns identical URL
    const resGet = await fetch(`${baseUrl}/api/admin/weddings/${readyWeddingId}/invite-link`, {
      headers: { Cookie: adminCookie },
    });
    const getBody = await resGet.json();
    assert(getBody.url === createBody.url, 'GET /invite-link returns exact same URL as POST');

    // ------------------------------------------------------------------
    // Test 6: Public Invitation Access Success & Privacy Checks
    // ------------------------------------------------------------------
    console.log('\n--- Test 6: Public Invitation Fetch & Privacy Checks ---');
    const resPublic = await fetch(`${baseUrl}/api/public/invitations/${token}`);
    const publicBody = await resPublic.json();

    assert(resPublic.status === 200, 'GET /api/public/invitations/:token returns 200 for active link');
    assert(resPublic.headers.get('cache-control') === 'no-store', 'Response header contains Cache-Control: no-store');
    assert(
      resPublic.headers.get('x-robots-tag') === 'noindex, nofollow',
      'Response header contains X-Robots-Tag: noindex, nofollow'
    );
    assert(publicBody.events?.[0]?.venueAddress === 'Canal Bank Road, Lahore', 'Public payload returns venueAddress');
    assert(Array.isArray(publicBody.schedule) && publicBody.schedule.length === 2, 'Public payload returns schedule array');
    assert(publicBody.schedule?.[0]?.title === 'Nikah' && publicBody.schedule?.[0]?.time === '18:00', 'Schedule item 1 is sorted (18:00 Nikah)');
    assert(publicBody.schedule?.[1]?.title === 'Dinner' && publicBody.schedule?.[1]?.time === '21:00', 'Schedule item 2 is sorted (21:00 Dinner)');

    // Assert NO private fields present
    assert(publicBody._id === undefined, 'Public payload DOES NOT contain _id');
    assert(publicBody.id === undefined, 'Public payload DOES NOT contain id');
    assert(publicBody.ownerId === undefined, 'Public payload DOES NOT contain ownerId');
    assert(publicBody.inviteTokenHash === undefined, 'Public payload DOES NOT contain inviteTokenHash');
    assert(publicBody.inviteLinkEnabled === undefined, 'Public payload DOES NOT contain inviteLinkEnabled');
    assert(publicBody.expiresAt === undefined, 'Public payload DOES NOT contain expiresAt');
    assert(publicBody.createdAt === undefined, 'Public payload DOES NOT contain createdAt');

    const rawPublicText = JSON.stringify(publicBody);
    assert(!rawPublicText.includes('admin@shaadilink.pk'), 'Response text DOES NOT leak owner email');
    assert(!rawPublicText.includes(token), 'Response text DOES NOT contain token string');

    // ------------------------------------------------------------------
    // Test 7: Unknown, Malformed & Injection Tokens Return 404
    // ------------------------------------------------------------------
    console.log('\n--- Test 7: Unknown & Invalid Tokens Return 404 ---');
    const res404Short = await fetch(`${baseUrl}/api/public/invitations/invalid-token`);
    const data404Short = await res404Short.json();
    assert(res404Short.status === 404, 'Malformed token returns 404');
    assert(data404Short.error === 'NotFound', 'Malformed token error is NotFound');
    assert(data404Short.message === 'This invitation link is not valid.', 'Returns exact polite 404 message');

    const fakeToken = buildInviteToken('507f1f77bcf86cd799439099', 1);
    const res404Unknown = await fetch(`${baseUrl}/api/public/invitations/${fakeToken}`);
    const data404Unknown = await res404Unknown.json();
    assert(res404Unknown.status === 404, 'Unknown token returns 404');
    assert(data404Unknown.message === 'This invitation link is not valid.', 'Identical 404 body for unknown token');

    // ------------------------------------------------------------------
    // Test 8: Expired & Revoked Links Return 410
    // ------------------------------------------------------------------
    console.log('\n--- Test 8: Expired & Revoked Links Return 410 ---');
    // Expired link test
    const expiredToken = buildInviteToken(expiredWeddingId, 1);
    const resExpired = await fetch(`${baseUrl}/api/public/invitations/${expiredToken}`);
    const dataExpired = await resExpired.json();
    assert(resExpired.status === 410, 'Expired invitation returns HTTP 410');
    assert(dataExpired.error === 'LinkUnavailable', 'Expired invitation error is LinkUnavailable');

    // Revoke link
    const resRevoke = await fetch(`${baseUrl}/api/admin/weddings/${readyWeddingId}/invite-link/revoke`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    assert(resRevoke.status === 200, 'POST /revoke returns 200');

    const resRevokedFetch = await fetch(`${baseUrl}/api/public/invitations/${token}`);
    const dataRevokedFetch = await resRevokedFetch.json();
    assert(resRevokedFetch.status === 410, 'Revoked invitation returns HTTP 410');
    assert(dataRevokedFetch.error === 'LinkUnavailable', 'Revoked invitation error is LinkUnavailable');

    // ------------------------------------------------------------------
    // Test 9: Regenerate Link Invalidates Old & Creates New Working Link
    // ------------------------------------------------------------------
    console.log('\n--- Test 9: Regenerate Link ---');
    const resRegen = await fetch(`${baseUrl}/api/admin/weddings/${readyWeddingId}/invite-link/regenerate`, {
      method: 'POST',
      headers: { Cookie: adminCookie },
    });
    const regenBody = await resRegen.json();
    assert(resRegen.status === 200, 'POST /regenerate returns 200');

    const newToken = regenBody.url.split('/i/')[1];
    assert(newToken !== token, 'Regenerated link has a different token');

    // Old token returns 404 now (because database hash was updated to new token)
    const resOldTokenAfterRegen = await fetch(`${baseUrl}/api/public/invitations/${token}`);
    assert(resOldTokenAfterRegen.status === 404, 'Old token returns 404 after regeneration');

    // New token returns 200
    const resNewTokenFetch = await fetch(`${baseUrl}/api/public/invitations/${newToken}`);
    assert(resNewTokenFetch.status === 200, 'New token returns 200 after regeneration');

    // ------------------------------------------------------------------
    // Test 10: Missing INVITE_LINK_SECRET returns 503 for invite routes
    // ------------------------------------------------------------------
    console.log('\n--- Test 10: Missing Secret Returns 503 InviteLinkNotConfigured ---');
    const originalSecret = process.env.INVITE_LINK_SECRET;
    delete process.env.INVITE_LINK_SECRET;

    const resNoSecretPublic = await fetch(`${baseUrl}/api/public/invitations/${newToken}`);
    const dataNoSecretPublic = await resNoSecretPublic.json();
    assert(resNoSecretPublic.status === 503, 'Public invite route returns 503 when INVITE_LINK_SECRET is missing');
    assert(dataNoSecretPublic.error === 'InviteLinkNotConfigured', 'Returns InviteLinkNotConfigured error code');

    const resHealth = await fetch(`${baseUrl}/api/health`);
    assert(resHealth.status === 200, '/api/health keeps returning 200 even when INVITE_LINK_SECRET is missing');

    // Restore secret
    process.env.INVITE_LINK_SECRET = originalSecret;

    // ------------------------------------------------------------------
    // Test 11: Schedule Validation Rejects Invalid Time / Empty Title
    // ------------------------------------------------------------------
    console.log('\n--- Test 11: Schedule Validation ---');
    const invalidScheduleRes = await fetch(`${baseUrl}/api/admin/weddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        groomName: 'TestGroom',
        groomFatherName: 'TestGFather',
        brideName: 'TestBride',
        brideFatherName: 'TestBFather',
        language: 'en',
        designSlug: 'emerald-royale',
        events: [],
        schedule: [{ title: 'InvalidTime', time: '25:00' }],
      }),
    });
    const invalidScheduleData = await invalidScheduleRes.json();
    assert(invalidScheduleRes.status === 400, 'Invalid schedule time format (25:00) is rejected with 400');
    assert(invalidScheduleData.error === 'ValidationError', 'Returns ValidationError for bad schedule time');

    // Clean up server
    server.close();
  } catch (error: any) {
    console.error('[ERROR] Unexpected failure in test execution:', error.message || error);
    failed++;
  }

  console.log(`\n=== Test Results: ${passed} Passed, ${failed} Failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
