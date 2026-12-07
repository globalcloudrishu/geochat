import mongoose from 'mongoose';
import type { ConversationDTO, MessageDTO, PublicUserDTO } from '../../shared/types';
import { ContactModel } from '../models/Contact';
import { ConversationModel, type IConversation } from '../models/Conversation';
import { GroupModel } from '../models/Group';
import { MessageModel, type IMessage } from '../models/Message';
import { UserModel, type IUser } from '../models/User';
import { serializePublicUser } from './userSerializer';

export function buildPrivateKey(userIdA: string, userIdB: string): string {
  return [userIdA, userIdB].sort().join('_');
}

export async function isBlockedBetween(userA: string, userB: string): Promise<boolean> {
  const block = await ContactModel.findOne({
    isBlocked: true,
    $or: [
      { ownerId: userA, contactUserId: userB },
      { ownerId: userB, contactUserId: userA },
    ],
  }).lean();
  return Boolean(block);
}

export async function getContactLookupForViewer(
  viewerId: string
): Promise<Map<string, { customName: string; isBlocked: boolean }>> {
  const contacts = await ContactModel.find({ ownerId: viewerId }).lean();
  const map = new Map<string, { customName: string; isBlocked: boolean }>();
  for (const c of contacts) {
    map.set(c.contactUserId.toString(), {
      customName: c.customName,
      isBlocked: c.isBlocked,
    });
  }
  return map;
}

export async function ensureConversationMember(
  conversationId: string,
  userId: string
): Promise<IConversation | null> {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) return null;
  const conv = await ConversationModel.findOne({
    _id: conversationId,
    participants: userId,
  });
  return conv;
}

export function serializeMessageDoc(
  msg: IMessage,
  sender?: PublicUserDTO
): MessageDTO {
  return {
    id: msg._id.toString(),
    conversationId: msg.conversationId.toString(),
    senderId: msg.senderId.toString(),
    ...(sender ? { sender } : {}),
    messageType: msg.messageType,
    content: msg.isDeleted ? 'This message was deleted' : msg.content,
    isEncrypted: msg.isDeleted ? false : Boolean(msg.isEncrypted),
    encryptionMeta: msg.isDeleted ? null : (msg.encryptionMeta ?? null),
    attachments: msg.isDeleted ? [] : msg.attachments || [],
    replyTo: msg.replyTo
      ? {
          id: msg.replyTo.id.toString(),
          senderId: msg.replyTo.senderId.toString(),
          senderName: msg.replyTo.senderName,
          content: msg.replyTo.content,
          messageType: msg.replyTo.messageType,
        }
      : null,
    deliveryStatus: msg.deliveryStatus,
    deliveredTo: (msg.deliveredTo || []).map((id) => id.toString()),
    readBy: (msg.readBy || []).map((id) => id.toString()),
    isDeleted: msg.isDeleted,
    createdAt: msg.createdAt.toISOString(),
  };
}

export async function buildConversationDTOs(
  conversations: IConversation[],
  viewerId: string,
  onlineIds: Set<string>
): Promise<ConversationDTO[]> {
  if (conversations.length === 0) return [];

  const contactMap = await getContactLookupForViewer(viewerId);
  const participantIds = new Set<string>();
  const lastMessageIds: mongoose.Types.ObjectId[] = [];
  const groupIds: mongoose.Types.ObjectId[] = [];

  for (const c of conversations) {
    for (const p of c.participants) {
      participantIds.add(p.toString());
    }
    if (c.lastMessage) lastMessageIds.push(c.lastMessage);
    if (c.groupId) groupIds.push(c.groupId);
  }

  const [users, lastMessages, groups] = await Promise.all([
    UserModel.find({ _id: { $in: Array.from(participantIds) } }),
    lastMessageIds.length > 0 ? MessageModel.find({ _id: { $in: lastMessageIds } }) : [],
    groupIds.length > 0 ? GroupModel.find({ _id: { $in: groupIds } }).lean() : [],
  ]);

  const userMap = new Map<string, IUser>();
  for (const u of users) userMap.set(u._id.toString(), u);

  const msgMap = new Map<string, IMessage>();
  for (const m of lastMessages) msgMap.set(m._id.toString(), m);

  const groupMap = new Map<string, (typeof groups)[number]>();
  for (const g of groups) groupMap.set(g._id.toString(), g);

  const unreadAgg = await MessageModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
    {
      $match: {
        conversationId: { $in: conversations.map((c) => c._id) },
        senderId: { $ne: new mongoose.Types.ObjectId(viewerId) },
        readBy: { $ne: new mongoose.Types.ObjectId(viewerId) },
        isDeleted: false,
      },
    },
    { $group: { _id: '$conversationId', count: { $sum: 1 } } },
  ]);

  const unreadMap = new Map<string, number>();
  for (const row of unreadAgg) {
    unreadMap.set(row._id.toString(), row.count);
  }

  return conversations.map((conv) => {
    const participants: PublicUserDTO[] = conv.participants
      .map((pid) => {
        const idStr = pid.toString();
        const userDoc = userMap.get(idStr);
        if (!userDoc) return null;
        const contactInfo = contactMap.get(idStr);
        const pub = serializePublicUser(userDoc, {
          viewerHasContact: Boolean(contactInfo),
          includePhone: Boolean(contactInfo),
          isOnline: onlineIds.has(idStr),
          isBlocked: Boolean(contactInfo?.isBlocked),
        });
        if (contactInfo?.customName) {
          pub.fullName = contactInfo.customName;
        }
        return pub;
      })
      .filter((u): u is PublicUserDTO => u !== null);

    const lastMsgDoc = conv.lastMessage ? msgMap.get(conv.lastMessage.toString()) : undefined;
    const senderPub = lastMsgDoc
      ? participants.find((p) => p.id === lastMsgDoc.senderId.toString())
      : undefined;

    const groupDoc = conv.groupId ? groupMap.get(conv.groupId.toString()) : undefined;

    return {
      id: conv._id.toString(),
      type: conv.type,
      participants,
      groupId: conv.groupId ? conv.groupId.toString() : null,
      groupName: groupDoc?.name ?? conv.groupName,
      groupImage: groupDoc?.image ?? conv.groupImage,
      groupDescription: groupDoc?.description ?? null,
      admins: groupDoc ? groupDoc.admins.map((a) => a.toString()) : undefined,
      lastMessage: lastMsgDoc ? serializeMessageDoc(lastMsgDoc, senderPub) : null,
      unreadCount: unreadMap.get(conv._id.toString()) || 0,
      updatedAt: conv.updatedAt.toISOString(),
      createdAt: conv.createdAt.toISOString(),
    };
  });
}
