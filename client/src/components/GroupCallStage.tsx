'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
  UserPlus,
} from 'lucide-react';
import type { GroupCallState, GroupParticipantMedia } from '@/hooks/useMediasoupGroupCall';
import type { UserDTO } from '@shared/types';
import { Avatar } from './Avatar';

interface GroupCallStageProps {
  selfUser: UserDTO;
  groupCall: GroupCallState;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onLeave: () => void;
  onInviteMore?: () => void;
}

function StreamVideo({
  stream,
  muted = false,
  mirror = false,
  contain = false,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  contain?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  if (!stream) return null;
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full ${contain ? 'object-contain' : 'object-cover'} ${
        mirror ? '-scale-x-100' : ''
      }`}
    />
  );
}

function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  if (!stream) return null;
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function GroupCallStage({
  selfUser,
  groupCall,
  onToggleMic,
  onToggleCamera,
  onToggleScreenShare,
  onLeave,
  onInviteMore,
}: GroupCallStageProps) {
  const [showParticipants, setShowParticipants] = useState(false);

  if (!groupCall.active && !groupCall.joining && !groupCall.error) return null;

  if (groupCall.error && !groupCall.active) {
    return (
      <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 max-w-sm w-full text-center">
          <h3 className="text-base font-semibold">Unable to join conference</h3>
          <p className="mt-2 text-sm text-[var(--danger)]">{groupCall.error}</p>
          <button
            onClick={onLeave}
            className="mt-5 px-5 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const remoteList: GroupParticipantMedia[] = Object.values(groupCall.participants);
  const totalCount = 1 + remoteList.length;

  // Check if anyone is sharing a screen
  const activeScreenShare =
    groupCall.screenSharing && groupCall.localScreenStream
      ? { name: `${selfUser.fullName} (Your Screen)`, stream: groupCall.localScreenStream }
      : remoteList.find((p) => p.screenStream)?.screenStream
        ? {
            name: `${remoteList.find((p) => p.screenStream)!.peer.fullName}'s Screen`,
            stream: remoteList.find((p) => p.screenStream)!.screenStream!,
          }
        : null;

  const gridClass =
    totalCount <= 1
      ? 'grid-cols-1 max-w-3xl mx-auto'
      : totalCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : totalCount <= 4
          ? 'grid-cols-1 sm:grid-cols-2'
          : totalCount <= 6
            ? 'grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';

  return (
    <div className="fixed inset-0 z-50 bg-[#0D1013] text-white flex flex-col">
      {/* Remote audio tracks */}
      {remoteList.map((p) => (
        <RemoteAudio key={`aud-${p.peer.userId}`} stream={p.audioStream} />
      ))}

      {/* Top Conference Header */}
      <header className="h-14 px-5 border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)] shrink-0" />
          <div className="truncate">
            <h2 className="text-sm font-semibold truncate">{groupCall.title || 'Group Call'}</h2>
          </div>
          <span className="text-xs text-white/60 font-mono-code tabular-nums">
            {groupCall.joining ? 'Connecting SFU…' : formatTime(groupCall.duration)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-emerald-300 text-[11px] font-medium">
            <Lock className="h-3 w-3" />
            Encrypted DTLS-SRTP
          </span>
          {onInviteMore && (
            <button
              onClick={onInviteMore}
              className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Invite</span>
            </button>
          )}
          <button
            onClick={() => setShowParticipants((v) => !v)}
            className={`h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              showParticipants ? 'bg-[var(--accent)] text-white' : 'bg-white/10 hover:bg-white/15'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span className="tabular-nums">{totalCount}</span>
          </button>
        </div>
      </header>

      {/* Main Stage + Optional Participant Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-4">
          {activeScreenShare && (
            <div className="relative w-full h-[55vh] rounded-xl overflow-hidden bg-black border border-white/15 shrink-0">
              <StreamVideo stream={activeScreenShare.stream} muted contain />
              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-black/70 text-xs font-medium">
                {activeScreenShare.name}
              </div>
            </div>
          )}

          <div className={`grid gap-3 flex-1 w-full ${gridClass}`}>
            {/* Self Tile */}
            <div
              className={`relative rounded-xl overflow-hidden bg-[#171B21] border min-h-[190px] flex items-center justify-center ${
                groupCall.activeSpeakerId === selfUser.id
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40'
                  : 'border-white/10'
              }`}
            >
              {groupCall.localCameraStream && !groupCall.videoMuted ? (
                <StreamVideo stream={groupCall.localCameraStream} muted mirror />
              ) : (
                <Avatar src={selfUser.profilePicture} name={selfUser.fullName} size="xl" />
              )}

              <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-md bg-black/65 text-xs font-medium truncate">
                  {selfUser.fullName} (You)
                </span>
                <div className="flex items-center gap-1">
                  {groupCall.audioMuted && (
                    <span className="p-1.5 rounded-md bg-red-500/85">
                      <MicOff className="h-3 w-3" />
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Remote Participant Tiles */}
            {remoteList.map((p) => {
              const isSpeaking = groupCall.activeSpeakerId === p.peer.userId;
              const showCam = Boolean(p.cameraStream) && !p.peer.videoMuted;
              return (
                <div
                  key={p.peer.userId}
                  className={`relative rounded-xl overflow-hidden bg-[#171B21] border min-h-[190px] flex items-center justify-center ${
                    isSpeaking
                      ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40'
                      : 'border-white/10'
                  }`}
                >
                  {showCam ? (
                    <StreamVideo stream={p.cameraStream} />
                  ) : (
                    <Avatar src={p.peer.profilePicture} name={p.peer.fullName} size="xl" />
                  )}

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-md bg-black/65 text-xs font-medium truncate">
                      {p.peer.fullName}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-black/60 text-[10px] text-white/70">
                        {p.peer.connectionState === 'connected' ? 'HD' : p.peer.connectionState}
                      </span>
                      {p.peer.audioMuted && (
                        <span className="p-1.5 rounded-md bg-red-500/85">
                          <MicOff className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Participant Roster Drawer */}
        {showParticipants && (
          <aside className="w-72 border-l border-white/10 bg-[#12161B] p-4 overflow-y-auto shrink-0">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60 mb-3">
              Participants ({totalCount})
            </h3>
            <ul className="space-y-2.5">
              <li className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar src={selfUser.profilePicture} name={selfUser.fullName} size="sm" />
                  <span className="truncate">{selfUser.fullName} (You)</span>
                </div>
                {groupCall.audioMuted ? (
                  <MicOff className="h-3.5 w-3.5 text-red-400 shrink-0" />
                ) : (
                  <Mic className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                )}
              </li>
              {remoteList.map((p) => (
                <li key={p.peer.userId} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={p.peer.profilePicture} name={p.peer.fullName} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate">{p.peer.fullName}</div>
                      <div className="text-[11px] text-white/50">{p.peer.connectionState}</div>
                    </div>
                  </div>
                  {p.peer.audioMuted ? (
                    <MicOff className="h-3.5 w-3.5 text-red-400 shrink-0" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      {/* Bottom Controls */}
      <footer className="h-20 border-t border-white/10 px-4 flex items-center justify-center gap-3 sm:gap-4 shrink-0">
        <button
          onClick={onToggleMic}
          className={`h-12 px-4 rounded-full inline-flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
            groupCall.audioMuted
              ? 'bg-white text-[#141413]'
              : 'bg-white/12 hover:bg-white/20 text-white'
          }`}
          aria-label={groupCall.audioMuted ? 'Unmute mic' : 'Mute mic'}
        >
          {groupCall.audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          <span className="hidden sm:inline">{groupCall.audioMuted ? 'Unmute' : 'Mute'}</span>
        </button>

        <button
          onClick={onToggleCamera}
          className={`h-12 px-4 rounded-full inline-flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
            groupCall.videoMuted
              ? 'bg-white text-[#141413]'
              : 'bg-white/12 hover:bg-white/20 text-white'
          }`}
          aria-label={groupCall.videoMuted ? 'Turn camera on' : 'Turn camera off'}
        >
          {groupCall.videoMuted ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
          <span className="hidden sm:inline">{groupCall.videoMuted ? 'Start Video' : 'Stop Video'}</span>
        </button>

        <button
          onClick={onToggleScreenShare}
          className={`h-12 px-4 rounded-full inline-flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
            groupCall.screenSharing
              ? 'bg-[var(--accent)] text-white'
              : 'bg-white/12 hover:bg-white/20 text-white'
          }`}
          aria-label={groupCall.screenSharing ? 'Stop sharing screen' : 'Share screen'}
        >
          <MonitorUp className="h-4 w-4" />
          <span className="hidden sm:inline">
            {groupCall.screenSharing ? 'Stop Share' : 'Share Screen'}
          </span>
        </button>

        <button
          onClick={onLeave}
          className="h-12 px-5 rounded-full bg-[var(--danger)] hover:opacity-90 text-white inline-flex items-center gap-2 text-xs font-medium transition-opacity cursor-pointer"
          aria-label="Leave call"
        >
          <PhoneOff className="h-4 w-4" />
          <span>Leave</span>
        </button>
      </footer>
    </div>
  );
}
