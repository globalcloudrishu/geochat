import { NextResponse } from 'next/server';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticateRequest } from '@server/middleware/auth';
import { ConversationModel } from '@server/models/Conversation';
import { UserModel } from '@server/models/User';
import {
  buildConversationDTOs,
  buildPrivateKey,
  isBlockedBetween,
} from '@server/services/conversationService';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const CreateConversationSchema = z.object({
  targetUserId: z.string().min(1),
});

export async function GET(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const limit = Math.min(
    LIMITS.PAGE_SIZE_CONVERSATIONS,
    Math.max(1, Number(url.searchParams.get('limit') || 30))
  );

  const conversations = await ConversationModel.find({ participants: viewer._id })
    .sort({ lastMessageAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const allParticipantIds = new Set<string>();
  for (const c of conversations) {
    for (const p of c.participants) allParticipantIds.add(p.toString());
  }
  const onlineIds = await presenceStore.getOnlineUserIds(Array.from(allParticipantIds));

  const dtos = await buildConversationDTOs(conversations, viewer._id.toString(), onlineIds);
  return NextResponse.json({ conversations: dtos, page, limit });
}

export async function POST(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateConversationSchema.safeParse(body);
  if (!parsed.success || !mongoose.Types.ObjectId.isValid(parsed.data.targetUserId)) {
    return NextResponse.json({ error: 'Valid targetUserId is required.' }, { status: 400 });
  }

  const targetId = parsed.data.targetUserId;
  const viewerId = viewer._id.toString();
  if (targetId === viewerId) {
    return NextResponse.json({ error: 'Cannot start a chat with yourself.' }, { status: 400 });
  }

  const targetUser = await UserModel.findById(targetId);
  if (!targetUser || !targetUser.isVerified) {
    return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  }

  if (await isBlockedBetween(viewerId, targetId)) {
    return NextResponse.json({ error: 'Cannot message a blocked contact.' }, { status: 403 });
  }

  const privateKey = buildPrivateKey(viewerId, targetId);
  let conv = await ConversationModel.findOne({ privateKey });
  if (!conv) {
    conv = await ConversationModel.create({
      type: 'private',
      participants: [viewer._id, targetUser._id],
      privateKey,
      lastMessageAt: new Date(),
    });
  }

  const onlineIds = await presenceStore.getOnlineUserIds([viewerId, targetId]);
  const [dto] = await buildConversationDTOs([conv], viewerId, onlineIds);
  return NextResponse.json({ conversation: dto }, { status: 201 });
}
