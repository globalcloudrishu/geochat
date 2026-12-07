import { NextResponse } from 'next/server';
import { authenticateRequest } from '@server/middleware/auth';
import { env } from '@server/lib/env';
import type { IceServerConfig } from '@shared/types';

export async function GET(req: Request) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const iceServers: IceServerConfig[] = [];
  if (env.STUN_URLS.length > 0) {
    iceServers.push({ urls: env.STUN_URLS });
  }
  if (env.TURN_URLS.length > 0) {
    iceServers.push({
      urls: env.TURN_URLS,
      ...(env.TURN_USERNAME ? { username: env.TURN_USERNAME } : {}),
      ...(env.TURN_CREDENTIAL ? { credential: env.TURN_CREDENTIAL } : {}),
    });
  }

  return NextResponse.json({ iceServers });
}
