import type { types as mediasoupTypes } from 'mediasoup';
import type { Server } from 'socket.io';
import { mediaConfig, workerManager } from '../workers/workerManager';
import { CallModel } from '../../server/models/Call';
import { MEDIASOUP_EVENTS } from '../../shared/constants';
import type { MediasoupPeerInfo, MediasoupProducerInfo } from '../../shared/types';

export interface RoomPeer {
  userId: string;
  socketId: string;
  fullName: string;
  username: string;
  profilePicture: string | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  connectionState: string;
  sendTransport?: mediasoupTypes.WebRtcTransport;
  recvTransport?: mediasoupTypes.WebRtcTransport;
  producers: Map<string, mediasoupTypes.Producer>;
  consumers: Map<string, mediasoupTypes.Consumer>;
}

export interface MediaRoom {
  roomId: string;
  conversationId: string | null;
  callId: string | null;
  router: mediasoupTypes.Router;
  audioLevelObserver: mediasoupTypes.AudioLevelObserver;
  peers: Map<string, RoomPeer>;
  createdAt: Date;
}

class RoomManager {
  private rooms = new Map<string, MediaRoom>();

  async getOrCreateRoom(
    roomId: string,
    io: Server,
    meta?: { conversationId?: string | null; callId?: string | null }
  ): Promise<MediaRoom> {
    const existing = this.rooms.get(roomId);
    if (existing) return existing;

    const worker = workerManager.getNextWorker();
    const router = await worker.createRouter({ mediaCodecs: mediaConfig.mediaCodecs });
    const audioLevelObserver = await router.createAudioLevelObserver({
      maxEntries: 2,
      threshold: -68,
      interval: 550,
    });

    const room: MediaRoom = {
      roomId,
      conversationId: meta?.conversationId ?? null,
      callId: meta?.callId ?? null,
      router,
      audioLevelObserver,
      peers: new Map(),
      createdAt: new Date(),
    };

    audioLevelObserver.on('volumes', (volumes) => {
      const top = volumes[0];
      if (!top) return;
      const producerUserId = top.producer.appData?.userId as string | undefined;
      if (producerUserId) {
        io.to(`ms:${roomId}`).emit(MEDIASOUP_EVENTS.ACTIVE_SPEAKER, {
          roomId,
          userId: producerUserId,
          volume: top.volume,
        });
      }
    });

    audioLevelObserver.on('silence', () => {
      io.to(`ms:${roomId}`).emit(MEDIASOUP_EVENTS.ACTIVE_SPEAKER, {
        roomId,
        userId: null,
        volume: -127,
      });
    });

    this.rooms.set(roomId, room);
    console.log(`[Mediasoup] Created room ${roomId} on worker`);
    return room;
  }

  getRoom(roomId: string): MediaRoom | undefined {
    return this.rooms.get(roomId);
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  listRoomProducers(room: MediaRoom, excludeUserId?: string): MediasoupProducerInfo[] {
    const list: MediasoupProducerInfo[] = [];
    for (const peer of room.peers.values()) {
      if (excludeUserId && peer.userId === excludeUserId) continue;
      for (const producer of peer.producers.values()) {
        list.push({
          producerId: producer.id,
          peerId: peer.userId,
          kind: producer.kind,
          source: (producer.appData?.source as 'mic' | 'camera' | 'screen') || (producer.kind === 'audio' ? 'mic' : 'camera'),
        });
      }
    }
    return list;
  }

  listRoomPeers(room: MediaRoom): MediasoupPeerInfo[] {
    return Array.from(room.peers.values()).map((p) => ({
      userId: p.userId,
      fullName: p.fullName,
      username: p.username,
      profilePicture: p.profilePicture,
      audioMuted: p.audioMuted,
      videoMuted: p.videoMuted,
      screenSharing: p.screenSharing,
      connectionState: p.connectionState,
    }));
  }

  async removePeer(roomId: string, userId: string, io: Server): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const peer = room.peers.get(userId);
    if (!peer) return;

    for (const consumer of peer.consumers.values()) {
      consumer.close();
    }
    peer.consumers.clear();

    for (const producer of peer.producers.values()) {
      producer.close();
      io.to(`ms:${roomId}`).emit(MEDIASOUP_EVENTS.PRODUCER_CLOSED, {
        producerId: producer.id,
        peerId: userId,
      });
    }
    peer.producers.clear();

    peer.sendTransport?.close();
    peer.recvTransport?.close();

    room.peers.delete(userId);
    io.to(`ms:${roomId}`).emit(MEDIASOUP_EVENTS.PEER_LEFT, { roomId, userId });

    if (room.peers.size === 0) {
      await this.closeRoom(roomId, io);
    }
  }

  async closeRoom(roomId: string, io: Server): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;

    room.audioLevelObserver.close();
    room.router.close();
    this.rooms.delete(roomId);

    if (room.callId) {
      try {
        const now = new Date();
        const duration = Math.max(0, Math.round((now.getTime() - room.createdAt.getTime()) / 1000));
        await CallModel.findByIdAndUpdate(room.callId, {
          status: 'ended',
          endedAt: now,
          duration,
        });
      } catch (err) {
        console.error('[Mediasoup] Failed updating CallModel on room close:', err);
      }
    }

    io.to(`ms:${roomId}`).emit(MEDIASOUP_EVENTS.ROOM_CLOSED, { roomId });
    console.log(`[Mediasoup] Closed empty room ${roomId}`);
  }
}

export const roomManager = new RoomManager();
