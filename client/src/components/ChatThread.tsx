'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  FileText,
  Info,
  Loader2,
  Lock,
  Paperclip,
  Phone,
  Reply,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  AttachmentDTO,
  CallType,
  ConversationDTO,
  MessageDTO,
  PublicUserDTO,
  UserDTO,
} from '@shared/types';
import { apiFetch } from '@/lib/api';
import { Avatar } from './Avatar';
import { EncryptionModal } from './EncryptionModal';

interface ChatThreadProps {
  selfUser: UserDTO;
  conversation: ConversationDTO;
  messages: MessageDTO[];
  decryptedTexts?: Record<string, string>;
  loadingMessages: boolean;
  hasMoreMessages: boolean;
  typingUsers: string[];
  activeGroupCallBanner?: { roomId: string; callType: CallType } | null;
  onBackMobile: () => void;
  onToggleInspector: () => void;
  onLoadMore: () => void;
  onSendMessage: (payload: {
    content: string;
    attachments: AttachmentDTO[];
    replyToId: string | null;
  }) => Promise<void>;
  onDeleteMessage: (messageId: string) => void;
  onTypingChange: (isTyping: boolean) => void;
  onStartPrivateCall: (peer: PublicUserDTO, callType: CallType) => void;
  onStartOrJoinGroupCall: (callType: CallType, existingRoomId?: string) => void;
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatLastSeen(iso: string | null): string {
  if (!iso) return 'Offline';
  const d = new Date(iso);
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Last seen just now';
  if (mins < 60) return `Last seen ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Last seen ${hrs}h ago`;
  return `Last seen ${d.toLocaleDateString()}`;
}

export function ChatThread({
  selfUser,
  conversation,
  messages,
  decryptedTexts = {},
  loadingMessages,
  hasMoreMessages,
  typingUsers,
  activeGroupCallBanner,
  onBackMobile,
  onToggleInspector,
  onLoadMore,
  onSendMessage,
  onDeleteMessage,
  onTypingChange,
  onStartPrivateCall,
  onStartOrJoinGroupCall,
}: ChatThreadProps) {
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<AttachmentDTO[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageDTO | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showEncryptionInfo, setShowEncryptionInfo] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isGroup = conversation.type === 'group';
  const peer = !isGroup
    ? conversation.participants.find((p) => p.id !== selfUser.id) || conversation.participants[0]
    : null;

  const title = isGroup ? conversation.groupName || 'Group' : peer?.fullName || 'Conversation';
  const avatarSrc = isGroup ? conversation.groupImage : peer?.profilePicture;
  const isAdmin = isGroup && conversation.admins?.includes(selfUser.id);
  const isE2EEActive =
    !isGroup &&
    (selfUser.privacySettings?.e2eeEnabled ?? true) &&
    Boolean(selfUser.e2eePublicKey && peer?.e2eePublicKey);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.id, messages.length]);

  const handleInputChange = (val: string) => {
    setDraft(val);
    onTypingChange(true);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      onTypingChange(false);
    }, 1800);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('purpose', 'attachment');
      const res = await apiFetch<{ attachment: AttachmentDTO }>('/api/upload', {
        method: 'POST',
        body: fd,
      });
      setAttachments((prev) => [...prev, res.attachment]);
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending) return;
    if (!draft.trim() && attachments.length === 0) return;

    setSending(true);
    onTypingChange(false);
    try {
      await onSendMessage({
        content: draft.trim(),
        attachments,
        replyToId: replyTo?.id || null,
      });
      setDraft('');
      setAttachments([]);
      setReplyTo(null);
    } catch (err) {
      setUploadError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[var(--bg-app)]">
      {/* Header */}
      <header className="h-16 px-4 sm:px-5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBackMobile}
            className="md:hidden h-9 w-9 -ml-1 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
            aria-label="Back to conversations"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <Avatar
            src={avatarSrc}
            name={title}
            size="md"
            isOnline={!isGroup && Boolean(peer?.isOnline)}
          />

          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-tight truncate">{title}</h2>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {typingUsers.length > 0 ? (
                <span className="text-[var(--accent)] font-medium">
                  {typingUsers.join(', ')} typing…
                </span>
              ) : isGroup ? (
                `${conversation.participants.length} members`
              ) : peer?.isOnline ? (
                <span className="text-[var(--accent)]">Online</span>
              ) : (
                formatLastSeen(peer?.lastSeen || null)
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => {
              if (isGroup) onStartOrJoinGroupCall('audio');
              else if (peer) onStartPrivateCall(peer, 'audio');
            }}
            className="h-9 w-9 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Start audio call"
            title="Audio call"
          >
            <Phone className="h-[18px] w-[18px]" />
          </button>

          <button
            onClick={() => {
              if (isGroup) onStartOrJoinGroupCall('video');
              else if (peer) onStartPrivateCall(peer, 'video');
            }}
            className="h-9 w-9 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Start video call"
            title="Video call"
          >
            <Video className="h-[18px] w-[18px]" />
          </button>

          <button
            onClick={onToggleInspector}
            className="h-9 w-9 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Conversation details"
            title="Details"
          >
            <Info className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {/* Active Group Call Banner */}
      {isGroup && activeGroupCallBanner && (
        <div className="px-4 py-2.5 bg-[var(--accent-soft)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
            <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
            Group {activeGroupCallBanner.callType} call in progress
          </div>
          <button
            onClick={() =>
              onStartOrJoinGroupCall(
                activeGroupCallBanner.callType,
                activeGroupCallBanner.roomId
              )
            }
            className="px-3 py-1 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
          >
            Join Call
          </button>
        </div>
      )}

      {/* Message List */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-2.5 chat-canvas-bg">
        {/* WhatsApp-style End-to-End Encryption Notice */}
        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={() => setShowEncryptionInfo(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface)]/95 border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] shadow-xs transition-colors cursor-pointer"
          >
            <Lock className="h-3 w-3 text-[var(--accent)] shrink-0" />
            <span>
              {isE2EEActive
                ? 'Messages and calls are end-to-end encrypted. Tap to verify.'
                : 'Transport-encrypted chat. Tap to view security details.'}
            </span>
          </button>
        </div>

        {hasMoreMessages && (
          <div className="flex justify-center pb-2">
            <button
              onClick={onLoadMore}
              disabled={loadingMessages}
              className="px-3.5 py-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {loadingMessages ? 'Loading…' : 'Load earlier messages'}
            </button>
          </div>
        )}

        {loadingMessages && messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading conversation…
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
            <Avatar src={avatarSrc} name={title} size="xl" />
            <h3 className="mt-4 text-base font-semibold">{title}</h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-xs">
              {isGroup
                ? 'Start the group conversation or launch a video conference.'
                : 'Send a message or start a direct voice or video call.'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.messageType === 'system' || msg.messageType === 'call') {
              return (
                <div key={msg.id} className="flex justify-center my-2">
                  <span className="px-3 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]">
                    {msg.content} · {formatMessageTime(msg.createdAt)}
                  </span>
                </div>
              );
            }

            const isSelf = msg.senderId === selfUser.id;
            const canDelete = (isSelf || isAdmin) && !msg.isDeleted;
            const isReadByOther = msg.readBy.some((id) => id !== selfUser.id);

            return (
              <div
                key={msg.id}
                className={`group flex items-end gap-2 ${isSelf ? 'justify-end' : 'justify-start'}`}
              >
                {!isSelf && isGroup && (
                  <Avatar
                    src={msg.sender?.profilePicture}
                    name={msg.sender?.fullName || 'Member'}
                    size="xs"
                    className="mb-1"
                  />
                )}

                <div
                  className={`relative max-w-[80%] sm:max-w-[66%] rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed ${
                    isSelf
                      ? 'bg-[var(--bubble-self)] text-[var(--bubble-self-text)] rounded-br-sm'
                      : 'bg-[var(--bubble-other)] text-[var(--text-primary)] border border-[var(--bubble-other-border)] rounded-bl-sm'
                  }`}
                >
                  {!isSelf && isGroup && msg.sender && (
                    <div className="text-[11px] font-semibold text-[var(--accent)] mb-0.5">
                      {msg.sender.fullName}
                    </div>
                  )}

                  {msg.replyTo && !msg.isDeleted && (
                    <div
                      className={`mb-2 pl-2.5 border-l-2 text-xs rounded-r py-1 pr-2 ${
                        isSelf
                          ? 'border-white/50 bg-black/15 text-white/85'
                          : 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="font-semibold text-[11px]">{msg.replyTo.senderName}</div>
                      <div className="truncate">{msg.replyTo.content || 'Attachment'}</div>
                    </div>
                  )}

                  {!msg.isDeleted && msg.attachments.length > 0 && (
                    <div className="space-y-2 mb-1.5">
                      {msg.attachments.map((att) =>
                        att.kind === 'image' ? (
                          <a
                            key={att.id}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block rounded-lg overflow-hidden border border-black/10"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="max-h-64 w-full object-cover"
                            />
                          </a>
                        ) : (
                          <a
                            key={att.id}
                            href={att.url}
                            download={att.name}
                            className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs ${
                              isSelf
                                ? 'bg-black/20 border-white/15 text-white'
                                : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                            }`}
                          >
                            <FileText className="h-4 w-4 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium">{att.name}</div>
                              <div className="text-[10px] opacity-75">
                                {Math.max(1, Math.round(att.size / 1024))} KB
                              </div>
                            </div>
                          </a>
                        )
                      )}
                    </div>
                  )}

                  {msg.content && (
                    <p
                      className={`whitespace-pre-wrap break-words ${
                        msg.isDeleted ? 'italic opacity-70 text-xs' : ''
                      }`}
                    >
                      {msg.isEncrypted && !msg.isDeleted
                        ? (decryptedTexts[msg.id] ?? 'Decrypting message…')
                        : msg.content}
                    </p>
                  )}

                  <div
                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                      isSelf ? 'text-white/65' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {msg.isEncrypted && !msg.isDeleted && (
                      <Lock className="h-2.5 w-2.5 opacity-75" aria-label="End-to-end encrypted" />
                    )}
                    <span>{formatMessageTime(msg.createdAt)}</span>
                    {isSelf &&
                      !msg.isDeleted &&
                      (isReadByOther || msg.deliveryStatus === 'read' ? (
                        <span title="Read" aria-label="Read" className="inline-flex">
                          <CheckCheck className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={2.5} />
                        </span>
                      ) : msg.deliveryStatus === 'delivered' ||
                        msg.deliveredTo.some((id) => id !== selfUser.id) ? (
                        <span title="Delivered" aria-label="Delivered" className="inline-flex">
                          <CheckCheck className="h-3.5 w-3.5 text-white/65" strokeWidth={2} />
                        </span>
                      ) : (
                        <span title="Sent" aria-label="Sent" className="inline-flex">
                          <Check className="h-3.5 w-3.5 text-white/60" strokeWidth={2} />
                        </span>
                      ))}
                  </div>
                </div>

                {/* Message Hover Actions */}
                {!msg.isDeleted && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1">
                    <button
                      onClick={() => setReplyTo(msg)}
                      className="h-7 w-7 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                      aria-label="Reply to message"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        onClick={() => onDeleteMessage(msg.id)}
                        className="h-7 w-7 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--danger)] flex items-center justify-center cursor-pointer"
                        aria-label="Delete message"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:px-5 shrink-0">
        {uploadError && (
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--danger)] bg-red-500/10 px-3 py-1.5 rounded-lg">
            <span>{uploadError}</span>
            <button onClick={() => setUploadError(null)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {replyTo && (
          <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border-l-2 border-[var(--accent)] text-xs">
            <div className="min-w-0">
              <div className="font-semibold text-[var(--accent)]">
                Replying to {replyTo.sender?.fullName || 'message'}
              </div>
              <div className="truncate text-[var(--text-secondary)]">
                {replyTo.isEncrypted
                  ? (decryptedTexts[replyTo.id] ?? 'Encrypted message')
                  : replyTo.content || 'Attachment'}
              </div>
            </div>
            <button
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs"
              >
                <span className="truncate max-w-[160px]">{att.name}</span>
                <button
                  onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                  className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <label
            className="h-10 w-10 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Attach file or image"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Paperclip className="h-[18px] w-[18px]" />
            )}
            <input type="file" className="hidden" onChange={handleFilePick} disabled={uploading} />
          </label>

          <textarea
            rows={1}
            value={draft}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="Write a message…"
            className="flex-1 max-h-32 min-h-[40px] py-2.5 px-3.5 rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm resize-none focus:outline-none focus:border-[var(--accent)]"
          />

          <button
            type="submit"
            disabled={sending || (!draft.trim() && attachments.length === 0)}
            className="h-10 w-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            aria-label="Send message"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </footer>

      <EncryptionModal
        open={showEncryptionInfo}
        onClose={() => setShowEncryptionInfo(false)}
        title={isGroup ? 'Group Encryption' : `Encryption with ${title}`}
        subtitle="GeoChat Security Verification"
        scope="chat"
        selfPublicKey={selfUser.e2eePublicKey}
        peerPublicKey={peer?.e2eePublicKey}
        isActiveE2EE={isE2EEActive}
      />
    </div>
  );
}
