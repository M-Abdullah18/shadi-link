/**
 * Test suite for Step 6: Couple Background Music (MP3)
 * Runs offline with stubbed Mongoose database operations.
 */

import http from 'http';
import mongoose from 'mongoose';
import {
  buildInviteToken,
  buildHostToken,
  hashInviteToken,
} from '../server/invite.js';
import { WeddingModel } from '../server/models/wedding.js';
import { GuestModel } from '../server/models/guest.js';
import { RsvpModel } from '../server/models/rsvp.js';
import { AudioModel } from '../server/models/audio.js';
import { ImageModel } from '../server/models/image.js';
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

function makeId3Mp3(size: number): Buffer {
  const buf = Buffer.alloc(size, 0x55);
  buf[0] = 0x49; // 'I'
  buf[1] = 0x44; // 'D'
  buf[2] = 0x33; // '3'
  return buf;
}

function makeFrameSyncMp3(size: number): Buffer {
  const buf = Buffer.alloc(size, 0xaa);
  buf[0] = 0xff;
  buf[1] = 0xfb; // 111 11 01 1 -> MPEG1 Layer III
  return buf;
}

async function runTests() {
  console.log('\n=== Running ShaadiLink Step 6 Background Music (MP3) Tests ===\n');

  try {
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
    const mockAudios = new Map<string, any>();

    (WeddingModel as any).findById = (id: any) => {
      const w = mockWeddings.get(String(id)) || null;
      return Promise.resolve(w);
    };

    (WeddingModel as any).findOne = (query: any) => {
      for (const w of mockWeddings.values()) {
        if (matchesQuery(w, query)) {
          return { lean: () => Promise.resolve(w) };
        }
      }
      return { lean: () => Promise.resolve(null) };
    };

    (WeddingModel as any).findByIdAndUpdate = async (id: any, update: any) => {
      const w = mockWeddings.get(String(id));
      if (!w) return null;
      Object.assign(w, update.$set || {});
      return w;
    };

    (WeddingModel as any).findByIdAndDelete = async (id: any) => {
      const w = mockWeddings.get(String(id)) || null;
      mockWeddings.delete(String(id));
      return w;
    };

    (AudioModel as any).create = async (doc: any) => {
      const idStr = String(doc._id || new mongoose.Types.ObjectId());
      const now = new Date();
      const record = {
        ...doc,
        _id: idStr,
        createdAt: now,
      };
      mockAudios.set(idStr, record);
      return record;
    };

    (AudioModel as any).findById = (id: any) => {
      const a = mockAudios.get(String(id)) || null;
      return {
        lean: () => Promise.resolve(a),
      };
    };

    (AudioModel as any).findOne = (query: any) => {
      for (const a of mockAudios.values()) {
        if (matchesQuery(a, query)) {
          return {
            select: () => ({
              lean: () => Promise.resolve(a),
            }),
          };
        }
      }
      return {
        select: () => ({
          lean: () => Promise.resolve(null),
        }),
      };
    };

    (AudioModel as any).findOneAndDelete = async (query: any) => {
      for (const [id, a] of mockAudios.entries()) {
        if (matchesQuery(a, query)) {
          mockAudios.delete(id);
          return a;
        }
      }
      return null;
    };

    (AudioModel as any).deleteMany = async (query: any) => {
      let deletedCount = 0;
      for (const [id, a] of mockAudios.entries()) {
        if (matchesQuery(a, query)) {
          mockAudios.delete(id);
          deletedCount++;
        }
      }
      return { deletedCount };
    };

    (GuestModel as any).find = () => ({
      sort: () => ({ lean: () => Promise.resolve([]) }),
    });
    (GuestModel as any).findOne = () => {
      const p = Promise.resolve(null);
      (p as any).lean = () => Promise.resolve(null);
      return p;
    };
    (RsvpModel as any).find = () => ({
      sort: () => ({ lean: () => Promise.resolve([]) }),
    });
    (ImageModel as any).deleteMany = async () => ({ deletedCount: 0 });

    // Seed weddings
    const weddingAId = '507f1f77bcf86cd799439011';
    const weddingBId = '507f1f77bcf86cd799439022';
    const expiredWeddingId = '507f1f77bcf86cd799439033';
    const revokedWeddingId = '507f1f77bcf86cd799439044';

    const hostTokA = buildHostToken(weddingAId, 1);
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
      hostLinkEnabled: true,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(hostTokA),
      musicId: null,
      events: [],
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
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(weddingBId, 1)),
      hostLinkEnabled: true,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(hostTokB),
      musicId: null,
      events: [],
      schedule: [],
    });

    const expiredHostTok = buildHostToken(expiredWeddingId, 1);
    mockWeddings.set(expiredWeddingId, {
      _id: expiredWeddingId,
      groomName: 'Expired',
      groomFatherName: 'F',
      brideName: 'Bride',
      brideFatherName: 'BF',
      language: 'en',
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() - 9 * 24 * 60 * 60 * 1000), // past 7-day grace
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(expiredWeddingId, 1)),
      hostLinkEnabled: true,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(expiredHostTok),
      musicId: null,
      events: [],
      schedule: [],
    });

    const revokedHostTok = buildHostToken(revokedWeddingId, 1);
    mockWeddings.set(revokedWeddingId, {
      _id: revokedWeddingId,
      groomName: 'Revoked',
      groomFatherName: 'F',
      brideName: 'Bride',
      brideFatherName: 'BF',
      language: 'en',
      designSlug: 'emerald-royale',
      status: 'ready',
      expiresAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
      ownerId: 'admin@shaadilink.pk',
      inviteLinkEnabled: true,
      inviteLinkVersion: 1,
      inviteTokenHash: hashInviteToken(buildInviteToken(revokedWeddingId, 1)),
      hostLinkEnabled: false,
      hostLinkVersion: 1,
      hostTokenHash: hashInviteToken(revokedHostTok),
      musicId: null,
      events: [],
      schedule: [],
    });

    // ------------------------------------------------------------------
    // Test 1: Auth, Wrong Token (404), Expired & Revoked (410)
    // ------------------------------------------------------------------
    console.log('--- Test 1: Host Auth, Expiry & Revoke ---');
    const validSample = makeId3Mp3(2048);

    const wrongPut = await fetch(`${baseUrl}/api/host/not-a-valid-token/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(validSample),
    });
    assert(wrongPut.status === 404, 'PUT /music returns 404 for wrong host token');

    const wrongDel = await fetch(`${baseUrl}/api/host/not-a-valid-token/music`, {
      method: 'DELETE',
    });
    assert(wrongDel.status === 404, 'DELETE /music returns 404 for wrong host token');

    const expiredPut = await fetch(`${baseUrl}/api/host/${expiredHostTok}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(validSample),
    });
    assert(expiredPut.status === 410, 'PUT /music returns 410 after expiry');

    const expiredDel = await fetch(`${baseUrl}/api/host/${expiredHostTok}/music`, {
      method: 'DELETE',
    });
    assert(expiredDel.status === 410, 'DELETE /music returns 410 after expiry');

    const revokedPut = await fetch(`${baseUrl}/api/host/${revokedHostTok}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(validSample),
    });
    assert(revokedPut.status === 410, 'PUT /music returns 410 when revoked');

    const revokedDel = await fetch(`${baseUrl}/api/host/${revokedHostTok}/music`, {
      method: 'DELETE',
    });
    assert(revokedDel.status === 410, 'DELETE /music returns 410 when revoked');

    // ------------------------------------------------------------------
    // Test 2: Size, Empty, Oversized (413), and Magic Byte Validation
    // ------------------------------------------------------------------
    console.log('\n--- Test 2: Payload Size & Magic Byte Validation ---');
    const emptyPut = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(0),
    });
    assert(emptyPut.status === 400, 'Rejects empty body with 400');

    const tinyPut = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(makeId3Mp3(500)),
    });
    assert(tinyPut.status === 400, 'Rejects body under 1 KB with 400');

    const over4MbBuf = makeId3Mp3(4 * 1024 * 1024 + 10);
    const bigPut = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(over4MbBuf),
    });
    const bigBody = await bigPut.json();
    assert(
      bigPut.status === 413 && bigBody.error === 'PayloadTooLarge',
      `Rejects body over 4 MB with 413 PayloadTooLarge (got ${bigPut.status})`
    );

    const fakePngBuf = Buffer.alloc(2048, 0x00);
    fakePngBuf[0] = 0x89;
    fakePngBuf[1] = 0x50;
    fakePngBuf[2] = 0x4e;
    fakePngBuf[3] = 0x47;
    const fakePut = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(fakePngBuf),
    });
    const fakeBody = await fakePut.json();
    assert(
      fakePut.status === 400 && fakeBody.error === 'UnsupportedMediaType',
      'Rejects fake PNG bytes even with Content-Type audio/mpeg'
    );

    const badSyncReservedVersion = Buffer.alloc(2048, 0x00);
    badSyncReservedVersion[0] = 0xff;
    badSyncReservedVersion[1] = 0xeb; // bits: 111 01 01 1 -> version 01 (reserved)
    const badSyncRes = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: new Uint8Array(badSyncReservedVersion),
    });
    assert(badSyncRes.status === 400, 'Rejects invalid MPEG frame sync with reserved version bits 01');

    // ------------------------------------------------------------------
    // Test 3: Upload Valid MP3 (ID3 & Frame Sync), Replacement & Host GET
    // ------------------------------------------------------------------
    console.log('\n--- Test 3: Valid MP3 Upload, Replacement, Filename Sanitization & Host GET ---');
    const hostABefore = await (await fetch(`${baseUrl}/api/host/${hostTokA}`)).json();
    assert(hostABefore.music === null, 'GET /api/host/:token returns music: null initially');

    const id3Buffer = makeId3Mp3(2048);
    const putId3Res = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-File-Name': encodeURIComponent('../path/my\x07 wedding song.mp3'),
      },
      body: new Uint8Array(id3Buffer),
    });
    const putId3Body = await putId3Res.json();
    assert(putId3Res.status === 200 && Boolean(putId3Body.music?.url), 'Accepts valid ID3 MP3');
    assert(
      putId3Body.music.name === '..pathmy wedding song.mp3',
      `Sanitizes X-File-Name path separators & control chars (got "${putId3Body.music.name}")`
    );
    const firstAudioId = putId3Body.music.url.split('/api/audio/')[1];
    assert(mockAudios.has(firstAudioId), 'Audio document stored in AudioModel');

    // Replace with raw frame-sync MP3
    const frameBuffer = makeFrameSyncMp3(3072);
    const putFrameRes = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'audio/mp3',
      },
      body: new Uint8Array(frameBuffer),
    });
    const putFrameBody = await putFrameRes.json();
    assert(putFrameRes.status === 200, 'Accepts valid raw frame-sync MP3');
    assert(putFrameBody.music.name === 'music.mp3', 'Falls back to "music.mp3" when X-File-Name missing');
    const secondAudioId = putFrameBody.music.url.split('/api/audio/')[1];
    assert(
      !mockAudios.has(firstAudioId) && mockAudios.has(secondAudioId),
      'Replacing MP3 deletes previous Audio document'
    );

    const hostAAfter = await (await fetch(`${baseUrl}/api/host/${hostTokA}`)).json();
    assert(
      hostAAfter.music?.url === `/api/audio/${secondAudioId}` && hostAAfter.music?.size === 3072,
      'GET /api/host/:token returns music metadata'
    );

    // ------------------------------------------------------------------
    // Test 4: Wedding Isolation
    // ------------------------------------------------------------------
    console.log('\n--- Test 4: Wedding Isolation ---');
    const hostBAfterUpload = await (await fetch(`${baseUrl}/api/host/${hostTokB}`)).json();
    assert(hostBAfterUpload.music === null, 'Wedding B sees no music from Wedding A');

    const delB = await fetch(`${baseUrl}/api/host/${hostTokB}/music`, { method: 'DELETE' });
    assert(delB.status === 200, 'Wedding B DELETE /music returns 200 (safe when empty)');
    assert(mockAudios.has(secondAudioId), 'Wedding B cannot affect Wedding A music');

    // ------------------------------------------------------------------
    // Test 5: Public Audio Streaming (GET, HEAD, Range, 404, 410)
    // ------------------------------------------------------------------
    console.log('\n--- Test 5: Public Audio Route GET/HEAD & Byte Range Support ---');
    const fullGet = await fetch(`${baseUrl}/api/audio/${secondAudioId}`);
    const fullBytes = Buffer.from(await fullGet.arrayBuffer());
    assert(
      fullGet.status === 200 &&
        fullGet.headers.get('accept-ranges') === 'bytes' &&
        fullGet.headers.get('content-type') === 'audio/mpeg' &&
        fullGet.headers.get('x-content-type-options') === 'nosniff' &&
        fullGet.headers.get('cache-control') === 'public, max-age=3600' &&
        fullBytes.equals(frameBuffer),
      'GET /api/audio/:id returns 200 with full bytes and required headers'
    );

    const headRes = await fetch(`${baseUrl}/api/audio/${secondAudioId}`, { method: 'HEAD' });
    const headBytes = Buffer.from(await headRes.arrayBuffer());
    assert(
      headRes.status === 200 &&
        headRes.headers.get('accept-ranges') === 'bytes' &&
        headRes.headers.get('content-length') === String(frameBuffer.length) &&
        headBytes.length === 0,
      'HEAD /api/audio/:id returns 200 with Content-Length and empty body'
    );

    const rangeStartEnd = await fetch(`${baseUrl}/api/audio/${secondAudioId}`, {
      headers: { Range: 'bytes=0-99' },
    });
    const rangeStartEndBuf = Buffer.from(await rangeStartEnd.arrayBuffer());
    assert(
      rangeStartEnd.status === 206 &&
        rangeStartEnd.headers.get('content-range') === `bytes 0-99/${frameBuffer.length}` &&
        rangeStartEndBuf.length === 100 &&
        rangeStartEndBuf.equals(frameBuffer.subarray(0, 100)),
      'Range "bytes=0-99" returns 206 with right Content-Range & bytes'
    );

    const rangeSuffix = await fetch(`${baseUrl}/api/audio/${secondAudioId}`, {
      headers: { Range: 'bytes=-50' },
    });
    const rangeSuffixBuf = Buffer.from(await rangeSuffix.arrayBuffer());
    assert(
      rangeSuffix.status === 206 &&
        rangeSuffix.headers.get('content-range') ===
          `bytes ${frameBuffer.length - 50}-${frameBuffer.length - 1}/${frameBuffer.length}` &&
        rangeSuffixBuf.length === 50 &&
        rangeSuffixBuf.equals(frameBuffer.subarray(frameBuffer.length - 50)),
      'Range "bytes=-50" returns 206 with right Content-Range & bytes'
    );

    const multiRange = await fetch(`${baseUrl}/api/audio/${secondAudioId}`, {
      headers: { Range: 'bytes=0-10, 20-30' },
    });
    assert(multiRange.status === 200, 'Multi-range request falls back to 200');

    const badRange = await fetch(`${baseUrl}/api/audio/${secondAudioId}`, {
      headers: { Range: 'bytes=99999-100000' },
    });
    assert(
      badRange.status === 416 &&
        badRange.headers.get('content-range') === `bytes */${frameBuffer.length}`,
      'Out-of-range request returns 416 with Content-Range: bytes */size'
    );

    const malformedIdAudio = await fetch(`${baseUrl}/api/audio/invalid-id`);
    assert(malformedIdAudio.status === 404, 'Malformed audio ID returns 404');

    const unknownIdAudio = await fetch(`${baseUrl}/api/audio/507f1f77bcf86cd799439099`);
    assert(unknownIdAudio.status === 404, 'Unknown audio ID returns 404');

    // ------------------------------------------------------------------
    // Test 6: Public Invitation Response Whitelist (musicUrl only)
    // ------------------------------------------------------------------
    console.log('\n--- Test 6: Public Invitation Whitelist ---');
    const pubInvRes = await fetch(`${baseUrl}/api/public/invitations/${inviteTokA}`);
    const pubInv = await pubInvRes.json();
    assert(
      pubInvRes.status === 200 && pubInv.musicUrl === `/api/audio/${secondAudioId}`,
      'Public invitation response contains musicUrl'
    );
    assert(
      pubInv.music === undefined &&
        pubInv.musicId === undefined &&
        pubInv.originalName === undefined &&
        pubInv.size === undefined &&
        !JSON.stringify(pubInv).includes('music.mp3'),
      'Public invitation response leaks no file name, size, musicId, or hash'
    );

    // Verify 410 after owning wedding expires
    mockWeddings.get(weddingAId).expiresAt = new Date(Date.now() - 1000);
    const expiredAudioRes = await fetch(`${baseUrl}/api/audio/${secondAudioId}`);
    assert(expiredAudioRes.status === 410, 'GET /api/audio/:id returns 410 after wedding expiresAt passes');

    // Restore expiresAt for delete & cascade checks
    mockWeddings.get(weddingAId).expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // ------------------------------------------------------------------
    // Test 7: DELETE /music Idempotency & Admin Delete Cascade
    // ------------------------------------------------------------------
    console.log('\n--- Test 7: DELETE /music Idempotency & Admin Wedding Delete Cascade ---');
    const delA1 = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, { method: 'DELETE' });
    const delA2 = await fetch(`${baseUrl}/api/host/${hostTokA}/music`, { method: 'DELETE' });
    assert(delA1.status === 200 && delA2.status === 200, 'DELETE /music succeeds and is idempotent');
    assert(!mockAudios.has(secondAudioId) && mockWeddings.get(weddingAId).musicId === null, 'Audio removed and musicId cleared');

    const pubInvAfterDel = await (await fetch(`${baseUrl}/api/public/invitations/${inviteTokA}`)).json();
    assert(pubInvAfterDel.musicUrl === null, 'Public invitation musicUrl becomes null after removal');

    // Re-upload audio on wedding B (test long filename truncation + malformed URI safety) and test admin DELETE cascade
    const longName = `${'a'.repeat(95)}.mp3`;
    const putBRes = await fetch(`${baseUrl}/api/host/${hostTokB}/music`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mpeg', 'X-File-Name': `${longName}%ZZ` },
      body: new Uint8Array(makeId3Mp3(2048)),
    });
    const putBBody = await putBRes.json();
    const audioBId = putBBody.music.url.split('/api/audio/')[1];
    assert(
      putBRes.status === 200 && mockAudios.has(audioBId) && putBBody.music.name.length === 80,
      'Uploaded audio for Wedding B with 80-char filename truncation & safe malformed URI handling'
    );

    const adminDelB = await fetch(`${baseUrl}/api/admin/weddings/${weddingBId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert(adminDelB.status === 200 && !mockAudios.has(audioBId), 'Deleting wedding cascades to delete its Audio document');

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
