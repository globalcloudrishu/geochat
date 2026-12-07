'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Camera,
  Check,
  ChevronRight,
  KeyRound,
  Lock,
  Loader2,
  LogOut,
  Moon,
  ShieldBan,
  Smartphone,
  Sun,
  Trash2,
  UserCircle2,
  Volume2,
} from 'lucide-react';
import type { ContactDTO, PrivacySettings, UserDTO } from '@shared/types';
import type { ThemeMode } from '@/hooks/useTheme';
import { apiFetch } from '@/lib/api';
import { computePublicKeyFingerprint, getOrCreateIdentityKeys } from '@/lib/e2ee';
import {
  loadNotificationPrefs,
  playMessageTone,
  requestBrowserNotificationPermission,
  saveNotificationPrefs,
  type NotificationPrefs,
} from '@/lib/notifications';
import { Avatar } from './Avatar';

type SettingsSection = 'profile' | 'privacy' | 'notifications';

interface SettingsPanelProps {
  user: UserDTO;
  blockedContacts: ContactDTO[];
  theme: ThemeMode;
  initialSection?: SettingsSection;
  onToggleTheme: () => void;
  onUserUpdated: (user: UserDTO) => void;
  onUnblockContact: (contactId: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

type Visibility = 'everyone' | 'contacts' | 'nobody';

const STATUS_PRESETS = [
  'Available',
  'Busy',
  'At work',
  'At school',
  'At the gym',
  'At the movies',
  'In a meeting',
  "Can't talk, GeoChat only",
  'Sleeping',
  'Battery about to die',
  'Urgent calls only',
];

const VISIBILITY_OPTIONS: { value: Visibility; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts', label: 'My contacts' },
  { value: 'nobody', label: 'Nobody' },
];

function extractPrivacy(user: UserDTO): PrivacySettings {
  return {
    discoverableByPhone: user.privacySettings?.discoverableByPhone ?? true,
    showLastSeen: user.privacySettings?.showLastSeen ?? 'everyone',
    showProfilePhoto: user.privacySettings?.showProfilePhoto ?? 'everyone',
    showAbout: user.privacySettings?.showAbout ?? 'everyone',
    showStatus: user.privacySettings?.showStatus ?? 'everyone',
    readReceipts: user.privacySettings?.readReceipts ?? true,
    e2eeEnabled: user.privacySettings?.e2eeEnabled ?? true,
  };
}

function PrivacySelectRow({
  title,
  description,
  value,
  onChange,
}: {
  title: string;
  description: string;
  value: Visibility;
  onChange: (v: Visibility) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-[var(--border-hairline)] last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium leading-tight">{title}</p>
        <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">{description}</p>
      </div>
      <div className="relative shrink-0">
        <select
          aria-label={title}
          value={value}
          onChange={(e) => onChange(e.target.value as Visibility)}
          className="appearance-none h-9 pl-3 pr-8 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-xs font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
        >
          {VISIBILITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronRight className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 rotate-90 text-[var(--text-muted)]" />
      </div>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = `toggle-${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  return (
    <label
      htmlFor={id}
      className="flex items-center justify-between gap-4 py-3.5 border-b border-[var(--border-hairline)] last:border-0 cursor-pointer"
    >
      <div className="min-w-0">
        <p className="text-sm font-medium leading-tight">{title}</p>
        <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">{description}</p>
      </div>
      <div className="relative shrink-0">
        <input
          id={id}
          type="checkbox"
          className="sr-only peer"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <div
          className={`w-11 h-6 rounded-full transition-colors duration-200 ${
            checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-hairline)]'
          }`}
        />
        <div
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </div>
    </label>
  );
}

export function SettingsPanel({
  user,
  blockedContacts,
  theme,
  initialSection = 'profile',
  onToggleTheme,
  onUserUpdated,
  onUnblockContact,
  onLogout,
}: SettingsPanelProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Profile fields
  const [fullName, setFullName] = useState(user.fullName);
  const [username, setUsername] = useState(user.username);
  const [about, setAbout] = useState(user.about ?? '');
  const [showPresets, setShowPresets] = useState(false);

  // Privacy fields
  const [privacy, setPrivacy] = useState<PrivacySettings>(() => extractPrivacy(user));
  const [keyFingerprint, setKeyFingerprint] = useState<string>('');
  const [rotatingKeys, setRotatingKeys] = useState(false);

  // Notification fields
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default'
  );

  // Saving & upload states
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(user.fullName);
    setUsername(user.username);
    setAbout(user.about ?? '');
    setPrivacy(extractPrivacy(user));
  }, [user]);

  useEffect(() => {
    if (!user.e2eePublicKey) return;
    computePublicKeyFingerprint(user.e2eePublicKey).then(setKeyFingerprint);
  }, [user.e2eePublicKey]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 3000);
    return () => clearTimeout(t);
  }, [feedback]);

  const savedPrivacy = extractPrivacy(user);

  const isProfileDirty =
    fullName.trim() !== user.fullName ||
    username.trim().toLowerCase() !== user.username ||
    about.trim() !== (user.about ?? '');

  const isPrivacyDirty =
    privacy.discoverableByPhone !== savedPrivacy.discoverableByPhone ||
    privacy.showLastSeen !== savedPrivacy.showLastSeen ||
    privacy.showProfilePhoto !== savedPrivacy.showProfilePhoto ||
    privacy.showAbout !== savedPrivacy.showAbout ||
    privacy.showStatus !== savedPrivacy.showStatus ||
    privacy.readReceipts !== savedPrivacy.readReceipts ||
    privacy.e2eeEnabled !== savedPrivacy.e2eeEnabled;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isProfileDirty || savingProfile) return;
    setSavingProfile(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch<{ user: UserDTO }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          about: about.trim(),
        }),
      });
      onUserUpdated(res.user);
      setFeedback('Profile updated.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrivacyDirty || savingPrivacy) return;
    setSavingPrivacy(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch<{ user: UserDTO }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ privacySettings: privacy }),
      });
      onUserUpdated(res.user);
      setFeedback('Privacy & encryption settings saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleRotateE2EEKeys = async () => {
    if (rotatingKeys) return;
    setRotatingKeys(true);
    setError(null);
    try {
      const keys = await getOrCreateIdentityKeys(user.id, true);
      if (!keys) throw new Error('WebCrypto is unavailable in this browser.');
      const res = await apiFetch<{ user: UserDTO }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ e2eePublicKey: keys.publicKeyString }),
      });
      onUserUpdated(res.user);
      setKeyFingerprint(keys.fingerprint);
      setFeedback('New device encryption keys generated.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRotatingKeys(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('purpose', 'avatar');
      const up = await apiFetch<{ attachment: { url: string } }>('/api/upload', {
        method: 'POST',
        body: fd,
      });
      const res = await apiFetch<{ user: UserDTO }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ profilePicture: up.attachment.url }),
      });
      onUserUpdated(res.user);
      setFeedback('Profile photo updated.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user.profilePicture || uploadingPhoto) return;
    setUploadingPhoto(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: UserDTO }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ profilePicture: null }),
      });
      onUserUpdated(res.user);
      setFeedback('Profile photo removed.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const setPrivacyField = <K extends keyof PrivacySettings>(key: K, val: PrivacySettings[K]) => {
    setError(null);
    setFeedback(null);
    setPrivacy((p) => ({ ...p, [key]: val }));
  };

  const updateNotifPref = <K extends keyof NotificationPrefs>(key: K, val: NotificationPrefs[K]) => {
    const next = { ...notifPrefs, [key]: val };
    setNotifPrefs(next);
    saveNotificationPrefs(next);
    setFeedback('Notification preferences updated.');
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-2xl mx-auto w-full space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">GeoChat Settings</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Profile, privacy, end-to-end encryption, and notifications
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="h-9 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          {theme === 'dark' ? 'Light theme' : 'Dark theme'}
        </button>
      </div>

      {/* WhatsApp-style Section Switcher: Profile | Privacy | Notifications */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={section === 'profile'}
          onClick={() => {
            setSection('profile');
            setError(null);
          }}
          className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            section === 'profile'
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <UserCircle2 className="h-4 w-4" />
          Profile
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'privacy'}
          onClick={() => {
            setSection('privacy');
            setError(null);
          }}
          className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            section === 'privacy'
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Lock className="h-4 w-4" />
          Privacy
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'notifications'}
          onClick={() => {
            setSection('notifications');
            setError(null);
          }}
          className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            section === 'notifications'
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Bell className="h-4 w-4" />
          Notifications
        </button>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-xl border border-[var(--danger)]/30 bg-red-500/10 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="px-4 py-2.5 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-xs text-[var(--accent)] font-medium flex items-center gap-1.5">
          <Check className="h-3.5 w-3.5" />
          {feedback}
        </div>
      )}

      {/* ══════════ PROFILE SECTION ══════════ */}
      {section === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-app)]/50">
            <div className="flex items-center gap-2">
              <UserCircle2 className="h-4 w-4 text-[var(--accent)]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Profile Information
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSection('privacy')}
              className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Privacy & encryption
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="relative self-start">
                <Avatar src={user.profilePicture} name={user.fullName} size="xl" />
                <label
                  className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] flex items-center justify-center cursor-pointer shadow-md border-2 border-[var(--bg-surface)] transition-colors"
                  title="Change profile photo"
                  aria-label="Change profile photo"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 text-white animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5 text-white" />
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={handleAvatarChange}
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="text-sm font-semibold">{user.fullName}</div>
                <div className="text-xs text-[var(--text-muted)] font-mono-code">
                  {user.phoneNumber}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer">
                    {user.profilePicture ? 'Change photo' : 'Add photo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={handleAvatarChange}
                    />
                  </label>
                  {user.profilePicture && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      disabled={uploadingPhoto}
                      className="text-xs font-medium text-[var(--danger)] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={64}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Visible to your GeoChat contacts.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Username
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--text-muted)]">
                    @
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s/g, '').toLowerCase())}
                    maxLength={28}
                    required
                    className="w-full h-10 pl-7 pr-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Used when people look you up by @handle.
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  About / Bio
                </label>
                <button
                  type="button"
                  onClick={() => setShowPresets((v) => !v)}
                  className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {showPresets ? 'Hide presets' : 'Choose preset'}
                </button>
              </div>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                onFocus={() => setShowPresets(true)}
                maxLength={160}
                placeholder="Hey there! I am using GeoChat."
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />

              {showPresets && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {STATUS_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setAbout(preset);
                        setShowPresets(false);
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                        about === preset
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                          : 'bg-[var(--bg-app)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--text-muted)]">
                {isProfileDirty ? 'You have unsaved profile changes' : 'No unsaved changes'}
              </span>
              <button
                type="submit"
                disabled={savingProfile || !isProfileDirty}
                className={`h-9 px-5 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-200 ${
                  isProfileDirty && !savingProfile
                    ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] opacity-100 blur-0 cursor-pointer shadow-sm'
                    : 'bg-[var(--accent)] opacity-40 blur-[0.6px] cursor-not-allowed'
                }`}
              >
                {savingProfile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save Changes
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ══════════ SEPARATE PRIVACY & E2EE SECTION ══════════ */}
      {section === 'privacy' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSavePrivacy}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-app)]/50">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Who can see my personal info
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">Privacy & Security</span>
            </div>

            <div className="px-5">
              <PrivacySelectRow
                title="Last seen and online"
                description="Control who can see your last seen time and active status"
                value={privacy.showLastSeen}
                onChange={(v) => setPrivacyField('showLastSeen', v)}
              />
              <PrivacySelectRow
                title="Profile photo"
                description="Control who can view your profile picture"
                value={privacy.showProfilePhoto}
                onChange={(v) => setPrivacyField('showProfilePhoto', v)}
              />
              <PrivacySelectRow
                title="About / Bio"
                description="Control who can read your About bio text"
                value={privacy.showAbout}
                onChange={(v) => setPrivacyField('showAbout', v)}
              />
              <PrivacySelectRow
                title="Status"
                description="Control who can view your 24-hour text, photo & video status updates"
                value={privacy.showStatus}
                onChange={(v) => setPrivacyField('showStatus', v)}
              />
              <ToggleRow
                title="Read receipts"
                description="If turned off, you won't send or receive blue read ticks or status view receipts"
                checked={privacy.readReceipts}
                onChange={(v) => setPrivacyField('readReceipts', v)}
              />
              <ToggleRow
                title="Discoverable by phone number"
                description="Allow registered users who have your number to find your account"
                checked={privacy.discoverableByPhone}
                onChange={(v) => setPrivacyField('discoverableByPhone', v)}
              />
              <ToggleRow
                title="End-to-end encryption (Chats, Calls & Status)"
                description="Encrypt 1:1 messages client-side with ECDH P-256 + AES-256-GCM and verify calls & status security codes"
                checked={privacy.e2eeEnabled}
                onChange={(v) => setPrivacyField('e2eeEnabled', v)}
              />
            </div>

            <div className="px-5 py-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3 bg-[var(--bg-app)]/30">
              <span className="text-xs text-[var(--text-muted)]">
                {isPrivacyDirty ? 'You have unsaved privacy changes' : 'Privacy settings up to date'}
              </span>
              <button
                type="submit"
                disabled={savingPrivacy || !isPrivacyDirty}
                className={`h-9 px-5 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-200 ${
                  isPrivacyDirty && !savingPrivacy
                    ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] opacity-100 blur-0 cursor-pointer shadow-sm'
                    : 'bg-[var(--accent)] opacity-40 blur-[0.6px] cursor-not-allowed'
                }`}
              >
                {savingPrivacy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save Privacy
              </button>
            </div>
          </form>

          {/* Device Identity Key Card */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" />
                Device Encryption Key (ECDH P-256)
              </div>
              <p className="text-xs font-mono-code text-[var(--text-primary)]">
                {keyFingerprint || 'Generating local identity key…'}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Private key stays strictly on this device. Rotate keys if switching devices.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRotateE2EEKeys}
              disabled={rotatingKeys}
              className="h-9 px-3.5 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs font-medium shrink-0 cursor-pointer"
            >
              {rotatingKeys ? 'Rotating…' : 'Rotate Keys'}
            </button>
          </div>

          {/* Blocked Contacts */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-app)]/50">
              <div className="flex items-center gap-2">
                <ShieldBan className="h-4 w-4 text-[var(--danger)]" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Blocked Contacts ({blockedContacts.length})
                </span>
              </div>
            </div>
            {blockedContacts.length === 0 ? (
              <p className="px-5 py-4 text-xs text-[var(--text-muted)]">
                No blocked contacts. Blocked users cannot message, call, or view your status or profile info.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] px-5">
                {blockedContacts.map((c) => (
                  <div key={c.id} className="py-3 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={c.user.profilePicture} name={c.customName} size="sm" />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{c.customName}</div>
                        <div className="text-xs text-[var(--text-muted)]">@{c.user.username}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnblockContact(c.id)}
                      className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════ NOTIFICATIONS SECTION ══════════ */}
      {section === 'notifications' && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-app)]/50">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--accent)]" />
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Notifications & Sounds
              </span>
            </div>
            <button
              type="button"
              onClick={() => playMessageTone()}
              className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Test sound
            </button>
          </div>

          <div className="p-5 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--accent-soft)]/40">
            <div>
              <p className="text-xs font-semibold">
                Browser / System Alerts:{' '}
                <span className="uppercase text-[var(--accent)]">{browserPerm}</span>
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Receive desktop and mobile alerts even when GeoChat is minimized.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const perm = await requestBrowserNotificationPermission();
                setBrowserPerm(perm);
                if (perm === 'granted') setFeedback('System notifications enabled.');
              }}
              className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              {browserPerm === 'granted' ? 'Permission Granted' : 'Enable Notifications'}
            </button>
          </div>

          <div className="px-5">
            <ToggleRow
              title="Message notifications"
              description="Show toast banners and system notifications for incoming messages"
              checked={notifPrefs.messageNotifications}
              onChange={(v) => updateNotifPref('messageNotifications', v)}
            />
            <ToggleRow
              title="Call alerts & ringtone"
              description="Play incoming call ringtone and display alerts for voice and video calls"
              checked={notifPrefs.callNotifications}
              onChange={(v) => updateNotifPref('callNotifications', v)}
            />
            <ToggleRow
              title="Conversation tones"
              description="Play subtle chime sounds for incoming messages"
              checked={notifPrefs.soundEnabled}
              onChange={(v) => updateNotifPref('soundEnabled', v)}
            />
            <ToggleRow
              title="Show message preview"
              description="Display sender message text inside notification banners"
              checked={notifPrefs.showPreview}
              onChange={(v) => updateNotifPref('showPreview', v)}
            />
          </div>
        </div>
      )}

      {/* ══════════ MOBILE APP INSTALL / APK / iOS LINK ══════════ */}
      <Link
        href="/download"
        className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent)] p-4 flex items-center justify-between gap-3 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold">Get GeoChat Mobile App</div>
            <div className="text-xs text-[var(--text-muted)]">
              Auto-detects Android (APK / Install) & iOS (App Profile / Add to Home Screen)
            </div>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
      </Link>

      {/* Sign Out */}
      <button
        type="button"
        onClick={onLogout}
        className="w-full h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-red-500/10 hover:text-[var(--danger)] hover:border-[var(--danger)]/40 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        <LogOut className="h-4 w-4" /> Sign Out
      </button>
    </div>
  );
}
