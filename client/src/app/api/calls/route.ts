import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@server/middleware/auth';
import { CallModel } from '@server/models/Call';
import { UserModel, type IUser } from '@server/models/User';
import { ensureConversationMember, getContactLookupForViewer } from '@server/services/conversationService';
import { serializePublicUser } from '@server/services/userSerializer';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const CreateGroupCallSchema = z.object({
  conversationId: z.string().min(1),
  callType: z.enum(['audio', 'video']).default('video'),
});

export async function GET(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const limit = Math.min(LIMITS.PAGE_SIZE_CALLS, Math.max(1, Number(url.searchParams.get('limit') || 40)));

  const calls = await CallModel.find({ participants: viewer._id })
    .sort({ startedAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const userIds = new Set<string>();
  for (const c of calls) {
    userIds.add(c.callerId.toString());
    for (const p of c.participants) userIds.add(p.toString());
  }

  const [users, contactMap, onlineIds] = await Promise.all([
    UserModel.find({ _id: { $in: Array.from(userIds) } }),
    getContactLookupForViewer(viewer._id.toString()),
    presenceStore.getOnlineUserIds(Array.from(userIds)),
  ]);

  const userMap = new Map<string, IUser>();
  for (const u of users) userMap.set(u._id.toString(), u);

  const serializeMember = (uid: string) => {
    const u = userMap.get(uid);
    if (!u) return null;
    const contact = contactMap.get(uid);
    const pub = serializePublicUser(u, {
      viewerHasContact: Boolean(contact),
      includePhone: Boolean(contact),
      isOnline: onlineIds.has(uid),
      isBlocked: Boolean(contact?.isBlocked),
    });
    if (contact?.customName) pub.fullName = contact.customName;
    return pub;
  };

  const dtos = calls.map((c) => ({
    id: c._id.toString(),
    callerId: c.callerId.toString(),
    caller: serializeMember(c.callerId.toString()) || undefined,
    participants: c.participants
      .map((p) => serializeMember(p.toString()))
      .filter((p): p is NonNullable<typeof p> => p !== null),
    conversationId: c.conversationId ? c.conversationId.toString() : null,
    callType: c.callType,
    callMode: c.callMode,
    roomId: c.roomId,
    startedAt: c.startedAt.toISOString(),
    answeredAt: c.answeredAt ? c.answeredAt.toISOString() : null,
    endedAt: c.endedAt ? c.endedAt.toISOString() : null,
    duration: c.duration,
    status: c.status,
  }));

  return NextResponse.json({ calls: dtos, page, limit });
}

export async function POST(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateGroupCallSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid group call request.' }, { status: 400 });
  }

  const conv = await ensureConversationMember(parsed.data.conversationId, viewer._id.toString());
  if (!conv) {
    return NextResponse.json({ error: 'Conversation not found or access denied.' }, { status: 404 });
  }

  // Reuse an active group call for this conversation if one is already running
  const existingActive = await CallModel.findOne({
    conversationId: conv._id,
    callMode: 'group',
    status: { $in: ['ringing', 'active'] },
  }).sort({ startedAt: -1 });

  if (existingActive) {
    return NextResponse.json({
      call: {
        id: existingActive._id.toString(),
        roomId: existingActive.roomId,
        conversationId: conv._id.toString(),
        callType: existingActive.callType,
        callMode: 'group',
      },
    });
  }

  const roomId = crypto.randomUUID();
  const callDoc = await CallModel.create({
    callerId: viewer._id,
    participants: conv.participants,
    conversationId: conv._id,
    callType: parsed.data.callType,
    callMode: 'group',
    roomId,
    status: 'active',
    answeredAt: new Date(),
  });

  return NextResponse.json(
    {
      call: {
        id: callDoc._id.toString(),
        roomId: callDoc.roomId,
        conversationId: conv._id.toString(),
        callType: callDoc.callType,
        callMode: 'group',
      },
    },
    { status: 201 }
  );
}
