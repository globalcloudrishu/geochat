import { NextResponse } from 'next/server';
import { authenticateRequest } from '@server/middleware/auth';
import { serializeSelfUser } from '@server/services/userSerializer';
import { signSessionToken } from '@server/auth/jwt';
import { presenceStore } from '@server/services/presence';

export async function GET(req: Request) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const isOnline = await presenceStore.isOnline(user._id.toString());
  return NextResponse.json({ user: serializeSelfUser(user, isOnline) });
}

export async function POST(req: Request) {
  // Issues a short-lived socket authentication token for Socket.IO connections
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const socketToken = await signSessionToken(
    {
      userId: user._id.toString(),
      phoneNumber: user.phoneNumber,
      purpose: 'socket',
    },
    '2h'
  );
  return NextResponse.json({ socketToken });
}
