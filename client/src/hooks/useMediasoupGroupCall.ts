'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Device, types as mediasoupTypes } from 'mediasoup-client';
import type { Socket } from 'socket.io-client';
import { MEDIASOUP_EVENTS } from '@shared/constants';
import type {
  CallType,
  IceServerConfig,
  MediasoupPeerInfo,
  MediasoupProducerInfo,
} from '@shared/types';
import { apiFetch } from '@/lib/api';
import { connectMediasoupSocket } from '@/lib/socket';

export interface GroupParticipantMedia {
  peer: MediasoupPeerInfo;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  audioStream: MediaStream | null;
}

export interface GroupCallState {
  active: boolean;
  joining: boolean;
  roomId: string | null;
  conversationId: string | null;
  title: string;
  callType: CallType;
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  activeSpeakerId: string | null;
  participants: Record<string, GroupParticipantMedia>;
  duration: number;
  error: string | null;
}

const initialGroupState: GroupCallState = {
  active: false,
  joining: false,
  roomId: null,
  conversationId: null,
  title: '',
  callType: 'video',
  localCameraStream: null,
  localScreenStream: null,
  audioMuted: false,
  videoMuted: false,
  screenSharing: false,
  activeSpeakerId: null,
  participants: {},
  duration: 0,
  error: null,
};

