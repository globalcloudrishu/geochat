import { connectDB } from '../lib/db';
import { UserModel, type IUser } from '../models/User';
import { SESSION_COOKIE_NAME, verifySessionToken } from '../auth/jwt';

export function parseCookies(cookieHeader: string | null | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      result[key] = decodeURIComponent(val);
    }
  }
  return result;
}

export async function authenticateRequest(req: Request): Promise<IUser | null> {
  const authHeader = req.headers.get('authorization');
  let token: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.get('cookie'));
    token = cookies[SESSION_COOKIE_NAME];
  }

  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  await connectDB();
  const user = await UserModel.findById(payload.userId);
  if (!user || !user.isVerified) return null;
  return user;
}
