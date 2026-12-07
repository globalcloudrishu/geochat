'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@shared/constants';
import type { CallType, IceServerConfig, PublicUserDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';

export type PrivateCallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'active';

export interface ActivePrivateCallState {
  phase: PrivateCallPhase;
  callId: string | null;
  roomId: string | null;
  conversationId: string | null;
  callType: CallType;
  peer: PublicUserDTO | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  remoteAudioMuted: boolean;
  remoteVideoMuted: boolean;
  duration: number;
  connectionState: string;
  error: string | null;
  cameras: MediaDeviceInfo[];
  activeCameraId: string | null;
}

const initialState: ActivePrivateCallState = {
  phase: 'idle',
  callId: null,
  roomId: null,
  conversationId: null,
  callType: 'video',
  peer: null,
  localStream: null,
  remoteStream: null,
  audioMuted: false,
  videoMuted: false,
  remoteAudioMuted: false,
  remoteVideoMuted: false,
  duration: 0,
  connectionState: 'new',
  error: null,
  cameras: [],
  activeCameraId: null,
};

export function useWebRTCPrivateCall(socket: Socket | null, onCallHistoryRefresh?: () => void) {
  const [state, setState] = useState<ActivePrivateCallState>(initialState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingCandidatesRef.current = [];
  }, []);

  const resetCall = useCallback(
    (errorMessage: string | null = null) => {
      cleanupMedia();
      setState({
        ...initialState,
        error: errorMessage,
      });
      onCallHistoryRefresh?.();
    },
    [cleanupMedia, onCallHistoryRefresh]
  );

  const acquireLocalMedia = useCallback(async (callType: CallType, deviceId?: string) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video:
          callType === 'video'
            ? deviceId
              ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
              : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
            : false,
      });
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cameras = devices.filter((d) => d.kind === 'videoinput');
      const activeCameraId = stream.getVideoTracks()[0]?.getSettings().deviceId || null;

      localStreamRef.current = stream;
      setState((prev) => ({
        ...prev,
        localStream: stream,
        cameras,
        activeCameraId,
        error: null,
      }));
      return stream;
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone or camera permission was denied. Check browser site permissions.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No camera or microphone found on this device.'
            : 'Unable to access media devices.';
      setState((prev) => ({ ...prev, error: msg }));
      throw new Error(msg);
    }
  }, []);

  const createPeerConnection = useCallback(
    async (callId: string, targetUserId: string, stream: MediaStream) => {
      const { iceServers } = await apiFetch<{ iceServers: IceServerConfig[] }>('/api/ice-config');
      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      setState((prev) => ({ ...prev, remoteStream }));

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          for (const t of event.streams[0].getTracks()) {
            remoteStream.addTrack(t);
          }
        } else if (event.track) {
          remoteStream.addTrack(event.track);
        }
        setState((prev) => ({ ...prev, remoteStream: new MediaStream(remoteStream.getTracks()) }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, {
            callId,
            targetUserId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        const cs = pc.connectionState;
        setState((prev) => ({ ...prev, connectionState: cs }));
        if (cs === 'connected') {
          setState((prev) => ({ ...prev, phase: 'active' }));
          if (!timerRef.current) {
            timerRef.current = setInterval(() => {
              setState((prev) => ({ ...prev, duration: prev.duration + 1 }));
            }, 1000);
          }
        } else if (cs === 'disconnected') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        } else if (cs === 'failed') {
          socket?.emit(SOCKET_EVENTS.CALL_END, { callId });
          resetCall('Call connection lost due to network failure.');
        }
      };

      return pc;
    },
    [resetCall, socket]
  );

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingCandidatesRef.current];
    pendingCandidatesRef.current = [];
    for (const c of queued) {
      await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
  }, []);

  const startCall = useCallback(
    async (peer: PublicUserDTO, callType: CallType, conversationId: string | null) => {
      if (!socket || !socket.connected) {
        setState((prev) => ({ ...prev, error: 'Signaling server is disconnected.' }));
        return;
      }
      if (stateRef.current.phase !== 'idle') return;

      setState({
        ...initialState,
        phase: 'outgoing',
        callType,
        peer,
        conversationId,
      });

      let stream: MediaStream;
      try {
        stream = await acquireLocalMedia(callType);
      } catch (err) {
        resetCall((err as Error).message);
        return;
      }

      socket.emit(
        SOCKET_EVENTS.CALL_INITIATE,
        { targetUserId: peer.id, conversationId, callType },
        (res: { ok: boolean; callId?: string; roomId?: string; error?: string }) => {
          if (!res.ok || !res.callId) {
            resetCall(res.error || 'Could not place call.');
            return;
          }
          setState((prev) => ({
            ...prev,
            callId: res.callId!,
            roomId: res.roomId || null,
          }));
        }
      );
    },
    [acquireLocalMedia, resetCall, socket]
  );

  const acceptIncomingCall = useCallback(async () => {
    const current = stateRef.current;
    if (!socket || current.phase !== 'incoming' || !current.callId || !current.peer) return;

    setState((prev) => ({ ...prev, phase: 'connecting' }));
    let stream: MediaStream;
    try {
      stream = await acquireLocalMedia(current.callType);
    } catch (err) {
      socket.emit(SOCKET_EVENTS.CALL_REJECT, { callId: current.callId });
      resetCall((err as Error).message);
      return;
    }

    await createPeerConnection(current.callId, current.peer.id, stream);
    socket.emit(SOCKET_EVENTS.CALL_ACCEPT, { callId: current.callId });
  }, [acquireLocalMedia, createPeerConnection, resetCall, socket]);

  const rejectIncomingCall = useCallback(() => {
    const current = stateRef.current;
    if (socket && current.callId) {
      socket.emit(SOCKET_EVENTS.CALL_REJECT, { callId: current.callId });
    }
    resetCall();
  }, [resetCall, socket]);

  const endOrCancelCall = useCallback(() => {
    const current = stateRef.current;
    if (socket && current.callId) {
      if (current.phase === 'outgoing') {
        socket.emit(SOCKET_EVENTS.CALL_CANCEL, { callId: current.callId });
      } else {
        socket.emit(SOCKET_EVENTS.CALL_END, { callId: current.callId });
      }
    }
    resetCall();
  }, [resetCall, socket]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !stateRef.current.audioMuted;
    for (const t of stream.getAudioTracks()) {
      t.enabled = !nextMuted;
    }
    setState((prev) => ({ ...prev, audioMuted: nextMuted }));
    if (socket && stateRef.current.callId && stateRef.current.peer) {
      socket.emit(SOCKET_EVENTS.CALL_MEDIA_STATE, {
        callId: stateRef.current.callId,
        targetUserId: stateRef.current.peer.id,
        audioMuted: nextMuted,
        videoMuted: stateRef.current.videoMuted,
      });
    }
  }, [socket]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !stateRef.current.videoMuted;
    for (const t of stream.getVideoTracks()) {
      t.enabled = !nextMuted;
    }
    setState((prev) => ({ ...prev, videoMuted: nextMuted }));
    if (socket && stateRef.current.callId && stateRef.current.peer) {
      socket.emit(SOCKET_EVENTS.CALL_MEDIA_STATE, {
        callId: stateRef.current.callId,
        targetUserId: stateRef.current.peer.id,
        audioMuted: stateRef.current.audioMuted,
        videoMuted: nextMuted,
      });
    }
  }, [socket]);

  const switchCamera = useCallback(async () => {
    const current = stateRef.current;
    if (current.cameras.length < 2 || !localStreamRef.current || !pcRef.current) return;
    const currentIdx = current.cameras.findIndex((c) => c.deviceId === current.activeCameraId);
    const nextCam = current.cameras[(currentIdx + 1) % current.cameras.length];
    if (!nextCam) return;

    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: nextCam.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    const newVideoTrack = newStream.getVideoTracks()[0];
    if (!newVideoTrack) return;

    const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      await sender.replaceTrack(newVideoTrack);
    }

    for (const oldTrack of localStreamRef.current.getVideoTracks()) {
      oldTrack.stop();
      localStreamRef.current.removeTrack(oldTrack);
    }
    localStreamRef.current.addTrack(newVideoTrack);
    setState((prev) => ({
      ...prev,
      localStream: new MediaStream(localStreamRef.current!.getTracks()),
      activeCameraId: nextCam.deviceId,
    }));
  }, []);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  useEffect(() => {
    if (!socket) return;

    const onIncoming = (payload: {
      callId: string;
      roomId: string;
      conversationId: string | null;
      callType: CallType;
      caller: PublicUserDTO | null;
    }) => {
      if (stateRef.current.phase !== 'idle') {
        socket.emit(SOCKET_EVENTS.CALL_REJECT, { callId: payload.callId });
        return;
      }
      setState({
        ...initialState,
        phase: 'incoming',
        callId: payload.callId,
        roomId: payload.roomId,
        conversationId: payload.conversationId,
        callType: payload.callType,
        peer: payload.caller,
      });
    };

    const onAccepted = async (payload: { callId: string; calleeId: string }) => {
      const current = stateRef.current;
      if (current.callId !== payload.callId || !localStreamRef.current) return;
      setState((prev) => ({ ...prev, phase: 'connecting' }));
      const pc = await createPeerConnection(
        payload.callId,
        payload.calleeId,
        localStreamRef.current
      );
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit(SOCKET_EVENTS.CALL_OFFER, {
        callId: payload.callId,
        targetUserId: payload.calleeId,
        sdp: offer,
      });
    };

    const onOffer = async (payload: {
      callId: string;
      fromUserId: string;
      sdp: RTCSessionDescriptionInit;
    }) => {
      const pc = pcRef.current;
      if (!pc || stateRef.current.callId !== payload.callId) return;
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      await flushPendingCandidates(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit(SOCKET_EVENTS.CALL_ANSWER, {
        callId: payload.callId,
        targetUserId: payload.fromUserId,
        sdp: answer,
      });
    };

    const onAnswer = async (payload: {
      callId: string;
      fromUserId: string;
      sdp: RTCSessionDescriptionInit;
    }) => {
      const pc = pcRef.current;
      if (!pc || stateRef.current.callId !== payload.callId) return;
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      await flushPendingCandidates(pc);
    };

    const onIce = async (payload: {
      callId: string;
      candidate: RTCIceCandidateInit;
    }) => {
      if (stateRef.current.callId !== payload.callId) return;
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) {
        pendingCandidatesRef.current.push(payload.candidate);
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
    };

    const onRejected = (payload: { callId: string }) => {
      if (stateRef.current.callId === payload.callId) {
        resetCall('Call declined.');
      }
    };

    const onCancelled = (payload: { callId: string }) => {
      if (stateRef.current.callId === payload.callId) {
        resetCall();
      }
    };

    const onMissed = (payload: { callId: string }) => {
      if (stateRef.current.callId === payload.callId) {
        resetCall('No answer.');
      }
    };

    const onEnded = (payload: { callId: string }) => {
      if (stateRef.current.callId === payload.callId) {
        resetCall();
      }
    };

    const onMediaState = (payload: {
      callId: string;
      audioMuted: boolean;
      videoMuted: boolean;
    }) => {
      if (stateRef.current.callId === payload.callId) {
        setState((prev) => ({
          ...prev,
          remoteAudioMuted: payload.audioMuted,
          remoteVideoMuted: payload.videoMuted,
        }));
      }
    };

    socket.on(SOCKET_EVENTS.CALL_INCOMING, onIncoming);
    socket.on(SOCKET_EVENTS.CALL_ACCEPTED, onAccepted);
    socket.on(SOCKET_EVENTS.CALL_OFFER, onOffer);
    socket.on(SOCKET_EVENTS.CALL_ANSWER, onAnswer);
    socket.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, onIce);
    socket.on(SOCKET_EVENTS.CALL_REJECTED, onRejected);
    socket.on(SOCKET_EVENTS.CALL_CANCELLED, onCancelled);
    socket.on(SOCKET_EVENTS.CALL_MISSED, onMissed);
    socket.on(SOCKET_EVENTS.CALL_ENDED, onEnded);
    socket.on(SOCKET_EVENTS.CALL_MEDIA_STATE, onMediaState);

    return () => {
      socket.off(SOCKET_EVENTS.CALL_INCOMING, onIncoming);
      socket.off(SOCKET_EVENTS.CALL_ACCEPTED, onAccepted);
      socket.off(SOCKET_EVENTS.CALL_OFFER, onOffer);
      socket.off(SOCKET_EVENTS.CALL_ANSWER, onAnswer);
      socket.off(SOCKET_EVENTS.CALL_ICE_CANDIDATE, onIce);
      socket.off(SOCKET_EVENTS.CALL_REJECTED, onRejected);
      socket.off(SOCKET_EVENTS.CALL_CANCELLED, onCancelled);
      socket.off(SOCKET_EVENTS.CALL_MISSED, onMissed);
      socket.off(SOCKET_EVENTS.CALL_ENDED, onEnded);
      socket.off(SOCKET_EVENTS.CALL_MEDIA_STATE, onMediaState);
    };
  }, [createPeerConnection, flushPendingCandidates, resetCall, socket]);

  return {
    callState: state,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endOrCancelCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    clearError,
  };
}
