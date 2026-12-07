import { SignJWT, jwtVerify } from 'jose';
import { assertJwtSecret, env } from '../lib/env';

export const SESSION_COOKIE_NAME = 'cadence_session';

export interface SessionPayload {
  userId: string;
  phoneNumber: string;
  purpose?: 'session' | 'registration' | 'socket';
}

export async function signSessionToken(
  payload: SessionPayload,
  expiresIn: string = env.JWT_EXPIRES_IN || '7d'
): Promise<string> {
  const secret = assertJwtSecret();
  return new SignJWT({
    phoneNumber: payload.phoneNumber,
    purpose: payload.purpose || 'session',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

export async function signRegistrationToken(phoneNumber: string, countryCode: string): Promise<string> {
  const secret = assertJwtSecret();
  return new SignJWT({
    phoneNumber,
    countryCode,
    purpose: 'registration',
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(phoneNumber)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(secret);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const secret = assertJwtSecret();
    const { payload } = await jwtVerify(token, secret);
    if (!payload.sub || typeof payload.phoneNumber !== 'string') {
      return null;
    }
    const purpose = (payload.purpose as SessionPayload['purpose']) || 'session';
    if (purpose !== 'session' && purpose !== 'socket') {
      return null;
    }
    return {
      userId: payload.sub,
      phoneNumber: payload.phoneNumber,
      purpose,
    };
  } catch {
    return null;
  }
}

export async function verifyRegistrationToken(
  token: string
): Promise<{ phoneNumber: string; countryCode: string } | null> {
  try {
    const secret = assertJwtSecret();
    const { payload } = await jwtVerify(token, secret);
    if (
      payload.purpose !== 'registration' ||
      typeof payload.phoneNumber !== 'string' ||
      typeof payload.countryCode !== 'string'
    ) {
      return null;
    }
    return {
      phoneNumber: payload.phoneNumber,
      countryCode: payload.countryCode,
    };
  } catch {
    return null;
  }
}
