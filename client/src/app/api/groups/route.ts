import { NextResponse } from 'next/server';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticateRequest } from '@server/middleware/auth';
import { GroupModel } from '@server/models/Group';
import { ConversationModel } from '@server/models/Conversation';
import { MessageModel } from '@server/models/Message';
import { UserModel } from '@server/models/User';
import { buildConversationDTOs } from '@server/services/conversationService';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const CreateGroupSchema = z.object({
  name: z.string().trim().min(2).max(LIMITS.MAX_GROUP_NAME_LENGTH),
  description: z.string().trim().max(LIMITS.MAX_GROUP_DESCRIPTION_LENGTH).optional(),
  memberIds: z.array(z.string()).min(1).max(LIMITS.MAX_GROUP_MEMBERS - 1),
  image: z.string().max(500).nullable().optional(),
});

export async function GET(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const groups = await GroupModel.find({ members: viewer._id }).sort({ updatedAt: -1 });
  const convIds = groups.map((g) => g.conversationId);
  const convs = await ConversationModel.find({ _id: { $in: convIds } }).sort({ lastMessageAt: -1 });

  const allIds = new Set<string>();
  for (const c of convs) {
    for (const p of c.participants) allIds.add(p.toString());
  }
  const onlineIds = await presenceStore.getOnlineUserIds(Array.from(allIds));
  const conversations = await buildConversationDTOs(convs, viewer._id.toString(), onlineIds);

  return NextResponse.json({ conversations });
}

export async function POST(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid group details.' },
      { status: 400 }
    );
  }

  const uniqueMemberIds = Array.from(
    new Set(
      parsed.data.memberIds.filter((id) => mongoose.Types.ObjectId.isValid(id))
    )
  );
  if (!uniqueMemberIds.includes(viewer._id.toString())) {
    uniqueMemberIds.unshift(viewer._id.toString());
  }

  const validUsers = await UserModel.find({
    _id: { $in: uniqueMemberIds },
    isVerified: true,
  }).select('_id');

  const participantObjectIds = validUsers.map((u) => u._id);
  if (participantObjectIds.length < 2) {
    return NextResponse.json(
      { error: 'Select at least one valid member to create a group.' },
      { status: 400 }
    );
  }

  const conv = await ConversationModel.create({
    type: 'group',
    participants: participantObjectIds,
    groupName: parsed.data.name,
    groupImage: parsed.data.image || null,
    lastMessageAt: new Date(),
  });

  const group = await GroupModel.create({
    name: parsed.data.name,
    description: parsed.data.description || '',
    image: parsed.data.image || null,
    createdBy: viewer._id,
    members: participantObjectIds,
    admins: [viewer._id],
    conversationId: conv._id,
  });

  conv.groupId = group._id;

  const sysMsg = await MessageModel.create({
    conversationId: conv._id,
    senderId: viewer._id,
    messageType: 'system',
    content: `${viewer.fullName} created group "${group.name}"`,
    deliveryStatus: 'delivered',
    deliveredTo: participantObjectIds,
    readBy: [viewer._id],
  });

  conv.lastMessage = sysMsg._id;
  conv.lastMessageAt = sysMsg.createdAt;
  await conv.save();

  const onlineIds = await presenceStore.getOnlineUserIds(
    participantObjectIds.map((id) => id.toString())
  );
  const [dto] = await buildConversationDTOs([conv], viewer._id.toString(), onlineIds);

  return NextResponse.json({ conversation: dto }, { status: 201 });
}
