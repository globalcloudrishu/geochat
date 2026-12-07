import http from 'http';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { Server, type Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { env } from '../lib/env';
import { connectDB } from '../lib/db';
import { SESSION_COOKIE_NAME, verifySessionToken } from '../auth/jwt';
import { parseCookies } from '../middleware/auth';
import { UserModel } from '../models/User';
import { ConversationModel } from '../models/Conversation';
import { MessageModel } from '../models/Message';
import { CallModel } from '../models/Call';
import { GroupModel } from '../models/Group';
import { presenceStore } from '../services/presence';
import {
  ensureConversationMember,
  isBlockedBetween,
  serializeMessageDoc,
} from '../services/conversationService';
import { serializePublicUser } from '../services/userSerializer';
import { LIMITS, SOCKET_EVENTS } from '../../shared/constants';
import type { AttachmentDTO, CallType, MessageType } from '../../shared/types';

interface AuthenticatedSocket extends Socket {
  data: {
    userId: string;
    fullName: string;
    username: string;
    conversationIds: string[];
    peerIds: string[];
  };
}

interface ActivePrivateCall {
  callId: string;
  roomId: string;
  callerId: string;
  calleeId: string;
  conversationId: string | null;
  callType: CallType;
  ringTimer?: NodeJS.Timeout;
  answeredAt?: Date;
}

const activeCalls = new Map<string, ActivePrivateCall>();
const userInCall = new Map<string, string>(); // userId -> callId

async function createCallHistoryMessage(
  io: Server,
  params: {
    conversationId: string | null;
    senderId: string;
    content: string;
    participantIds: string[];
  }
) {
  if (!params.conversationId) return;
  try {
    const msg = await MessageModel.create({
      conversationId: params.conversationId,
      senderId: params.senderId,
      messageType: 'call',
      content: params.content,
      attachments: [],
      deliveryStatus: 'delivered',
      deliveredTo: params.participantIds,
      readBy: [params.senderId],
    });
    await ConversationModel.findByIdAndUpdate(params.conversationId, {
      lastMessage: msg._id,
      lastMessageAt: msg.createdAt,
    });
    const sender = await UserModel.findById(params.senderId);
    const dto = serializeMessageDoc(
      msg,
      sender ? serializePublicUser(sender, { isOnline: true }) : undefined
    );
    io.to(`conv:${params.conversationId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, dto);
    for (const pid of params.participantIds) {
      io.to(`user:${pid}`).emit(SOCKET_EVENTS.CONVERSATION_UPDATED, {
        conversationId: params.conversationId,
      });
    }
  } catch (err) {
    console.error('[Call History Message Error]', err);
  }
}

async function cleanupCall(callId: string) {
  const call = activeCalls.get(callId);
  if (!call) return;
  if (call.ringTimer) clearTimeout(call.ringTimer);
  activeCalls.delete(callId);
  if (userInCall.get(call.callerId) === callId) userInCall.delete(call.callerId);
  if (userInCall.get(call.calleeId) === callId) userInCall.delete(call.calleeId);
}

async function startSignalingServer() {
  process.on('uncaughtException', (err) => {
    if (err?.name === 'PoolClearedOnNetworkError' || err?.name === 'MongoNetworkTimeoutError') {
      console.warn('[Signaling] Transient MongoDB pool interruption; keeping process alive:', err.message);
      return;
    }
    console.error('[Signaling] Fatal uncaught exception:', err);
    process.exit(1);
  });

  await connectDB();
  console.log('[Signaling] Connected to MongoDB');

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'geochat-signaling' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const io = new Server(httpServer, {
    cors: {
      origin: env.APP_URL,
      credentials: true,
    },
    pingTimeout: 25000,
    pingInterval: 10000,
  });

  const redisUrl = process.env.REDIS_URL || env.REDIS_URL;
  if (redisUrl) {
    try {
      const pubClient = new Redis(redisUrl);
      const subClient = pubClient.duplicate();
      io.adapter(createAdapter(pubClient, subClient));
      console.log('[Signaling] Redis Socket.IO adapter enabled');
    } catch (err) {
      console.warn('[Signaling] Redis adapter failed, falling back to in-memory adapter:', err);
    }
  }

  // Authenticate every Socket.IO connection
  io.use(async (socket, next) => {
    try {
      let token = socket.handshake.auth?.token as string | undefined;
      if (!token) {
        const cookies = parseCookies(socket.handshake.headers.cookie);
        token = cookies[SESSION_COOKIE_NAME];
      }
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = await verifySessionToken(token);
      if (!payload) {
        return next(new Error('Invalid or expired session token'));
      }

      const user = await UserModel.findById(payload.userId);
      if (!user || !user.isVerified) {
        return next(new Error('Account not found or unverified'));
      }

      const conversations = await ConversationModel.find({ participants: user._id })
        .select('_id participants')
        .lean();
      const conversationIds: string[] = [];
      const peerIds = new Set<string>();
      const selfId = user._id.toString();
      for (const conv of conversations) {
        conversationIds.push(conv._id.toString());
        for (const p of conv.participants) {
          const pid = p.toString();
          if (pid !== selfId) peerIds.add(pid);
        }
      }

      socket.data.userId = selfId;
      socket.data.fullName = user.fullName;
      socket.data.username = user.username;
      socket.data.conversationIds = conversationIds;
      socket.data.peerIds = Array.from(peerIds);
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (rawSocket: Socket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const userId = socket.data.userId;
    const peerIds = new Set<string>(socket.data.peerIds || []);

    // Synchronously join personal and conversation rooms before any client events arrive
    socket.join(`user:${userId}`);
    for (const cid of socket.data.conversationIds || []) {
      socket.join(`conv:${cid}`);
    }

    void (async () => {
      const becameOnline = await presenceStore.addSocket(userId, socket.id);
      if (becameOnline) {
        // Mark any pending 'sent' messages for this user as 'delivered'
        try {
          const convObjectIds = (socket.data.conversationIds || [])
            .filter((id) => mongoose.Types.ObjectId.isValid(id))
            .map((id) => new mongoose.Types.ObjectId(id));

          if (convObjectIds.length > 0) {
            const pendingMsgs = await MessageModel.find({
              conversationId: { $in: convObjectIds },
              senderId: { $ne: userId },
              deliveredTo: { $ne: userId },
            })
              .select('_id conversationId')
              .lean();

            if (pendingMsgs.length > 0) {
              const pendingIds = pendingMsgs.map((m) => m._id);
              await MessageModel.updateMany(
                { _id: { $in: pendingIds } },
                { $addToSet: { deliveredTo: userId } }
              );
              await MessageModel.updateMany(
                { _id: { $in: pendingIds }, deliveryStatus: 'sent' },
                { $set: { deliveryStatus: 'delivered' } }
              );

              const byConv = new Map<string, string[]>();
              for (const m of pendingMsgs) {
                const cid = m.conversationId.toString();
                const arr = byConv.get(cid) || [];
                arr.push(m._id.toString());
                byConv.set(cid, arr);
              }
              for (const [cid, messageIds] of byConv.entries()) {
                io.to(`conv:${cid}`).emit(SOCKET_EVENTS.MESSAGE_STATUS_UPDATE, {
                  conversationId: cid,
                  recipientId: userId,
                  deliveryStatus: 'delivered',
                  messageIds,
                });
              }
            }
          }
        } catch (err) {
          console.error('[Delivery Sync Error]', err);
        }

        const userDoc = await UserModel.findById(userId).lean();
        if (userDoc?.privacySettings?.showLastSeen !== 'nobody') {
          for (const pid of peerIds) {
            io.to(`user:${pid}`).emit(SOCKET_EVENTS.PRESENCE_UPDATE, {
              userId,
              isOnline: true,
              lastSeen: null,
            });
          }
        }
      }
    })();

    socket.on(SOCKET_EVENTS.CONVERSATION_JOIN, async (conversationId: string) => {
      if (typeof conversationId !== 'string') return;
      const conv = await ensureConversationMember(conversationId, userId);
      if (conv) {
        socket.join(`conv:${conversationId}`);
      }
    });

    socket.on(SOCKET_EVENTS.CONVERSATION_LEAVE, (conversationId: string) => {
      if (typeof conversationId === 'string') {
        socket.leave(`conv:${conversationId}`);
      }
    });

    socket.on(
      SOCKET_EVENTS.MESSAGE_SEND,
      async (
        payload: {
          conversationId: string;
          content?: string;
          isEncrypted?: boolean;
          encryptionMeta?: {
            iv: string;
            senderPublicKey: string;
            recipientPublicKey?: string;
            version: string;
          } | null;
          messageType?: MessageType;
          attachments?: AttachmentDTO[];
          replyToId?: string | null;
        },
        ack?: (res: { ok: boolean; message?: unknown; error?: string }) => void
      ) => {
        try {
          if (!payload || typeof payload.conversationId !== 'string') {
            ack?.({ ok: false, error: 'Invalid conversation' });
            return;
          }

          const conv = await ensureConversationMember(payload.conversationId, userId);
          if (!conv) {
            ack?.({ ok: false, error: 'Conversation not found or access denied' });
            return;
          }

          if (conv.type === 'private') {
            const otherId = conv.participants.find((p) => p.toString() !== userId)?.toString();
            if (otherId && (await isBlockedBetween(userId, otherId))) {
              ack?.({ ok: false, error: 'Cannot message a blocked contact' });
              return;
            }
          }

          const content = (payload.content || '').trim();
          const attachments = Array.isArray(payload.attachments) ? payload.attachments.slice(0, 10) : [];
          if (!content && attachments.length === 0) {
            ack?.({ ok: false, error: 'Message content or attachment required' });
            return;
          }
          const isEncrypted = Boolean(payload.isEncrypted);
          const maxLen = isEncrypted ? 8000 : LIMITS.MAX_MESSAGE_LENGTH;
          if (content.length > maxLen) {
            ack?.({ ok: false, error: 'Message exceeds maximum length' });
            return;
          }

          let messageType: MessageType = payload.messageType || 'text';
          if (attachments.length > 0 && messageType === 'text') {
            messageType = attachments[0].kind === 'image' ? 'image' : 'file';
          }

          let replyTo: {
            id: mongoose.Types.ObjectId;
            senderId: mongoose.Types.ObjectId;
            senderName: string;
            content: string;
            messageType: MessageType;
          } | null = null;

          if (payload.replyToId && mongoose.Types.ObjectId.isValid(payload.replyToId)) {
            const replied = await MessageModel.findOne({
              _id: payload.replyToId,
              conversationId: conv._id,
            });
            if (replied) {
              const repliedSender = await UserModel.findById(replied.senderId).select('fullName').lean();
              replyTo = {
                id: replied._id,
                senderId: replied.senderId,
                senderName: repliedSender?.fullName || 'User',
                content: replied.isDeleted ? 'Deleted message' : replied.content.slice(0, 140),
                messageType: replied.messageType,
              };
            }
          }

          const otherParticipantIds = conv.participants
            .map((p) => p.toString())
            .filter((pid) => pid !== userId);
          const onlinePeers = await presenceStore.getOnlineUserIds(otherParticipantIds);
          const deliveredTo = [userId, ...Array.from(onlinePeers)];

          const msg = await MessageModel.create({
            conversationId: conv._id,
            senderId: userId,
            messageType,
            content,
            isEncrypted,
            encryptionMeta:
              isEncrypted && payload.encryptionMeta?.iv && payload.encryptionMeta?.senderPublicKey
                ? {
                    iv: String(payload.encryptionMeta.iv).slice(0, 128),
                    senderPublicKey: String(payload.encryptionMeta.senderPublicKey).slice(0, 1024),
                    recipientPublicKey: payload.encryptionMeta.recipientPublicKey
                      ? String(payload.encryptionMeta.recipientPublicKey).slice(0, 1024)
                      : undefined,
                    version: String(payload.encryptionMeta.version || 'ecdh-p256-aes256gcm').slice(0, 64),
                  }
                : null,
            attachments,
            replyTo,
            deliveryStatus: onlinePeers.size > 0 ? 'delivered' : 'sent',
            deliveredTo,
            readBy: [userId],
          });

          conv.lastMessage = msg._id;
          conv.lastMessageAt = msg.createdAt;
          await conv.save();

          const senderDoc = await UserModel.findById(userId);
          const dto = serializeMessageDoc(
            msg,
            senderDoc ? serializePublicUser(senderDoc, { isOnline: true }) : undefined
          );

          // Ensure all participant sockets are joined to this conversation room and notified
          for (const pid of conv.participants.map((p) => p.toString())) {
            io.in(`user:${pid}`).socketsJoin(`conv:${conv._id.toString()}`);
            io.to(`user:${pid}`).emit(SOCKET_EVENTS.CONVERSATION_UPDATED, {
              conversationId: conv._id.toString(),
              lastMessage: dto,
            });
          }
          io.to(`conv:${conv._id.toString()}`).emit(SOCKET_EVENTS.MESSAGE_NEW, dto);
          ack?.({ ok: true, message: dto });
        } catch (err) {
          console.error('[Message Send Error]', err);
          ack?.({ ok: false, error: 'Failed to send message' });
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.MESSAGE_READ,
      async (payload: { conversationId: string; messageIds?: string[] }) => {
        try {
          if (!payload?.conversationId) return;
          const conv = await ensureConversationMember(payload.conversationId, userId);
          if (!conv) return;

          const viewer = await UserModel.findById(userId).select('privacySettings').lean();
          const allowReceipts = viewer?.privacySettings?.readReceipts !== false;

          const filter: Record<string, unknown> = {
            conversationId: conv._id,
            senderId: { $ne: userId },
            readBy: { $ne: userId },
          };
          if (Array.isArray(payload.messageIds) && payload.messageIds.length > 0) {
            filter._id = { $in: payload.messageIds.filter((id) => mongoose.Types.ObjectId.isValid(id)) };
          }

          const unreadDocs = await MessageModel.find(filter).select('_id').lean();
          if (unreadDocs.length === 0) return;

          const updatedIds = unreadDocs.map((d) => d._id);
          await MessageModel.updateMany(
            { _id: { $in: updatedIds } },
            {
              $addToSet: { readBy: userId, deliveredTo: userId },
              ...(allowReceipts ? { $set: { deliveryStatus: 'read' } } : {}),
            }
          );

          if (allowReceipts) {
            io.to(`conv:${conv._id.toString()}`).emit(SOCKET_EVENTS.MESSAGE_STATUS_UPDATE, {
              conversationId: conv._id.toString(),
              readerId: userId,
              deliveryStatus: 'read',
              messageIds: updatedIds.map((id) => id.toString()),
            });
          }
        } catch (err) {
          console.error('[Message Read Error]', err);
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.MESSAGE_DELETE,
      async (
        payload: { conversationId: string; messageId: string },
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        try {
          if (!payload?.conversationId || !payload?.messageId) {
            ack?.({ ok: false, error: 'Invalid request' });
            return;
          }
          const conv = await ensureConversationMember(payload.conversationId, userId);
          if (!conv) {
            ack?.({ ok: false, error: 'Access denied' });
            return;
          }
          const msg = await MessageModel.findOne({
            _id: payload.messageId,
            conversationId: conv._id,
          });
          if (!msg) {
            ack?.({ ok: false, error: 'Message not found' });
            return;
          }

          let canDelete = msg.senderId.toString() === userId;
          if (!canDelete && conv.groupId) {
            const group = await GroupModel.findById(conv.groupId).lean();
            if (group && group.admins.some((a) => a.toString() === userId)) {
              canDelete = true;
            }
          }
          if (!canDelete) {
            ack?.({ ok: false, error: 'You do not have permission to delete this message' });
            return;
          }

          msg.isDeleted = true;
          msg.deletedAt = new Date();
          msg.content = '';
          msg.attachments = [];
          await msg.save();

          io.to(`conv:${conv._id.toString()}`).emit(SOCKET_EVENTS.MESSAGE_DELETED, {
            conversationId: conv._id.toString(),
            messageId: msg._id.toString(),
          });
          ack?.({ ok: true });
        } catch {
          ack?.({ ok: false, error: 'Failed to delete message' });
        }
      }
    );

    socket.on(SOCKET_EVENTS.TYPING_START, async (conversationId: string) => {
      if (typeof conversationId !== 'string') return;
      const conv = await ensureConversationMember(conversationId, userId);
      if (!conv) return;
      socket.to(`conv:${conversationId}`).emit(SOCKET_EVENTS.TYPING_UPDATE, {
        conversationId,
        userId,
        fullName: socket.data.fullName,
        isTyping: true,
      });
    });

    socket.on(SOCKET_EVENTS.TYPING_STOP, async (conversationId: string) => {
      if (typeof conversationId !== 'string') return;
      socket.to(`conv:${conversationId}`).emit(SOCKET_EVENTS.TYPING_UPDATE, {
        conversationId,
        userId,
        fullName: socket.data.fullName,
        isTyping: false,
      });
    });

    // ================= 1:1 WebRTC Signaling =================

    socket.on(
      SOCKET_EVENTS.CALL_INITIATE,
      async (
        payload: { targetUserId: string; conversationId?: string | null; callType: CallType },
        ack?: (res: { ok: boolean; callId?: string; roomId?: string; error?: string }) => void
      ) => {
        try {
          const { targetUserId, callType } = payload;
          if (!targetUserId || targetUserId === userId || !['audio', 'video'].includes(callType)) {
            ack?.({ ok: false, error: 'Invalid call parameters' });
            return;
          }

          if (await isBlockedBetween(userId, targetUserId)) {
            ack?.({ ok: false, error: 'Call cannot be placed to this user' });
            return;
          }

          if (userInCall.has(userId)) {
            ack?.({ ok: false, error: 'You are already in an active call' });
            return;
          }

          const targetUser = await UserModel.findById(targetUserId);
          if (!targetUser || !targetUser.isVerified) {
            ack?.({ ok: false, error: 'Recipient not found' });
            return;
          }

          // Check if target is currently in another call
          if (userInCall.has(targetUserId)) {
            const busyRoomId = crypto.randomUUID();
            await CallModel.create({
              callerId: userId,
              participants: [userId, targetUserId],
              conversationId: payload.conversationId || null,
              callType,
              callMode: 'private',
              roomId: busyRoomId,
              status: 'busy',
              endedAt: new Date(),
            });
            ack?.({ ok: false, error: 'User is currently on another call' });
            socket.emit(SOCKET_EVENTS.CALL_BUSY, { targetUserId });
            return;
          }

          const isTargetOnline = await presenceStore.isOnline(targetUserId);
          const roomId = crypto.randomUUID();

          const callDoc = await CallModel.create({
            callerId: userId,
            participants: [userId, targetUserId],
            conversationId: payload.conversationId || null,
            callType,
            callMode: 'private',
            roomId,
            status: isTargetOnline ? 'ringing' : 'missed',
            endedAt: isTargetOnline ? null : new Date(),
          });

          const callId = callDoc._id.toString();

          if (!isTargetOnline) {
            await createCallHistoryMessage(io, {
              conversationId: payload.conversationId || null,
              senderId: userId,
              content: `Missed ${callType} call`,
              participantIds: [userId, targetUserId],
            });
            ack?.({ ok: false, error: 'Recipient is currently offline' });
            return;
          }

          const callerDoc = await UserModel.findById(userId);
          const ringTimer = setTimeout(async () => {
            const current = activeCalls.get(callId);
            if (!current || current.answeredAt) return;
            await CallModel.findByIdAndUpdate(callId, {
              status: 'missed',
              endedAt: new Date(),
            });
            await createCallHistoryMessage(io, {
              conversationId: current.conversationId,
              senderId: current.callerId,
              content: `Missed ${current.callType} call`,
              participantIds: [current.callerId, current.calleeId],
            });
            io.to(`user:${current.callerId}`).emit(SOCKET_EVENTS.CALL_MISSED, { callId });
            io.to(`user:${current.calleeId}`).emit(SOCKET_EVENTS.CALL_MISSED, { callId });
            await cleanupCall(callId);
          }, LIMITS.CALL_RING_TIMEOUT_MS);

          activeCalls.set(callId, {
            callId,
            roomId,
            callerId: userId,
            calleeId: targetUserId,
            conversationId: payload.conversationId || null,
            callType,
            ringTimer,
          });
          userInCall.set(userId, callId);
          userInCall.set(targetUserId, callId);

          io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_INCOMING, {
            callId,
            roomId,
            conversationId: payload.conversationId || null,
            callType,
            caller: callerDoc ? serializePublicUser(callerDoc, { isOnline: true }) : null,
          });

          ack?.({ ok: true, callId, roomId });
        } catch (err) {
          console.error('[Call Initiate Error]', err);
          ack?.({ ok: false, error: 'Could not initiate call' });
        }
      }
    );

    socket.on(SOCKET_EVENTS.CALL_ACCEPT, async (payload: { callId: string }) => {
      const call = activeCalls.get(payload?.callId);
      if (!call || call.calleeId !== userId) return;

      if (call.ringTimer) clearTimeout(call.ringTimer);
      call.answeredAt = new Date();
      await CallModel.findByIdAndUpdate(call.callId, {
        status: 'active',
        answeredAt: call.answeredAt,
      });

      io.to(`user:${call.callerId}`).emit(SOCKET_EVENTS.CALL_ACCEPTED, {
        callId: call.callId,
        calleeId: userId,
      });
    });

    socket.on(SOCKET_EVENTS.CALL_REJECT, async (payload: { callId: string }) => {
      const call = activeCalls.get(payload?.callId);
      if (!call || call.calleeId !== userId) return;

      await CallModel.findByIdAndUpdate(call.callId, {
        status: 'rejected',
        endedAt: new Date(),
      });
      await createCallHistoryMessage(io, {
        conversationId: call.conversationId,
        senderId: call.callerId,
        content: `Declined ${call.callType} call`,
        participantIds: [call.callerId, call.calleeId],
      });

      io.to(`user:${call.callerId}`).emit(SOCKET_EVENTS.CALL_REJECTED, { callId: call.callId });
      await cleanupCall(call.callId);
    });

    socket.on(SOCKET_EVENTS.CALL_CANCEL, async (payload: { callId: string }) => {
      const call = activeCalls.get(payload?.callId);
      if (!call || call.callerId !== userId) return;

      await CallModel.findByIdAndUpdate(call.callId, {
        status: 'missed',
        endedAt: new Date(),
      });
      await createCallHistoryMessage(io, {
        conversationId: call.conversationId,
        senderId: call.callerId,
        content: `Cancelled ${call.callType} call`,
        participantIds: [call.callerId, call.calleeId],
      });

      io.to(`user:${call.calleeId}`).emit(SOCKET_EVENTS.CALL_CANCELLED, { callId: call.callId });
      await cleanupCall(call.callId);
    });

    socket.on(SOCKET_EVENTS.CALL_END, async (payload: { callId: string }) => {
      const call = activeCalls.get(payload?.callId);
      if (!call || (call.callerId !== userId && call.calleeId !== userId)) return;

      const endedAt = new Date();
      const duration = call.answeredAt
        ? Math.max(0, Math.round((endedAt.getTime() - call.answeredAt.getTime()) / 1000))
        : 0;

      await CallModel.findByIdAndUpdate(call.callId, {
        status: call.answeredAt ? 'ended' : 'missed',
        endedAt,
        duration,
      });

      const mins = Math.floor(duration / 60);
      const secs = duration % 60;
      const formatted = `${mins}:${String(secs).padStart(2, '0')}`;
      await createCallHistoryMessage(io, {
        conversationId: call.conversationId,
        senderId: call.callerId,
        content: call.answeredAt
          ? `${call.callType === 'video' ? 'Video' : 'Audio'} call · ${formatted}`
          : `Missed ${call.callType} call`,
        participantIds: [call.callerId, call.calleeId],
      });

      const otherId = call.callerId === userId ? call.calleeId : call.callerId;
      io.to(`user:${otherId}`).emit(SOCKET_EVENTS.CALL_ENDED, {
        callId: call.callId,
        duration,
      });
      await cleanupCall(call.callId);
    });

    socket.on(
      SOCKET_EVENTS.CALL_OFFER,
      (payload: { callId: string; targetUserId: string; sdp: unknown }) => {
        const call = activeCalls.get(payload?.callId);
        if (!call) return;
        if (
          (call.callerId === userId && call.calleeId === payload.targetUserId) ||
          (call.calleeId === userId && call.callerId === payload.targetUserId)
        ) {
          io.to(`user:${payload.targetUserId}`).emit(SOCKET_EVENTS.CALL_OFFER, {
            callId: call.callId,
            fromUserId: userId,
            sdp: payload.sdp,
          });
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.CALL_ANSWER,
      (payload: { callId: string; targetUserId: string; sdp: unknown }) => {
        const call = activeCalls.get(payload?.callId);
        if (!call) return;
        if (
          (call.callerId === userId && call.calleeId === payload.targetUserId) ||
          (call.calleeId === userId && call.callerId === payload.targetUserId)
        ) {
          io.to(`user:${payload.targetUserId}`).emit(SOCKET_EVENTS.CALL_ANSWER, {
            callId: call.callId,
            fromUserId: userId,
            sdp: payload.sdp,
          });
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.CALL_ICE_CANDIDATE,
      (payload: { callId: string; targetUserId: string; candidate: unknown }) => {
        const call = activeCalls.get(payload?.callId);
        if (!call) return;
        if (
          (call.callerId === userId && call.calleeId === payload.targetUserId) ||
          (call.calleeId === userId && call.callerId === payload.targetUserId)
        ) {
          io.to(`user:${payload.targetUserId}`).emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, {
            callId: call.callId,
            fromUserId: userId,
            candidate: payload.candidate,
          });
        }
      }
    );

    socket.on(
      SOCKET_EVENTS.CALL_MEDIA_STATE,
      (payload: { callId: string; targetUserId: string; audioMuted: boolean; videoMuted: boolean }) => {
        const call = activeCalls.get(payload?.callId);
        if (!call) return;
        if (call.callerId === userId || call.calleeId === userId) {
          io.to(`user:${payload.targetUserId}`).emit(SOCKET_EVENTS.CALL_MEDIA_STATE, {
            callId: call.callId,
            fromUserId: userId,
            audioMuted: payload.audioMuted,
            videoMuted: payload.videoMuted,
          });
        }
      }
    );

    // Group Call Invite Notification
    socket.on(
      SOCKET_EVENTS.GROUP_CALL_INVITE,
      async (payload: { conversationId: string; roomId: string; callType: CallType; targetUserIds?: string[] }) => {
        try {
          if (!payload?.conversationId || !payload?.roomId) return;
          const conv = await ensureConversationMember(payload.conversationId, userId);
          if (!conv) return;

          const callerDoc = await UserModel.findById(userId);
          const targets = Array.isArray(payload.targetUserIds) && payload.targetUserIds.length > 0
            ? payload.targetUserIds.filter((id) =>
                conv.participants.some((p) => p.toString() === id) && id !== userId
              )
            : conv.participants.map((p) => p.toString()).filter((id) => id !== userId);

          for (const tid of targets) {
            io.to(`user:${tid}`).emit(SOCKET_EVENTS.GROUP_CALL_STARTED, {
              conversationId: conv._id.toString(),
              groupName: conv.groupName || 'Group Call',
              roomId: payload.roomId,
              callType: payload.callType,
              startedBy: callerDoc ? serializePublicUser(callerDoc, { isOnline: true }) : null,
            });
          }
        } catch (err) {
          console.error('[Group Call Invite Error]', err);
        }
      }
    );

    socket.on('disconnect', async () => {
      // End any active 1:1 call if this user disconnected completely
      const isNowOffline = await presenceStore.removeSocket(userId, socket.id);
      if (isNowOffline) {
        const now = new Date();
        await UserModel.findByIdAndUpdate(userId, { lastSeen: now });
        const userDoc = await UserModel.findById(userId).lean();
        if (userDoc?.privacySettings?.showLastSeen !== 'nobody') {
          for (const pid of peerIds) {
            io.to(`user:${pid}`).emit(SOCKET_EVENTS.PRESENCE_UPDATE, {
              userId,
              isOnline: false,
              lastSeen: now.toISOString(),
            });
          }
        }

        const activeCallId = userInCall.get(userId);
        if (activeCallId) {
          const call = activeCalls.get(activeCallId);
          if (call) {
            const otherId = call.callerId === userId ? call.calleeId : call.callerId;
            const duration = call.answeredAt
              ? Math.max(0, Math.round((now.getTime() - call.answeredAt.getTime()) / 1000))
              : 0;
            await CallModel.findByIdAndUpdate(call.callId, {
              status: call.answeredAt ? 'ended' : 'missed',
              endedAt: now,
              duration,
            });
            io.to(`user:${otherId}`).emit(SOCKET_EVENTS.CALL_ENDED, {
              callId: call.callId,
              duration,
              reason: 'disconnect',
            });
            await cleanupCall(call.callId);
          }
        }
      }
    });
  });

  httpServer.listen(env.SIGNALING_PORT, () => {
    console.log(`[Signaling] Socket.IO server listening on http://localhost:${env.SIGNALING_PORT}`);
  });
}

startSignalingServer().catch((err) => {
  console.error('[Signaling Fatal Error]', err);
  process.exit(1);
});
