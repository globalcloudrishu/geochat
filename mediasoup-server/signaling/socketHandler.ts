import type { Server, Socket } from 'socket.io';
import type { types as mediasoupTypes } from 'mediasoup';
import { ConversationModel } from '../../server/models/Conversation';
import { CallModel } from '../../server/models/Call';
import { MEDIASOUP_EVENTS } from '../../shared/constants';
import { mediaConfig } from '../workers/workerManager';
import { roomManager, type RoomPeer } from '../rooms/roomManager';
import { createWebRtcTransport } from '../transports/transportManager';
import { createPeerProducer } from '../producers/producerManager';
import { createPeerConsumer } from '../consumers/consumerManager';

interface MsSocket extends Socket {
  data: {
    userId: string;
    fullName: string;
    username: string;
    profilePicture: string | null;
    currentRoomId?: string;
  };
}

async function authorizeRoomAccess(roomId: string, userId: string): Promise<{
  allowed: boolean;
  conversationId: string | null;
  callId: string | null;
}> {
  const callDoc = await CallModel.findOne({ roomId }).sort({ createdAt: -1 }).lean();
  if (callDoc) {
    if (callDoc.conversationId) {
      const conv = await ConversationModel.findOne({
        _id: callDoc.conversationId,
        participants: userId,
      }).lean();
      if (conv) {
        return {
          allowed: true,
          conversationId: conv._id.toString(),
          callId: callDoc._id.toString(),
        };
      }
    }
    if (callDoc.participants.some((p) => p.toString() === userId)) {
      return {
        allowed: true,
        conversationId: callDoc.conversationId ? callDoc.conversationId.toString() : null,
        callId: callDoc._id.toString(),
      };
    }
    return { allowed: false, conversationId: null, callId: null };
  }

  // Also allow joining directly if roomId matches an existing conversationId the user belongs to
  const convDirect = await ConversationModel.findOne({
    _id: roomId,
    participants: userId,
  }).catch(() => null);
  if (convDirect) {
    return {
      allowed: true,
      conversationId: convDirect._id.toString(),
      callId: null,
    };
  }

  return { allowed: false, conversationId: null, callId: null };
}

