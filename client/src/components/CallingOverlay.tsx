'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { ActivePrivateCallState } from '@/hooks/useWebRTCPrivateCall';
import { Avatar } from './Avatar';

interface CallingOverlayProps {
  callState: ActivePrivateCallState;
  onAccept: () => void;
  onReject: () => void;
  onEndOrCancel: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onClearError: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallingOverlay({
  callState,
  onAccept,
  onReject,
  onEndOrCancel,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onClearError,
}: CallingOverlayProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (localVideoRef.current && callState.localStream) {
      localVideoRef.current.srcObject = callState.localStream;
    }
  }, [callState.localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && callState.remoteStream) {
      remoteVideoRef.current.srcObject = callState.remoteStream;
    }
    if (remoteAudioRef.current && callState.remoteStream) {
      remoteAudioRef.current.srcObject = callState.remoteStream;
    }
  }, [callState.remoteStream]);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Error Toast when idle
  if (callState.phase === 'idle') {
    if (!callState.error) return null;
    return (
      <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--danger)] shadow-lg text-sm">
        <span className="text-[var(--danger)] font-medium">{callState.error}</span>
        <button
          onClick={onClearError}
          aria-label="Dismiss error"
          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  // Incoming call card
  if (callState.phase === 'incoming') {
    return (
      <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-7 text-center shadow-2xl">
          <div className="flex justify-center">
            <Avatar
              src={callState.peer?.profilePicture}
              name={callState.peer?.fullName || 'Caller'}
              size="xl"
            />
          </div>
          <p className="mt-4 text-xs uppercase tracking-wider font-medium text-[var(--accent)]">
            Incoming {callState.callType === 'video' ? 'Video' : 'Voice'} Call
          </p>
          <h3 className="mt-1.5 text-xl font-semibold tracking-tight">
            {callState.peer?.fullName || 'Unknown Caller'}
          </h3>
          <p className="text-xs text-[var(--text-muted)] font-mono-code mt-0.5">
            @{callState.peer?.username}
          </p>
          <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium">
            <Lock className="h-3 w-3" />
            End-to-end encrypted
          </div>

          <div className="mt-8 flex items-center justify-center gap-6">
            <button
              onClick={onReject}
              className="h-14 w-14 rounded-full bg-[var(--danger)] hover:opacity-90 text-white flex items-center justify-center transition-opacity cursor-pointer"
              aria-label="Decline call"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
            <button
              onClick={onAccept}
              className="h-14 w-14 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Accept call"
            >
              {callState.callType === 'video' ? (
                <Video className="h-5 w-5" />
              ) : (
                <Phone className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isVideo = callState.callType === 'video';

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#0D1013] text-white flex flex-col justify-between select-none"
    >
      {/* Hidden audio element ensures remote audio plays in both voice & video modes */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-5 py-4 bg-gradient-to-b from-black/60 to-transparent">
        <div className="flex items-center gap-3">
          <Avatar
            src={callState.peer?.profilePicture}
            name={callState.peer?.fullName || 'Contact'}
            size="sm"
          />
          <div>
            <div className="text-sm font-semibold leading-tight">
              {callState.peer?.fullName || 'Call'}
            </div>
            <div className="text-xs text-white/70 tabular-nums">
              {callState.phase === 'outgoing'
                ? 'Ringing…'
                : callState.phase === 'connecting'
                  ? 'Connecting media…'
                  : formatDuration(callState.duration)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-emerald-300 text-[11px] font-medium">
            <Lock className="h-3 w-3" />
            End-to-end encrypted
          </span>
          {callState.remoteAudioMuted && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-xs">
              <MicOff className="h-3.5 w-3.5 text-red-400" /> Muted
            </span>
          )}
          {isVideo && (
            <button
              onClick={toggleFullscreen}
              className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Media Stage */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        {isVideo && callState.phase === 'active' && !callState.remoteVideoMuted ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center text-center px-6">
            <Avatar
              src={callState.peer?.profilePicture}
              name={callState.peer?.fullName || 'Contact'}
              size="xl"
            />
            <h2 className="mt-5 text-2xl font-semibold tracking-tight">
              {callState.peer?.fullName}
            </h2>
            <p className="mt-1.5 text-sm text-white/65 tabular-nums">
              {callState.phase === 'outgoing'
                ? 'Calling…'
                : callState.phase === 'connecting'
                  ? 'Establishing encrypted media…'
                  : callState.remoteVideoMuted
                    ? 'Camera turned off'
                    : `Voice call · ${formatDuration(callState.duration)}`}
            </p>
          </div>
        )}

        {/* Local Floating PiP Video */}
        {isVideo && callState.localStream && !callState.videoMuted && (
          <div className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 w-32 sm:w-48 aspect-video rounded-xl overflow-hidden border border-white/20 bg-black shadow-2xl">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover -scale-x-100"
            />
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <footer className="relative z-10 pb-8 pt-4 px-4 flex items-center justify-center gap-4 bg-gradient-to-t from-black/70 to-transparent">
        <button
          onClick={onToggleMute}
          className={`h-13 w-13 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            callState.audioMuted
              ? 'bg-white text-[#141413]'
              : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
          aria-label={callState.audioMuted ? 'Unmute microphone' : 'Mute microphone'}
        >
          {callState.audioMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </button>

        {isVideo && (
          <>
            <button
              onClick={onToggleCamera}
              className={`h-13 w-13 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                callState.videoMuted
                  ? 'bg-white text-[#141413]'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              aria-label={callState.videoMuted ? 'Turn camera on' : 'Turn camera off'}
            >
              {callState.videoMuted ? (
                <VideoOff className="h-5 w-5" />
              ) : (
                <Video className="h-5 w-5" />
              )}
            </button>

            {callState.cameras.length > 1 && (
              <button
                onClick={onSwitchCamera}
                className="h-13 w-13 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Switch camera"
              >
                <RefreshCw className="h-5 w-5" />
              </button>
            )}
          </>
        )}

        <button
          onClick={onEndOrCancel}
          className="h-13 px-7 rounded-full bg-[var(--danger)] hover:opacity-90 text-white font-medium text-sm flex items-center gap-2 transition-opacity cursor-pointer"
          aria-label="End call"
        >
          <PhoneOff className="h-5 w-5" />
          <span className="hidden sm:inline">
            {callState.phase === 'outgoing' ? 'Cancel' : 'End'}
          </span>
        </button>
      </footer>
    </div>
  );
}
