'use client';

import React from 'react';
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Users,
  Video,
} from 'lucide-react';
import type { CallDTO, CallType, PublicUserDTO } from '@shared/types';
import { Avatar } from './Avatar';

interface CallsPanelProps {
  selfUserId: string;
  calls: CallDTO[];
  onStartPrivateCall: (peer: PublicUserDTO, callType: CallType) => void;
  onJoinGroupCall: (call: CallDTO) => void;
}

function formatCallDuration(secs: number): string {
  if (!secs) return '';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function CallsPanel({
  selfUserId,
  calls,
  onStartPrivateCall,
  onJoinGroupCall,
}: CallsPanelProps) {
  if (calls.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-[var(--text-muted)]">
        No recent calls yet. Start a voice or video call from any contact or group.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
      {calls.map((call) => {
        const isOutgoing = call.callerId === selfUserId;
        const isMissed = call.status === 'missed' || call.status === 'rejected' || call.status === 'busy';
        const peer =
          call.callMode === 'private'
            ? call.participants.find((p) => p.id !== selfUserId) || call.caller
            : null;
        const label =
          call.callMode === 'group'
            ? `Group Call (${call.participants.length})`
            : peer?.fullName || 'Unknown';

        return (
          <div
            key={call.id}
            className="px-3.5 py-3 hover:bg-[var(--bg-hover)]/60 flex items-center justify-between gap-2 transition-colors"
          >
            <div className="flex items-center gap-3 flex-1 min-w-0">
              {call.callMode === 'group' ? (
                <div className="h-11 w-11 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" />
                </div>
              ) : (
                <Avatar src={peer?.profilePicture} name={label} size="md" isOnline={peer?.isOnline} />
              )}

              <div className="flex-1 min-w-0">
                <div
                  className={`text-sm font-medium truncate ${
                    isMissed && !isOutgoing ? 'text-[var(--danger)]' : ''
                  }`}
                >
                  {label}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  {isMissed ? (
                    <PhoneMissed className="h-3 w-3 text-[var(--danger)]" />
                  ) : isOutgoing ? (
                    <PhoneOutgoing className="h-3 w-3 text-[var(--accent)]" />
                  ) : (
                    <PhoneIncoming className="h-3 w-3 text-[var(--accent)]" />
                  )}
                  <span className="capitalize">{call.status}</span>
                  {call.duration > 0 && (
                    <span className="tabular-nums">· {formatCallDuration(call.duration)}</span>
                  )}
                  <span>
                    ·{' '}
                    {new Date(call.startedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            </div>

            {call.callMode === 'group' ? (
              <button
                onClick={() => onJoinGroupCall(call)}
                className="h-8 px-2.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-medium cursor-pointer shrink-0"
              >
                {call.status === 'active' ? 'Join' : 'Call'}
              </button>
            ) : (
              peer && (
                <button
                  onClick={() => onStartPrivateCall(peer, call.callType)}
                  className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center cursor-pointer shrink-0"
                  aria-label={`Call ${label}`}
                >
                  {call.callType === 'video' ? (
                    <Video className="h-4 w-4" />
                  ) : (
                    <Phone className="h-4 w-4" />
                  )}
                </button>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
