import fs from 'node:fs';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { isOwnerAccount } from '../constants/owner';

const FIREBASE_JWKS_URL = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
);

const firebaseJwks = createRemoteJWKSet(FIREBASE_JWKS_URL);

export interface OwnerAuthResult {
  ok: true;
  uid: string;
  email: string;
}

export interface OwnerAuthFailure {
  ok: false;
  status: 401 | 403;
  error: string;
}

export function loadFirebaseProjectId(
  configPath = path.resolve(process.cwd(), 'firebase-applet-config.json')
): string | null {
  try {
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return typeof parsed.projectId === 'string' && parsed.projectId.trim()
      ? parsed.projectId.trim()
      : null;
  } catch {
    return null;
  }
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token || null;
}

export function authorizeFirebasePayload(
  payload: JWTPayload & { email?: unknown; email_verified?: unknown }
): OwnerAuthResult | OwnerAuthFailure {
  const uid = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  const emailVerified = payload.email_verified === true;

  if (!uid) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid authentication token.',
    };
  }

  if (!isOwnerAccount(email, emailVerified)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the site owner can upload or delete games.',
    };
  }

  return { ok: true, uid, email };
}

export async function verifyFirebaseOwnerRequest(
  authorizationHeader: string | undefined,
  projectId = loadFirebaseProjectId()
): Promise<OwnerAuthResult | OwnerAuthFailure> {
  const token = extractBearerToken(authorizationHeader);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Owner sign-in is required to upload or delete games.',
    };
  }

  if (!projectId) {
    return {
      ok: false,
      status: 403,
      error: 'Owner authentication is not configured on this server.',
    };
  }

  try {
    const { payload } = await jwtVerify(token, firebaseJwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });

    return authorizeFirebasePayload(
      payload as JWTPayload & { email?: unknown; email_verified?: unknown }
    );
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Authentication session expired or invalid. Please sign in again.',
    };
  }
}
