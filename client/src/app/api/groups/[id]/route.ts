import { NextResponse } from 'next/server';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticateRequest } from '@server/middleware/auth';
import { GroupModel } from '@server/models/Group';
import { ConversationModel } from '@server/models/Conversation';
import { UserModel } from '@server/models/User';
import { buildConversationDTOs } from '@server/services/conversationService';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const UpdateGroupSchema = z.object({
  name: z.string().trim().min(2).max(LIMITS.MAX_GROUP_NAME_LENGTH).optional(),
  description: z.string().trim().max(LIMITS.MAX_GROUP_DESCRIPTION_LENGTH).optional(),
  addMemberIds: z.array(z.string()).optional(),
  removeMemberId: z.string().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid group ID.' }, { status: 400 });
  }

  const group = await GroupModel.findOne({ _id: id, members: viewer._id });
  if (!group) {
    return NextResponse.json({ error: 'Group not found.' }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid group update.' }, { status: 400 });
  }

  const viewerId = viewer._id.toString();
  const isAdmin = group.admins.some((a) => a.toString() === viewerId);

  // Leaving group is allowed for any member; modifying metadata/members requires admin
  if (parsed.data.removeMemberId === viewerId) {
    group.members = group.members.filter((m) => m.toString() !== viewerId);
    group.admins = group.admins.filter((a) => a.toString() !== viewerId);
    if (group.admins.length === 0 && group.members.length > 0) {
      group.admins = [group.members[0]];
    }
    await group.save();
    await ConversationModel.findByIdAndUpdate(group.conversationId, {
      participants: group.members,
    });
    return NextResponse.json({ ok: true, left: true });
  }

  if (!isAdmin) {
    return NextResponse.json({ error: 'Only group admins can edit this group.' }, { status: 403 });
  }

  if (parsed.data.name) group.name = parsed.data.name;
  if (parsed.data.description !== undefined) group.description = parsed.data.description;

  if (parsed.data.addMemberIds && parsed.data.addMemberIds.length > 0) {
    const validIds = parsed.data.addMemberIds.filter((mid) =>
      mongoose.Types.ObjectId.isValid(mid)
    );
    const validUsers = await UserModel.find({ _id: { $in: validIds }, isVerified: true }).select('_id');
    const existing = new Set(group.members.map((m) => m.toString()));
    for (const u of validUsers) {
      if (!existing.has(u._id.toString()) && group.members.length < LIMITS.MAX_GROUP_MEMBERS) {
        group.members.push(u._id);
      }
    }
  }

  if (parsed.data.removeMemberId && mongoose.Types.ObjectId.isValid(parsed.data.removeMemberId)) {
    group.members = group.members.filter((m) => m.toString() !== parsed.data.removeMemberId);
    group.admins = group.admins.filter((a) => a.toString() !== parsed.data.removeMemberId);
  }

  await group.save();

  const conv = await ConversationModel.findByIdAndUpdate(
    group.conversationId,
    {
      participants: group.members,
      groupName: group.name,
      groupImage: group.image,
    },
    { new: true }
  );

  if (!conv) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
  }

  const onlineIds = await presenceStore.getOnlineUserIds(
    conv.participants.map((p) => p.toString())
  );
  const [dto] = await buildConversationDTOs([conv], viewerId, onlineIds);
  return NextResponse.json({ conversation: dto });
}
