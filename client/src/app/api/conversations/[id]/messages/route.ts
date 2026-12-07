import { NextResponse } from 'next/server';
import { authenticateRequest } from '@server/middleware/auth';
import { MessageModel } from '@server/models/Message';
import { UserModel, type IUser } from '@server/models/User';
import {
  ensureConversationMember,
  getContactLookupForViewer,
  serializeMessageDoc,
} from '@server/services/conversationService';
import { serializePublicUser } from '@server/services/userSerializer';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const conv = await ensureConversationMember(id, viewer._id.toString());
  if (!conv) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
  }

  const url = new URL(req.url);
  const before = url.searchParams.get('before');
  const limit = Math.min(
    LIMITS.PAGE_SIZE_MESSAGES,
    Math.max(1, Number(url.searchParams.get('limit') || 40))
  );

  const filter: Record<string, unknown> = { conversationId: conv._id };
  if (before) {
    const beforeDate = new Date(before);
    if (!Number.isNaN(beforeDate.getTime())) {
      filter.createdAt = { $lt: beforeDate };
    }
  }

  const docs = await MessageModel.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit);

  const ordered = docs.reverse();
  const senderIds = Array.from(new Set(ordered.map((m) => m.senderId.toString())));
  const [senders, contactMap, onlineIds] = await Promise.all([
    UserModel.find({ _id: { $in: senderIds } }),
    getContactLookupForViewer(viewer._id.toString()),
    presenceStore.getOnlineUserIds(senderIds),
  ]);

  const senderMap = new Map<string, IUser>();
  for (const s of senders) senderMap.set(s._id.toString(), s);

  const messages = ordered.map((msg) => {
    const sid = msg.senderId.toString();
    const sDoc = senderMap.get(sid);
    const contactInfo = contactMap.get(sid);
    const pub = sDoc
      ? serializePublicUser(sDoc, {
          viewerHasContact: Boolean(contactInfo),
          includePhone: Boolean(contactInfo),
          isOnline: onlineIds.has(sid),
          isBlocked: Boolean(contactInfo?.isBlocked),
        })
      : undefined;
    if (pub && contactInfo?.customName) pub.fullName = contactInfo.customName;
    return serializeMessageDoc(msg, pub);
  });

  return NextResponse.json({
    messages,
    hasMore: docs.length === limit,
  });
}