export function useMediasoupGroupCall(selfUserId: string | null) {
  const [state, setState] = useState<GroupCallState>(initialGroupState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const msSocketRef = useRef<Socket | null>(null);
  const deviceRef = useRef<Device | null>(null);
  const sendTransportRef = useRef<mediasoupTypes.Transport | null>(null);
  const recvTransportRef = useRef<mediasoupTypes.Transport | null>(null);
  const producersRef = useRef<Map<string, mediasoupTypes.Producer>>(new Map());
  const consumersRef = useRef<Map<string, mediasoupTypes.Consumer>>(new Map());
  const producerToConsumerRef = useRef<Map<string, { consumerId: string; peerId: string; source: string }>>(
    new Map()
  );
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanupResources = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    for (const p of producersRef.current.values()) {
      p.close();
    }
    producersRef.current.clear();
    for (const c of consumersRef.current.values()) {
      c.close();
    }
    consumersRef.current.clear();
    producerToConsumerRef.current.clear();

    sendTransportRef.current?.close();
    recvTransportRef.current?.close();
    sendTransportRef.current = null;
    recvTransportRef.current = null;
    deviceRef.current = null;

    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getTracks()) t.stop();
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      for (const t of screenStreamRef.current.getTracks()) t.stop();
      screenStreamRef.current = null;
    }

    if (msSocketRef.current) {
      msSocketRef.current.removeAllListeners();
      msSocketRef.current = null;
    }
  }, []);

  const leaveGroupCall = useCallback(() => {
    const socket = msSocketRef.current;
    const roomId = stateRef.current.roomId;
    if (socket && roomId) {
      socket.emit(MEDIASOUP_EVENTS.LEAVE_ROOM, { roomId });
    }
    cleanupResources();
    setState(initialGroupState);
  }, [cleanupResources]);

  const consumeProducer = useCallback(
    async (roomId: string, info: MediasoupProducerInfo) => {
      const socket = msSocketRef.current;
      const device = deviceRef.current;
      const recvTransport = recvTransportRef.current;
      if (!socket || !device || !recvTransport) return;
      if (info.peerId === selfUserId) return;

      const res = await new Promise<{
        ok: boolean;
        params?: {
          id: string;
          producerId: string;
          kind: mediasoupTypes.MediaKind;
          rtpParameters: mediasoupTypes.RtpParameters;
          peerId: string;
          source: string;
        };
      }>((resolve) => {
        socket.emit(
          MEDIASOUP_EVENTS.CONSUME,
          {
            roomId,
            producerId: info.producerId,
            rtpCapabilities: device.rtpCapabilities,
          },
          resolve
        );
      });

      if (!res.ok || !res.params) return;

      const consumer = await recvTransport.consume({
        id: res.params.id,
        producerId: res.params.producerId,
        kind: res.params.kind,
        rtpParameters: res.params.rtpParameters,
      });

      consumersRef.current.set(consumer.id, consumer);
      producerToConsumerRef.current.set(res.params.producerId, {
        consumerId: consumer.id,
        peerId: res.params.peerId,
        source: res.params.source,
      });

      await new Promise((resolve) => {
        socket.emit(
          MEDIASOUP_EVENTS.RESUME_CONSUMER,
          { roomId, consumerId: consumer.id },
          resolve
        );
      });

      const stream = new MediaStream([consumer.track]);
      const peerId = res.params.peerId;
      const source = res.params.source;

      setState((prev) => {
        const existing = prev.participants[peerId];
        if (!existing) return prev;
        return {
          ...prev,
          participants: {
            ...prev.participants,
            [peerId]: {
              ...existing,
              audioStream: consumer.kind === 'audio' ? stream : existing.audioStream,
              cameraStream:
                consumer.kind === 'video' && source !== 'screen' ? stream : existing.cameraStream,
              screenStream:
                consumer.kind === 'video' && source === 'screen' ? stream : existing.screenStream,
            },
          },
        };
      });
    },
    [selfUserId]
  );

  const joinGroupCall = useCallback(
    async (params: {
      roomId: string;
      conversationId: string | null;
      title: string;
      callType: CallType;
    }) => {
      if (stateRef.current.active || stateRef.current.joining) return;
      setState({
        ...initialGroupState,
        joining: true,
        roomId: params.roomId,
        conversationId: params.conversationId,
        title: params.title,
        callType: params.callType,
      });

      try {
        const [socket, iceRes] = await Promise.all([
          connectMediasoupSocket(),
          apiFetch<{ iceServers: IceServerConfig[] }>('/api/ice-config'),
        ]);
        msSocketRef.current = socket;

        // Capture local camera/mic (fallback gracefully to audio-only or muted if denied)
        let localStream: MediaStream | null = null;
        let audioMuted = false;
        let videoMuted = params.callType === 'audio';
        try {
          localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video:
              params.callType === 'video'
                ? { width: { ideal: 960 }, height: { ideal: 540 } }
                : false,
          });
        } catch {
          audioMuted = true;
          videoMuted = true;
        }
        localStreamRef.current = localStream;

        const joinRes = await new Promise<{
          ok: boolean;
          rtpCapabilities?: mediasoupTypes.RtpCapabilities;
          peers?: MediasoupPeerInfo[];
          producers?: MediasoupProducerInfo[];
          error?: string;
        }>((resolve) => {
          socket.emit(
            MEDIASOUP_EVENTS.JOIN_ROOM,
            { roomId: params.roomId, audioMuted, videoMuted },
            resolve
          );
        });

        if (!joinRes.ok || !joinRes.rtpCapabilities) {
          throw new Error(joinRes.error || 'Unable to join media room');
        }

        const device = new Device();
        await device.load({ routerRtpCapabilities: joinRes.rtpCapabilities });
        deviceRef.current = device;

        // Build initial participant map
        const initialPeers: Record<string, GroupParticipantMedia> = {};
        for (const p of joinRes.peers || []) {
          if (p.userId === selfUserId) continue;
          initialPeers[p.userId] = {
            peer: p,
            cameraStream: null,
            screenStream: null,
            audioStream: null,
          };
        }

        setState((prev) => ({
          ...prev,
          active: true,
          joining: false,
          localCameraStream: localStream,
          audioMuted,
          videoMuted,
          participants: initialPeers,
        }));

        // Create Send & Recv Transports
        const createTransport = async (direction: 'send' | 'recv') => {
          const tRes = await new Promise<{
            ok: boolean;
            params?: {
              id: string;
              iceParameters: mediasoupTypes.IceParameters;
              iceCandidates: mediasoupTypes.IceCandidate[];
              dtlsParameters: mediasoupTypes.DtlsParameters;
            };
            error?: string;
          }>((resolve) => {
            socket.emit(
              MEDIASOUP_EVENTS.CREATE_WEBRTC_TRANSPORT,
              { roomId: params.roomId, direction },
              resolve
            );
          });
          if (!tRes.ok || !tRes.params) {
            throw new Error(tRes.error || `Failed to create ${direction} transport`);
          }
          const options = {
            ...tRes.params,
            iceServers: iceRes.iceServers as RTCIceServer[],
          };
          const transport =
            direction === 'send'
              ? device.createSendTransport(options)
              : device.createRecvTransport(options);

          transport.on('connect', ({ dtlsParameters }, callback, errback) => {
            socket.emit(
              MEDIASOUP_EVENTS.CONNECT_TRANSPORT,
              { roomId: params.roomId, transportId: transport.id, dtlsParameters },
              (res: { ok: boolean; error?: string }) => {
                if (res.ok) callback();
                else errback(new Error(res.error || 'Transport connect failed'));
              }
            );
          });

          if (direction === 'send') {
            transport.on('produce', ({ kind, rtpParameters, appData }, callback, errback) => {
              socket.emit(
                MEDIASOUP_EVENTS.PRODUCE,
                {
                  roomId: params.roomId,
                  transportId: transport.id,
                  kind,
                  rtpParameters,
                  source: appData?.source || (kind === 'audio' ? 'mic' : 'camera'),
                },
                (res: { ok: boolean; id?: string; error?: string }) => {
                  if (res.ok && res.id) callback({ id: res.id });
                  else errback(new Error(res.error || 'Produce failed'));
                }
              );
            });
          }

          return transport;
        };

        const [sendTransport, recvTransport] = await Promise.all([
          createTransport('send'),
          createTransport('recv'),
        ]);
        sendTransportRef.current = sendTransport;
        recvTransportRef.current = recvTransport;

        // Register room event listeners
        socket.on(MEDIASOUP_EVENTS.PEER_JOINED, (data: { peer: MediasoupPeerInfo }) => {
          if (data.peer.userId === selfUserId) return;
          setState((prev) => ({
            ...prev,
            participants: {
              ...prev.participants,
              [data.peer.userId]: {
                peer: data.peer,
                cameraStream: null,
                screenStream: null,
                audioStream: null,
              },
            },
          }));
        });

        socket.on(MEDIASOUP_EVENTS.PEER_LEFT, (data: { userId: string }) => {
          setState((prev) => {
            const copy = { ...prev.participants };
            delete copy[data.userId];
            return { ...prev, participants: copy };
          });
        });

        socket.on(MEDIASOUP_EVENTS.NEW_PRODUCER, async (info: MediasoupProducerInfo) => {
          await consumeProducer(params.roomId, info);
        });

        socket.on(
          MEDIASOUP_EVENTS.PRODUCER_CLOSED,
          (data: { producerId: string; peerId: string }) => {
            const mapped = producerToConsumerRef.current.get(data.producerId);
            if (mapped) {
              const consumer = consumersRef.current.get(mapped.consumerId);
              consumer?.close();
              consumersRef.current.delete(mapped.consumerId);
              producerToConsumerRef.current.delete(data.producerId);

              setState((prev) => {
                const existing = prev.participants[mapped.peerId];
                if (!existing) return prev;
                return {
                  ...prev,
                  participants: {
                    ...prev.participants,
                    [mapped.peerId]: {
                      ...existing,
                      audioStream: mapped.source === 'mic' ? null : existing.audioStream,
                      cameraStream: mapped.source === 'camera' ? null : existing.cameraStream,
                      screenStream: mapped.source === 'screen' ? null : existing.screenStream,
                    },
                  },
                };
              });
            }
          }
        );

        socket.on(
          MEDIASOUP_EVENTS.PEER_STATE_CHANGED,
          (data: {
            userId: string;
            audioMuted: boolean;
            videoMuted: boolean;
            screenSharing: boolean;
            connectionState: string;
          }) => {
            setState((prev) => {
              const existing = prev.participants[data.userId];
              if (!existing) return prev;
              return {
                ...prev,
                participants: {
                  ...prev.participants,
                  [data.userId]: {
                    ...existing,
                    peer: {
                      ...existing.peer,
                      audioMuted: data.audioMuted,
                      videoMuted: data.videoMuted,
                      screenSharing: data.screenSharing,
                      connectionState: data.connectionState,
                    },
                  },
                },
              };
            });
          }
        );

        socket.on(
          MEDIASOUP_EVENTS.ACTIVE_SPEAKER,
          (data: { userId: string | null }) => {
            setState((prev) => ({ ...prev, activeSpeakerId: data.userId }));
          }
        );

        socket.on(MEDIASOUP_EVENTS.ROOM_CLOSED, () => {
          cleanupResources();
          setState(initialGroupState);
        });

        // Produce local audio & video tracks
        if (localStream) {
          const audioTrack = localStream.getAudioTracks()[0];
          if (audioTrack) {
            const p = await sendTransport.produce({
              track: audioTrack,
              appData: { source: 'mic' },
            });
            producersRef.current.set('mic', p);
          }

          const videoTrack = localStream.getVideoTracks()[0];
          if (videoTrack) {
            const p = await sendTransport.produce({
              track: videoTrack,
              appData: { source: 'camera' },
            });
            producersRef.current.set('camera', p);
          }
        }

        // Consume all producers already in the room
        for (const prod of joinRes.producers || []) {
          await consumeProducer(params.roomId, prod);
        }

        timerRef.current = setInterval(() => {
          setState((prev) => ({ ...prev, duration: prev.duration + 1 }));
        }, 1000);
      } catch (err) {
        cleanupResources();
        setState({
          ...initialGroupState,
          error: (err as Error).message || 'Failed to join conference',
        });
      }
    },
    [cleanupResources, consumeProducer, selfUserId]
  );

  const toggleMic = useCallback(() => {
    const socket = msSocketRef.current;
    const roomId = stateRef.current.roomId;
    const producer = producersRef.current.get('mic');
    if (!socket || !roomId || !producer) return;

    const nextMuted = !stateRef.current.audioMuted;
    if (nextMuted) {
      producer.pause();
      socket.emit(MEDIASOUP_EVENTS.PAUSE_PRODUCER, { roomId, producerId: producer.id });
    } else {
      producer.resume();
      socket.emit(MEDIASOUP_EVENTS.RESUME_PRODUCER, { roomId, producerId: producer.id });
    }
    setState((prev) => ({ ...prev, audioMuted: nextMuted }));
  }, []);

  const toggleCamera = useCallback(async () => {
    const socket = msSocketRef.current;
    const roomId = stateRef.current.roomId;
    const sendTransport = sendTransportRef.current;
    if (!socket || !roomId || !sendTransport) return;

    const existing = producersRef.current.get('camera');
    if (existing) {
      const nextMuted = !stateRef.current.videoMuted;
      if (nextMuted) {
        existing.pause();
        socket.emit(MEDIASOUP_EVENTS.PAUSE_PRODUCER, { roomId, producerId: existing.id });
      } else {
        existing.resume();
        socket.emit(MEDIASOUP_EVENTS.RESUME_PRODUCER, { roomId, producerId: existing.id });
      }
      setState((prev) => ({ ...prev, videoMuted: nextMuted }));
      return;
    }

    // If joined audio-only, acquire camera on demand
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 540 } },
      });
      const track = camStream.getVideoTracks()[0];
      if (!track) return;
      const producer = await sendTransport.produce({
        track,
        appData: { source: 'camera' },
      });
      producersRef.current.set('camera', producer);
      if (!localStreamRef.current) localStreamRef.current = new MediaStream();
      localStreamRef.current.addTrack(track);
      setState((prev) => ({
        ...prev,
        localCameraStream: new MediaStream(localStreamRef.current!.getTracks()),
        videoMuted: false,
      }));
    } catch {
      setState((prev) => ({ ...prev, error: 'Camera permission is required to enable video.' }));
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    const socket = msSocketRef.current;
    const roomId = stateRef.current.roomId;
    const producer = producersRef.current.get('screen');
    if (producer) {
      if (socket && roomId) {
        socket.emit(MEDIASOUP_EVENTS.CLOSE_PRODUCER, { roomId, producerId: producer.id });
      }
      producer.close();
      producersRef.current.delete('screen');
    }
    if (screenStreamRef.current) {
      for (const t of screenStreamRef.current.getTracks()) t.stop();
      screenStreamRef.current = null;
    }
    setState((prev) => ({ ...prev, screenSharing: false, localScreenStream: null }));
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (stateRef.current.screenSharing) {
      stopScreenShare();
      return;
    }
    const sendTransport = sendTransportRef.current;
    if (!sendTransport) return;

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;

      const producer = await sendTransport.produce({
        track: screenTrack,
        appData: { source: 'screen' },
      });
      producersRef.current.set('screen', producer);

      screenTrack.onended = () => {
        stopScreenShare();
      };

      setState((prev) => ({
        ...prev,
        screenSharing: true,
        localScreenStream: displayStream,
      }));
    } catch {
      // User cancelled screen share prompt
    }
  }, [stopScreenShare]);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    groupCall: state,
    joinGroupCall,
    leaveGroupCall,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
  };
}
