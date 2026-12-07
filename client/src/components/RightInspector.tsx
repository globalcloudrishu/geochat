'use client';

import React, { useState } from 'react';
import { Lock, Phone, ShieldBan, UserPlus, Users, Video, X } from 'lucide-react';
import type {
  CallType,
  ContactDTO,
  ConversationDTO,
  MessageDTO,
  PublicUserDTO,
  UserDTO,
} from '@shared/types';
import { Avatar } from './Avatar';
import { EncryptionModal } from './EncryptionModal';

interface RightInspectorProps {
  selfUser: UserDTO;
  conversation: ConversationDTO;
  messages: MessageDTO[];
  contacts: ContactDTO[];
  onClose: () => void;
  onStartPrivateCall: (peer: PublicUserDTO, callType: CallType) => void;
  onStartGroupCall: (callType: CallType) => void;
  onAddContact: (user: PublicUserDTO) => Promise<void>;
  onToggleBlock: (contact: ContactDTO) => Promise<void>;
}

export function RightInspector({
  selfUser,
  conversation,
  messages,
  contacts,
  onClose,
  onStartPrivateCall,
  onStartGroupCall,
  onAddContact,
  onToggleBlock,
}: RightInspectorProps) {
  const isGroup = conversation.type === 'group';
  const [showEncryptionModal, setShowEncryptionModal] = useState(false);
  const peer = !isGroup
    ? conversation.participants.find((p) => p.id !== selfUser.id) || conversation.participants[0]
    : null;
  const savedContact = peer ? contacts.find((c) => c.contactUserId === peer.id) : null;

  const sharedImages = messages
    .flatMap((m) => (m.isDeleted ? [] : m.attachments))
    .filter((a) => a.kind === 'image')
    .slice(-9)
    .reverse();

  return (
    <aside className="w-full md:w-80 border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col h-full shrink-0 overflow-y-auto">
      <div className="h-16 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
        <span className="text-sm font-semibold">
          {isGroup ? 'Group Details' : 'Contact Info'}
        </span>
        <button
          onClick={onClose}
          aria-label="Close details"
          className="h-8 w-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-5 border-b border-[var(--border-hairline)] flex flex-col items-center text-center">
        <Avatar
          src={isGroup ? conversation.groupImage : peer?.profilePicture}
          name={isGroup ? conversation.groupName || 'Group' : peer?.fullName || 'User'}
          size="xl"
          isOnline={!isGroup && Boolean(peer?.isOnline)}
        />
        <h3 className="mt-3 text-base font-semibold">
          {isGroup ? conversation.groupName : peer?.fullName}
        </h3>
        {!isGroup && peer && (
          <>
            <p className="text-xs text-[var(--text-muted)] font-mono-code mt-0.5">
              @{peer.username}
            </p>
            {peer.phoneNumber && (
              <p className="text-xs text-[var(--text-secondary)] font-mono-code mt-1">
                {peer.phoneNumber}
              </p>
            )}
            {peer.about && (
              <p className="text-xs text-[var(--text-secondary)] mt-2 max-w-[220px]">
                {peer.about}
              </p>
            )}
          </>
        )}
        {isGroup && (
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {conversation.groupDescription || `${conversation.participants.length} participants`}
          </p>
        )}

        <div className="mt-4 flex items-center gap-2">
          <button
            onClick={() => {
              if (isGroup) onStartGroupCall('audio');
              else if (peer) onStartPrivateCall(peer, 'audio');
            }}
            className="h-9 px-3.5 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Phone className="h-3.5 w-3.5" /> Audio
          </button>
          <button
            onClick={() => {
              if (isGroup) onStartGroupCall('video');
              else if (peer) onStartPrivateCall(peer, 'video');
            }}
            className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Video className="h-3.5 w-3.5" /> Video
          </button>
        </div>

        {!isGroup && peer && !savedContact && (
          <button
            onClick={() => onAddContact(peer)}
            className="mt-3 text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" /> Save to Contacts
          </button>
        )}

        {savedContact && (
          <button
            onClick={() => onToggleBlock(savedContact)}
            className="mt-3 text-xs font-medium text-[var(--danger)] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <ShieldBan className="h-3.5 w-3.5" />
            {savedContact.isBlocked ? 'Unblock Contact' : 'Block Contact'}
          </button>
        )}
      </div>

      {isGroup && (
        <div className="p-4 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">
            <Users className="h-3.5 w-3.5" /> Participants ({conversation.participants.length})
          </div>
          <ul className="space-y-2.5">
            {conversation.participants.map((member) => {
              const isAdmin = conversation.admins?.includes(member.id);
              return (
                <li key={member.id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={member.profilePicture}
                      name={member.fullName}
                      size="xs"
                      isOnline={member.isOnline}
                    />
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        {member.id === selfUser.id ? `${member.fullName} (You)` : member.fullName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        @{member.username}
                      </div>
                    </div>
                  </div>
                  {isAdmin && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-medium shrink-0">
                      Admin
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="p-4 border-b border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={() => setShowEncryptionModal(true)}
          className="w-full flex items-start gap-3 text-left rounded-xl p-2.5 -mx-1 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <Lock className="h-4 w-4 text-[var(--accent)] mt-0.5 shrink-0" />
          <div>
            <div className="text-xs font-semibold">Encryption</div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
              Messages and calls are end-to-end encrypted. Click to verify security code.
            </p>
          </div>
        </button>
      </div>

      <div className="p-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5">
          Shared Media
        </div>
        {sharedImages.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">No shared photos yet.</p>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {sharedImages.map((img) => (
              <a
                key={img.id}
                href={img.url}
                target="_blank"
                rel="noreferrer"
                className="aspect-square rounded-lg overflow-hidden border border-[var(--border-hairline)]"
              >
                <img src={img.url} alt={img.name} className="h-full w-full object-cover" />
              </a>
            ))}
          </div>
        )}
      </div>

      <EncryptionModal
        open={showEncryptionModal}
        onClose={() => setShowEncryptionModal(false)}
        title={isGroup ? 'Group Encryption' : `Verify ${peer?.fullName || 'Contact'}`}
        subtitle="GeoChat Security Verification"
        scope="chat"
        selfPublicKey={selfUser.e2eePublicKey}
        peerPublicKey={peer?.e2eePublicKey}
        isActiveE2EE={Boolean(!isGroup && selfUser.e2eePublicKey && peer?.e2eePublicKey)}
      />
    </aside>
  );
}