export function registerMediasoupSocket(io: Server, rawSocket: Socket): void {
  const socket = rawSocket as MsSocket;
  const userId = socket.data.userId;

  socket.on(
    MEDIASOUP_EVENTS.JOIN_ROOM,
    async (
      payload: { roomId: string; audioMuted?: boolean; videoMuted?: boolean },
      ack?: (res: {
        ok: boolean;
        rtpCapabilities?: mediasoupTypes.RtpCapabilities;
        peers?: unknown[];
        producers?: unknown[];
        error?: string;
      }) => void
    ) => {
      try {
        const roomId = payload?.roomId;
        if (!roomId || typeof roomId !== 'string') {
          ack?.({ ok: false, error: 'Invalid roomId' });
          return;
        }

        const access = await authorizeRoomAccess(roomId, userId);
        if (!access.allowed) {
          ack?.({ ok: false, error: 'Unauthorized to join this call room' });
          return;
        }

        const room = await roomManager.getOrCreateRoom(roomId, io, {
          conversationId: access.conversationId,
          callId: access.callId,
        });

        if (room.peers.size >= mediaConfig.maxParticipants && !room.peers.has(userId)) {
          ack?.({ ok: false, error: `Room participant limit (${mediaConfig.maxParticipants}) reached` });
          return;
        }

        // If reconnecting from stale socket, clean up old peer first
        if (room.peers.has(userId)) {
          await roomManager.removePeer(roomId, userId, io);
        }

        // Update call document to active and ensure user is listed in participants
        if (access.callId) {
          await CallModel.findByIdAndUpdate(access.callId, {
            $addToSet: { participants: userId },
            $set: { status: 'active' },
          });
        }

        const peer: RoomPeer = {
          userId,
          socketId: socket.id,
          fullName: socket.data.fullName,
          username: socket.data.username,
          profilePicture: socket.data.profilePicture,
          audioMuted: Boolean(payload.audioMuted),
          videoMuted: Boolean(payload.videoMuted),
          screenSharing: false,
          connectionState: 'connecting',
          producers: new Map(),
          consumers: new Map(),
        };

        room.peers.set(userId, peer);
        socket.data.currentRoomId = roomId;
        socket.join(`ms:${roomId}`);

        const existingProducers = roomManager.listRoomProducers(room, userId);
        const peers = roomManager.listRoomPeers(room);

        socket.to(`ms:${roomId}`).emit(MEDIASOUP_EVENTS.PEER_JOINED, {
          roomId,
          peer: {
            userId: peer.userId,
            fullName: peer.fullName,
            username: peer.username,
            profilePicture: peer.profilePicture,
            audioMuted: peer.audioMuted,
            videoMuted: peer.videoMuted,
            screenSharing: peer.screenSharing,
            connectionState: peer.connectionState,
          },
        });

        ack?.({
          ok: true,
          rtpCapabilities: room.router.rtpCapabilities,
          peers,
          producers: existingProducers,
        });
      } catch (err) {
        console.error('[Mediasoup JOIN_ROOM Error]', err);
        ack?.({ ok: false, error: 'Failed to join media room' });
      }
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.CREATE_WEBRTC_TRANSPORT,
    async (
      payload: { roomId: string; direction: 'send' | 'recv' },
      ack?: (res: {
        ok: boolean;
        params?: {
          id: string;
          iceParameters: mediasoupTypes.IceParameters;
          iceCandidates: mediasoupTypes.IceCandidate[];
          dtlsParameters: mediasoupTypes.DtlsParameters;
        };
        error?: string;
      }) => void
    ) => {
      try {
        const room = roomManager.getRoom(payload?.roomId);
        const peer = room?.peers.get(userId);
        if (!room || !peer) {
          ack?.({ ok: false, error: 'Not in media room' });
          return;
        }

        const transport = await createWebRtcTransport(room.router, userId, payload.direction);
        if (payload.direction === 'send') {
          peer.sendTransport?.close();
          peer.sendTransport = transport;
        } else {
          peer.recvTransport?.close();
          peer.recvTransport = transport;
        }

        transport.on('dtlsstatechange', (dtlsState) => {
          peer.connectionState = dtlsState;
          io.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.PEER_STATE_CHANGED, {
            roomId: room.roomId,
            userId,
            connectionState: dtlsState,
            audioMuted: peer.audioMuted,
            videoMuted: peer.videoMuted,
            screenSharing: peer.screenSharing,
          });
          if (dtlsState === 'closed') {
            transport.close();
          }
        });

        ack?.({
          ok: true,
          params: {
            id: transport.id,
            iceParameters: transport.iceParameters,
            iceCandidates: transport.iceCandidates,
            dtlsParameters: transport.dtlsParameters,
          },
        });
      } catch (err) {
        console.error('[Mediasoup CREATE_TRANSPORT Error]', err);
        ack?.({ ok: false, error: 'Failed to create WebRTC transport' });
      }
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.CONNECT_TRANSPORT,
    async (
      payload: {
        roomId: string;
        transportId: string;
        dtlsParameters: mediasoupTypes.DtlsParameters;
      },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      try {
        const room = roomManager.getRoom(payload?.roomId);
        const peer = room?.peers.get(userId);
        if (!room || !peer) {
          ack?.({ ok: false, error: 'Peer not found' });
          return;
        }
        const transport =
          peer.sendTransport?.id === payload.transportId
            ? peer.sendTransport
            : peer.recvTransport?.id === payload.transportId
              ? peer.recvTransport
              : null;

        if (!transport) {
          ack?.({ ok: false, error: 'Transport not found' });
          return;
        }

        await transport.connect({ dtlsParameters: payload.dtlsParameters });
        ack?.({ ok: true });
      } catch (err) {
        console.error('[Mediasoup CONNECT_TRANSPORT Error]', err);
        ack?.({ ok: false, error: 'Failed to connect transport' });
      }
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.PRODUCE,
    async (
      payload: {
        roomId: string;
        transportId: string;
        kind: mediasoupTypes.MediaKind;
        rtpParameters: mediasoupTypes.RtpParameters;
        source: 'mic' | 'camera' | 'screen';
      },
      ack?: (res: { ok: boolean; id?: string; error?: string }) => void
    ) => {
      try {
        const room = roomManager.getRoom(payload?.roomId);
        const peer = room?.peers.get(userId);
        if (!room || !peer || !peer.sendTransport || peer.sendTransport.id !== payload.transportId) {
          ack?.({ ok: false, error: 'Send transport not found' });
          return;
        }

        const producer = await createPeerProducer({
          transport: peer.sendTransport,
          kind: payload.kind,
          rtpParameters: payload.rtpParameters,
          userId,
          source: payload.source || (payload.kind === 'audio' ? 'mic' : 'camera'),
          audioLevelObserver: room.audioLevelObserver,
        });

        peer.producers.set(producer.id, producer);
        if (payload.source === 'mic') peer.audioMuted = false;
        if (payload.source === 'camera') peer.videoMuted = false;
        if (payload.source === 'screen') peer.screenSharing = true;

        producer.on('transportclose', () => {
          peer.producers.delete(producer.id);
        });

        socket.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.NEW_PRODUCER, {
          producerId: producer.id,
          peerId: userId,
          kind: producer.kind,
          source: producer.appData?.source,
        });

        io.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.PEER_STATE_CHANGED, {
          roomId: room.roomId,
          userId,
          audioMuted: peer.audioMuted,
          videoMuted: peer.videoMuted,
          screenSharing: peer.screenSharing,
          connectionState: peer.connectionState,
        });

        ack?.({ ok: true, id: producer.id });
      } catch (err) {
        console.error('[Mediasoup PRODUCE Error]', err);
        ack?.({ ok: false, error: 'Failed to produce media' });
      }
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.CONSUME,
    async (
      payload: {
        roomId: string;
        producerId: string;
        rtpCapabilities: mediasoupTypes.RtpCapabilities;
      },
      ack?: (res: {
        ok: boolean;
        params?: {
          id: string;
          producerId: string;
          kind: mediasoupTypes.MediaKind;
          rtpParameters: mediasoupTypes.RtpParameters;
          peerId: string;
          source: string;
        };
        error?: string;
      }) => void
    ) => {
      try {
        const room = roomManager.getRoom(payload?.roomId);
        const peer = room?.peers.get(userId);
        if (!room || !peer || !peer.recvTransport) {
          ack?.({ ok: false, error: 'Receive transport not ready' });
          return;
        }

        let targetProducer: mediasoupTypes.Producer | null = null;
        let producerOwnerId = '';
        for (const otherPeer of room.peers.values()) {
          const found = otherPeer.producers.get(payload.producerId);
          if (found) {
            targetProducer = found;
            producerOwnerId = otherPeer.userId;
            break;
          }
        }

        if (!targetProducer) {
          ack?.({ ok: false, error: 'Producer not found' });
          return;
        }

        const consumer = await createPeerConsumer({
          router: room.router,
          transport: peer.recvTransport,
          producer: targetProducer,
          rtpCapabilities: payload.rtpCapabilities,
          consumerUserId: userId,
        });

        peer.consumers.set(consumer.id, consumer);

        consumer.on('transportclose', () => {
          peer.consumers.delete(consumer.id);
        });
        consumer.on('producerclose', () => {
          peer.consumers.delete(consumer.id);
          socket.emit(MEDIASOUP_EVENTS.PRODUCER_CLOSED, {
            producerId: targetProducer!.id,
            peerId: producerOwnerId,
          });
        });

        ack?.({
          ok: true,
          params: {
            id: consumer.id,
            producerId: targetProducer.id,
            kind: consumer.kind,
            rtpParameters: consumer.rtpParameters,
            peerId: producerOwnerId,
            source: (targetProducer.appData?.source as string) || consumer.kind,
          },
        });
      } catch (err) {
        console.error('[Mediasoup CONSUME Error]', err);
        ack?.({ ok: false, error: 'Failed to consume media' });
      }
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.RESUME_CONSUMER,
    async (
      payload: { roomId: string; consumerId: string },
      ack?: (res: { ok: boolean }) => void
    ) => {
      const room = roomManager.getRoom(payload?.roomId);
      const peer = room?.peers.get(userId);
      const consumer = peer?.consumers.get(payload?.consumerId);
      if (consumer) {
        await consumer.resume();
        ack?.({ ok: true });
      } else {
        ack?.({ ok: false });
      }
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.PAUSE_PRODUCER,
    async (payload: { roomId: string; producerId: string }) => {
      const room = roomManager.getRoom(payload?.roomId);
      const peer = room?.peers.get(userId);
      const producer = peer?.producers.get(payload?.producerId);
      if (!room || !peer || !producer) return;

      await producer.pause();
      if (producer.appData?.source === 'mic') peer.audioMuted = true;
      if (producer.appData?.source === 'camera') peer.videoMuted = true;

      io.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.PEER_STATE_CHANGED, {
        roomId: room.roomId,
        userId,
        audioMuted: peer.audioMuted,
        videoMuted: peer.videoMuted,
        screenSharing: peer.screenSharing,
        connectionState: peer.connectionState,
      });
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.RESUME_PRODUCER,
    async (payload: { roomId: string; producerId: string }) => {
      const room = roomManager.getRoom(payload?.roomId);
      const peer = room?.peers.get(userId);
      const producer = peer?.producers.get(payload?.producerId);
      if (!room || !peer || !producer) return;

      await producer.resume();
      if (producer.appData?.source === 'mic') peer.audioMuted = false;
      if (producer.appData?.source === 'camera') peer.videoMuted = false;

      io.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.PEER_STATE_CHANGED, {
        roomId: room.roomId,
        userId,
        audioMuted: peer.audioMuted,
        videoMuted: peer.videoMuted,
        screenSharing: peer.screenSharing,
        connectionState: peer.connectionState,
      });
    }
  );

  socket.on(
    MEDIASOUP_EVENTS.CLOSE_PRODUCER,
    (payload: { roomId: string; producerId: string }) => {
      const room = roomManager.getRoom(payload?.roomId);
      const peer = room?.peers.get(userId);
      const producer = peer?.producers.get(payload?.producerId);
      if (!room || !peer || !producer) return;

      const source = producer.appData?.source;
      producer.close();
      peer.producers.delete(producer.id);
      if (source === 'screen') peer.screenSharing = false;
      if (source === 'camera') peer.videoMuted = true;
      if (source === 'mic') peer.audioMuted = true;

      io.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.PRODUCER_CLOSED, {
        producerId: producer.id,
        peerId: userId,
      });
      io.to(`ms:${room.roomId}`).emit(MEDIASOUP_EVENTS.PEER_STATE_CHANGED, {
        roomId: room.roomId,
        userId,
        audioMuted: peer.audioMuted,
        videoMuted: peer.videoMuted,
        screenSharing: peer.screenSharing,
        connectionState: peer.connectionState,
      });
    }
  );

  socket.on(MEDIASOUP_EVENTS.LEAVE_ROOM, async (payload: { roomId: string }) => {
    const roomId = payload?.roomId || socket.data.currentRoomId;
    if (!roomId) return;
    socket.leave(`ms:${roomId}`);
    socket.data.currentRoomId = undefined;
    await roomManager.removePeer(roomId, userId, io);
  });

  socket.on('disconnect', async () => {
    const roomId = socket.data.currentRoomId;
    if (roomId) {
      await roomManager.removePeer(roomId, userId, io);
    }
  });
}
