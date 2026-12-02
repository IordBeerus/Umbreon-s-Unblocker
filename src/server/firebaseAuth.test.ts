import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authorizeFirebasePayload,
  extractBearerToken,
  verifyFirebaseOwnerRequest,
} from './firebaseAuth';

test('extractBearerToken extracts Bearer JWT cleanly', () => {
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('bearer   tok123  '), 'tok123');
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('Basic xyz'), null);
});

test('authorizeFirebasePayload permits only verified owner email', () => {
  const valid = authorizeFirebasePayload({
    sub: 'owner-uid-1',
    email: 'lordbeeruswastaken@gmail.com',
    email_verified: true,
  });
  assert.deepEqual(valid, {
    ok: true,
    uid: 'owner-uid-1',
    email: 'lordbeeruswastaken@gmail.com',
  });

  const spoofedUnverified = authorizeFirebasePayload({
    sub: 'owner-uid-1',
    email: 'lordbeeruswastaken@gmail.com',
    email_verified: false,
  });
  assert.equal(spoofedUnverified.ok, false);
  if (!spoofedUnverified.ok) assert.equal(spoofedUnverified.status, 403);

  const otherUser = authorizeFirebasePayload({
    sub: 'user-2',
    email: 'random.player@gmail.com',
    email_verified: true,
  });
  assert.equal(otherUser.ok, false);
  if (!otherUser.ok) assert.equal(otherUser.status, 403);
});

test('verifyFirebaseOwnerRequest rejects missing or malformed tokens', async () => {
  const missing = await verifyFirebaseOwnerRequest(undefined, 'funky-team-6lsxp');
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 401);

  const malformed = await verifyFirebaseOwnerRequest('Bearer invalid.jwt.token', 'funky-team-6lsxp');
  assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.equal(malformed.status, 401);
});
