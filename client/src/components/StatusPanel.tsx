'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Loader2,
  Lock,
  Palette,
  PenLine,
  Plus,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ContactStatusGroupDTO, StatusItemDTO, UserDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { Avatar } from './Avatar';
import { EncryptionModal } from './EncryptionModal';

interface StatusPanelProps {
  selfUser: UserDTO;
  onOpenPrivacySettings: () => void;
  refreshTrigger?: number;
}

const TEXT_BG_PALETTE = [
  '#075E54',
  '#128C7E',
  '#1E3A5F',
  '#5B3758',
  '#8B3A3A',
  '#374151',
  '#7B4B2A',
];

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface ActiveViewerState {
  ownerName: string;
  ownerAvatar: string | null;
  isOwn: boolean;
  statuses: StatusItemDTO[];
  index: number;
}

export function StatusPanel({
  selfUser,
  onOpenPrivacySettings,
  refreshTrigger = 0,
}: StatusPanelProps) {
  const [myStatuses, setMyStatuses] = useState<StatusItemDTO[]>([]);
  const [contactStatuses, setContactStatuses] = useState<ContactStatusGroupDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Composer state
  const [composerMode, setComposerMode] = useState<'closed' | 'text' | 'image' | 'video'>('closed');
  const [textContent, setTextContent] = useState('');
  const [bgIndex, setBgIndex] = useState(0);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaCaption, setMediaCaption] = useState('');
  const [uploadingKind, setUploadingKind] = useState<'image' | 'video' | null>(null);
  const [posting, setPosting] = useState(false);

  // Viewer state
  const [viewer, setViewer] = useState<ActiveViewerState | null>(null);
  const [showViewersDrawer, setShowViewersDrawer] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [videoMuted, setVideoMuted] = useState(false);
  const [showE2EEModal, setShowE2EEModal] = useState(false);

  const loadStatuses = useCallback(async () => {
    try {
      const res = await apiFetch<{
        myStatuses: StatusItemDTO[];
        contactStatuses: ContactStatusGroupDTO[];
      }>('/api/statuses');
      setMyStatuses(res.myStatuses);
      setContactStatuses(res.contactStatuses);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatuses();
  }, [loadStatuses, refreshTrigger]);

  // Mark status as viewed when opened in viewer
  useEffect(() => {
    if (!viewer || viewer.isOwn) return;
    const current = viewer.statuses[viewer.index];
    if (!current || current.viewedByMe) return;

    apiFetch(`/api/statuses/${current.id}`, { method: 'POST' })
      .then(() => {
        setContactStatuses((prev) =>
          prev.map((grp) => {
            if (!grp.statuses.some((s) => s.id === current.id)) return grp;
            const updated = grp.statuses.map((s) =>
              s.id === current.id ? { ...s, viewedByMe: true } : s
            );
            return {
              ...grp,
              statuses: updated,
              hasUnviewed: updated.some((s) => !s.viewedByMe),
            };
          })
        );
      })
      .catch(() => {});
  }, [viewer]);

  // Auto-advance timer for text and image statuses (videos advance onEnded)
  useEffect(() => {
    if (!viewer || showViewersDrawer) return;
    const current = viewer.statuses[viewer.index];
    if (!current || current.type === 'video') return;

    const timer = setTimeout(() => {
      if (viewer.index + 1 < viewer.statuses.length) {
        setViewer({ ...viewer, index: viewer.index + 1 });
      } else {
        setViewer(null);
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [viewer, showViewersDrawer]);

  const handleMediaUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingKind(kind);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('purpose', 'status');
      const up = await apiFetch<{ attachment: { url: string } }>('/api/upload', {
        method: 'POST',
        body: fd,
      });
      setMediaUrl(up.attachment.url);
      setMediaCaption('');
      setComposerMode(kind);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingKind(null);
    }
  };

  const handlePostStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;
    setPosting(true);
    setError(null);
    try {
      const isEncrypted = selfUser.privacySettings?.e2eeEnabled ?? true;
      if (composerMode === 'text') {
        if (!textContent.trim()) return;
        await apiFetch('/api/statuses', {
          method: 'POST',
          body: JSON.stringify({
            type: 'text',
            content: textContent.trim(),
            backgroundColor: TEXT_BG_PALETTE[bgIndex],
            isEncrypted,
          }),
        });
        setTextContent('');
      } else if ((composerMode === 'image' || composerMode === 'video') && mediaUrl) {
        await apiFetch('/api/statuses', {
          method: 'POST',
          body: JSON.stringify({
            type: composerMode,
            mediaUrl,
            content: mediaCaption.trim(),
            isEncrypted,
          }),
        });
        setMediaUrl(null);
        setMediaCaption('');
      }
      setComposerMode('closed');
      await loadStatuses();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const handleDeleteStatus = async (statusId: string) => {
    setDeletingId(statusId);
    try {
      await apiFetch(`/api/statuses/${statusId}`, { method: 'DELETE' });
      const remaining = myStatuses.filter((s) => s.id !== statusId);
      setMyStatuses(remaining);
      setShowViewersDrawer(false);
      if (remaining.length === 0) {
        setViewer(null);
      } else if (viewer && viewer.isOwn) {
        setViewer({
          ...viewer,
          statuses: remaining,
          index: Math.min(viewer.index, remaining.length - 1),
        });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const advanceViewer = () => {
    if (!viewer) return;
    if (viewer.index + 1 < viewer.statuses.length) {
      setViewer({ ...viewer, index: viewer.index + 1 });
    } else {
      setViewer(null);
    }
  };

  const recentGroups = contactStatuses.filter((g) => g.hasUnviewed);
  const viewedGroups = contactStatuses.filter((g) => !g.hasUnviewed);
  const latestMyStatus = myStatuses[myStatuses.length - 1];

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Clean 2-row Status Header: Privacy + Text / Photo / Video actions */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] space-y-2.5 bg-[var(--bg-subtle)]/50">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenPrivacySettings}
            className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
          >
            Status privacy: {selfUser.privacySettings?.showStatus ?? 'everyone'}
          </button>
          <button
            type="button"
            onClick={() => setShowE2EEModal(true)}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
            title="End-to-end encrypted status"
          >
            <Lock className="h-3 w-3 text-[var(--accent)]" />
            Encrypted
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setComposerMode('text')}
            className="h-9 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent)] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <PenLine className="h-3.5 w-3.5 text-[var(--accent)]" />
            Text
          </button>

          <label className="h-9 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--accent)] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
            {uploadingKind === 'image' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            Photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => handleMediaUpload(e, 'image')}
            />
          </label>

          <label className="h-9 px-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
            {uploadingKind === 'video' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Film className="h-3.5 w-3.5" />
            )}
            Video
            <input
              type="file"
              accept="video/mp4,video/webm"
              className="hidden"
              onChange={(e) => handleMediaUpload(e, 'video')}
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="mx-3 mt-2 px-3 py-2 rounded-lg bg-red-500/10 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {/* My Status */}
        <div className="px-4 py-3.5 border-b border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => {
              if (myStatuses.length > 0) {
                setShowViewersDrawer(false);
                setViewer({
                  ownerName: 'My status',
                  ownerAvatar: selfUser.profilePicture,
                  isOwn: true,
                  statuses: myStatuses,
                  index: 0,
                });
              } else {
                setComposerMode('text');
              }
            }}
            className="w-full flex items-center gap-3.5 text-left group cursor-pointer"
          >
            <div className="relative inline-flex shrink-0">
              <div
                className={`inline-flex items-center justify-center aspect-square shrink-0 p-[2.5px] rounded-full ${
                  myStatuses.length > 0 ? 'ring-2 ring-[var(--accent)]' : ''
                }`}
              >
                <Avatar src={selfUser.profilePicture} name={selfUser.fullName} size="md" />
              </div>
              {myStatuses.length === 0 && (
                <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-[var(--accent)] text-white border-2 border-[var(--bg-surface)] flex items-center justify-center">
                  <Plus className="h-3 w-3" />
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold">My status</div>
              <div className="text-xs text-[var(--text-muted)] truncate">
                {latestMyStatus
                  ? `${myStatuses.length} update${myStatuses.length > 1 ? 's' : ''} · ${formatRelativeTime(latestMyStatus.createdAt)}`
                  : 'Tap to add text, photo or video status'}
              </div>
            </div>
            {latestMyStatus && (
              <span className="text-[11px] font-medium text-[var(--text-muted)] inline-flex items-center gap-1 shrink-0">
                <Eye className="h-3.5 w-3.5" />
                {latestMyStatus.viewCount}
              </span>
            )}
          </button>
        </div>

        {loading ? (
          <div className="p-8 flex items-center justify-center text-xs text-[var(--text-muted)] gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading status updates…
          </div>
        ) : contactStatuses.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs text-[var(--text-muted)]">
              No recent status updates from your contacts.
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Share a 24-hour text, photo, or video update above.
            </p>
          </div>
        ) : (
          <>
            {recentGroups.length > 0 && (
              <div>
                <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] bg-[var(--bg-app)]/40">
                  Recent updates
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {recentGroups.map((grp) => (
                    <button
                      key={grp.user.id}
                      type="button"
                      onClick={() => {
                        setShowViewersDrawer(false);
                        setViewer({
                          ownerName: grp.user.fullName,
                          ownerAvatar: grp.user.profilePicture,
                          isOwn: false,
                          statuses: grp.statuses,
                          index: Math.max(
                            0,
                            grp.statuses.findIndex((s) => !s.viewedByMe)
                          ),
                        });
                      }}
                      className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[var(--bg-hover)]/60 text-left cursor-pointer"
                    >
                      <div className="inline-flex items-center justify-center aspect-square shrink-0 p-[2.5px] rounded-full ring-2 ring-[var(--accent)]">
                        <Avatar src={grp.user.profilePicture} name={grp.user.fullName} size="md" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{grp.user.fullName}</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {formatRelativeTime(grp.latestAt)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {viewedGroups.length > 0 && (
              <div>
                <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] bg-[var(--bg-app)]/40">
                  Viewed updates
                </div>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {viewedGroups.map((grp) => (
                    <button
                      key={grp.user.id}
                      type="button"
                      onClick={() => {
                        setShowViewersDrawer(false);
                        setViewer({
                          ownerName: grp.user.fullName,
                          ownerAvatar: grp.user.profilePicture,
                          isOwn: false,
                          statuses: grp.statuses,
                          index: 0,
                        });
                      }}
                      className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[var(--bg-hover)]/60 text-left cursor-pointer"
                    >
                      <div className="inline-flex items-center justify-center aspect-square shrink-0 p-[2.5px] rounded-full ring-2 ring-[var(--border-hairline)]">
                        <Avatar src={grp.user.profilePicture} name={grp.user.fullName} size="md" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{grp.user.fullName}</div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {formatRelativeTime(grp.latestAt)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* WhatsApp-style Status E2EE footer */}
        <div className="px-4 py-4 border-t border-[var(--border-hairline)] flex items-center justify-center">
          <button
            type="button"
            onClick={() => setShowE2EEModal(true)}
            className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
          >
            <Lock className="h-3 w-3 text-[var(--accent)]" />
            <span>
              Your status updates are{' '}
              <strong className="font-medium text-[var(--accent)]">end-to-end encrypted</strong>
            </span>
          </button>
        </div>
      </div>

      {/* ══════════ TEXT / PHOTO / VIDEO STATUS COMPOSER MODAL ══════════ */}
      {composerMode !== 'closed' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Post status update"
        >
          <form
            onSubmit={handlePostStatus}
            className="relative w-full max-w-md rounded-2xl overflow-hidden shadow-2xl border border-white/10 flex flex-col"
            style={{
              backgroundColor:
                composerMode === 'text' ? TEXT_BG_PALETTE[bgIndex] : '#111827',
            }}
          >
            <div className="flex items-center justify-between px-4 py-3 text-white bg-black/25">
              <button
                type="button"
                onClick={() => {
                  setComposerMode('closed');
                  setMediaUrl(null);
                }}
                className="h-8 w-8 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                aria-label="Cancel"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="text-xs font-semibold tracking-wide uppercase">
                {composerMode === 'text'
                  ? 'Text Status'
                  : composerMode === 'video'
                    ? 'Video Status'
                    : 'Photo Status'}
              </span>
              {composerMode === 'text' ? (
                <button
                  type="button"
                  onClick={() => setBgIndex((i) => (i + 1) % TEXT_BG_PALETTE.length)}
                  className="h-8 px-2.5 rounded-full hover:bg-white/15 inline-flex items-center gap-1.5 text-xs cursor-pointer"
                  title="Switch background color"
                >
                  <Palette className="h-4 w-4" />
                  Color
                </button>
              ) : (
                <span className="w-8" />
              )}
            </div>

            {composerMode === 'text' ? (
              <div className="p-8 min-h-[280px] flex items-center justify-center">
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  maxLength={700}
                  rows={5}
                  autoFocus
                  placeholder="Type a status…"
                  className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-xl font-medium resize-none focus:outline-none"
                />
              </div>
            ) : (
              <div className="p-4 space-y-3">
                {mediaUrl && composerMode === 'image' && (
                  <img
                    src={mediaUrl}
                    alt="Status preview"
                    className="w-full max-h-[320px] object-contain rounded-xl bg-black"
                  />
                )}
                {mediaUrl && composerMode === 'video' && (
                  <video
                    src={mediaUrl}
                    controls
                    playsInline
                    className="w-full max-h-[320px] rounded-xl bg-black"
                  />
                )}
                <input
                  type="text"
                  value={mediaCaption}
                  onChange={(e) => setMediaCaption(e.target.value)}
                  maxLength={700}
                  placeholder="Add a caption…"
                  className="w-full h-10 px-3.5 rounded-xl bg-white/10 text-white placeholder:text-white/50 text-sm focus:outline-none"
                />
              </div>
            )}

            <div className="px-4 py-3 bg-black/30 flex items-center justify-between text-white">
              <span className="text-[11px] text-white/75 inline-flex items-center gap-1">
                <Lock className="h-3 w-3 text-emerald-300" />
                End-to-end encrypted · 24h
              </span>
              <button
                type="submit"
                disabled={
                  posting ||
                  (composerMode === 'text' ? !textContent.trim() : !mediaUrl)
                }
                className="h-9 px-4 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {posting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Post Status
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ══════════ FULLSCREEN STATUS VIEWER ══════════ */}
      {viewer && viewer.statuses[viewer.index] && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Status viewer"
        >
          {(() => {
            const current = viewer.statuses[viewer.index];
            return (
              <div
                className="relative w-full max-w-lg h-full sm:h-[85vh] sm:rounded-2xl overflow-hidden flex flex-col"
                style={{
                  backgroundColor:
                    current.type === 'text' ? current.backgroundColor : '#0b141a',
                }}
              >
                {/* Progress bars */}
                <div className="px-3 pt-3 flex gap-1.5 z-10">
                  {viewer.statuses.map((s, idx) => (
                    <div
                      key={s.id}
                      className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                    >
                      <div
                        className={`h-full bg-white transition-all ${
                          idx < viewer.index
                            ? 'w-full'
                            : idx === viewer.index
                              ? current.type === 'video'
                                ? 'w-full'
                                : 'w-full duration-[6000ms] ease-linear'
                              : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>

                {/* Header */}
                <div className="px-4 py-3 flex items-center justify-between text-white z-10 bg-gradient-to-b from-black/55 to-transparent">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={viewer.ownerAvatar} name={viewer.ownerName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{viewer.ownerName}</div>
                      <div className="text-[11px] text-white/75 flex items-center gap-1.5">
                        <span>{formatRelativeTime(current.createdAt)}</span>
                        <span>·</span>
                        <Lock className="h-2.5 w-2.5 text-emerald-300" />
                        <span>Encrypted</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {current.type === 'video' && (
                      <button
                        type="button"
                        onClick={() => setVideoMuted((m) => !m)}
                        aria-label={videoMuted ? 'Unmute video' : 'Mute video'}
                        className="h-8 w-8 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer text-white/90"
                      >
                        {videoMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      </button>
                    )}
                    {viewer.isOwn && (
                      <button
                        type="button"
                        onClick={() => handleDeleteStatus(current.id)}
                        disabled={deletingId === current.id}
                        title="Delete status"
                        className="h-8 w-8 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer text-white/90"
                      >
                        {deletingId === current.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setViewer(null);
                        setShowViewersDrawer(false);
                      }}
                      className="h-8 w-8 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      aria-label="Close status viewer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Media / Text Content */}
                <div className="relative flex-1 flex items-center justify-center p-6 select-none">
                  {current.type === 'text' ? (
                    <p className="text-white text-2xl font-medium text-center leading-relaxed break-words max-w-full">
                      {current.content}
                    </p>
                  ) : current.type === 'video' ? (
                    <video
                      key={current.id}
                      src={current.mediaUrl || ''}
                      autoPlay
                      playsInline
                      muted={videoMuted}
                      onEnded={advanceViewer}
                      className="max-h-full max-w-full rounded-lg bg-black"
                    />
                  ) : (
                    <img
                      src={current.mediaUrl || ''}
                      alt={current.content || 'Status image'}
                      className="max-h-full max-w-full object-contain rounded-lg"
                    />
                  )}

                  {viewer.index > 0 && (
                    <button
                      type="button"
                      onClick={() => setViewer({ ...viewer, index: viewer.index - 1 })}
                      aria-label="Previous status"
                      className="absolute left-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                  )}
                  {viewer.index + 1 < viewer.statuses.length && (
                    <button
                      type="button"
                      onClick={() => setViewer({ ...viewer, index: viewer.index + 1 })}
                      aria-label="Next status"
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  )}
                </div>

                {/* Footer caption or own viewer counter */}
                <div className="px-4 py-3 text-white bg-gradient-to-t from-black/75 to-transparent z-10">
                  {(current.type === 'image' || current.type === 'video') && current.content && (
                    <p className="text-sm text-center mb-2">{current.content}</p>
                  )}
                  {viewer.isOwn && (
                    <button
                      type="button"
                      onClick={() => setShowViewersDrawer((v) => !v)}
                      className="mx-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Viewed by {current.viewCount}
                    </button>
                  )}
                </div>

                {/* Own Status Viewers Drawer */}
                {viewer.isOwn && showViewersDrawer && (
                  <div className="absolute inset-x-0 bottom-0 max-h-[55%] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-t-2xl border-t border-[var(--border-hairline)] flex flex-col z-20 shadow-2xl">
                    <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Viewed by ({current.viewCount})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowViewersDrawer(false)}
                        className="text-xs font-medium text-[var(--accent)] cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)] px-4">
                      {current.viewers.length === 0 ? (
                        <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                          No views yet.
                        </p>
                      ) : (
                        current.viewers.map((v) => (
                          <div key={v.user.id} className="py-2.5 flex items-center gap-3">
                            <Avatar src={v.user.profilePicture} name={v.user.fullName} size="sm" />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium truncate">{v.user.fullName}</div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {formatRelativeTime(v.viewedAt)}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      <EncryptionModal
        open={showE2EEModal}
        onClose={() => setShowE2EEModal(false)}
        title="Status Encryption"
        subtitle="GeoChat Security Verification"
        scope="status"
        selfPublicKey={selfUser.e2eePublicKey}
        isActiveE2EE={selfUser.privacySettings?.e2eeEnabled ?? true}
      />
    </div>
  );
}
