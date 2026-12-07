'use client';

import React, { useState } from 'react';
import {
  Ban,
  Check,
  Loader2,
  MessageSquare,
  Phone,
  Search,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { CallType, ContactDTO, PublicUserDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { Avatar } from './Avatar';

interface ContactsPanelProps {
  contacts: ContactDTO[];
  onRefreshContacts: () => Promise<void>;
  onStartChat: (userId: string) => Promise<void>;
  onStartCall: (user: PublicUserDTO, callType: CallType) => void;
}

export function ContactsPanel({
  contacts,
  onRefreshContacts,
  onStartChat,
  onStartCall,
}: ContactsPanelProps) {
  const [filterText, setFilterText] = useState('');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverResults, setDiscoverResults] = useState<PublicUserDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [addingUser, setAddingUser] = useState<PublicUserDTO | null>(null);
  const [customName, setCustomName] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncConsent, setSyncConsent] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [syncMatches, setSyncMatches] = useState<PublicUserDTO[]>([]);
  const [syncLoading, setSyncLoading] = useState(false);

  const filteredContacts = contacts.filter((c) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return (
      c.customName.toLowerCase().includes(q) ||
      c.user.username.toLowerCase().includes(q) ||
      (c.user.phoneNumber || '').includes(q)
    );
  });

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (discoverQuery.trim().length < 3) return;
    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    try {
      const res = await apiFetch<{ users: PublicUserDTO[] }>(
        `/api/users/discover?q=${encodeURIComponent(discoverQuery.trim())}`
      );
      setDiscoverResults(res.users);
    } catch (err) {
      setSearchError((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingUser || !customName.trim()) return;
    setSavingContact(true);
    try {
      await apiFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({
          contactUserId: addingUser.id,
          customName: customName.trim(),
        }),
      });
      await onRefreshContacts();
      setAddingUser(null);
      setCustomName('');
      setDiscoverResults([]);
      setDiscoverQuery('');
      setHasSearched(false);
    } catch (err) {
      setSearchError((err as Error).message);
    } finally {
      setSavingContact(false);
    }
  };

  const handleToggleBlock = async (contact: ContactDTO) => {
    await apiFetch(`/api/contacts/${contact.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isBlocked: !contact.isBlocked }),
    });
    await onRefreshContacts();
  };

  const handleRemove = async (contact: ContactDTO) => {
    await apiFetch(`/api/contacts/${contact.id}`, { method: 'DELETE' });
    await onRefreshContacts();
  };

  const handleSyncPhones = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!syncConsent) return;
    const phones = syncInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (phones.length === 0) return;

    setSyncLoading(true);
    try {
      const res = await apiFetch<{ matchedUsers: PublicUserDTO[] }>('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ consent: true, phoneNumbers: phones }),
      });
      setSyncMatches(res.matchedUsers);
    } finally {
      setSyncLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Discovery Bar */}
      <div className="p-3.5 border-b border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Find by Phone or @username
          </span>
          <button
            onClick={() => setShowSyncModal(true)}
            className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Users className="h-3.5 w-3.5" /> Sync
          </button>
        </div>

        <form onSubmit={handleDiscover} className="flex gap-1.5">
          <input
            type="text"
            value={discoverQuery}
            onChange={(e) => setDiscoverQuery(e.target.value)}
            placeholder="+919876543210 or @username"
            className="flex-1 h-9 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-xs focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={searching || discoverQuery.trim().length < 3}
            className="h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
          >
            {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Find'}
          </button>
        </form>

        {searchError && <p className="text-xs text-[var(--danger)]">{searchError}</p>}

        {hasSearched && !searching && discoverResults.length === 0 && !searchError && (
          <p className="text-xs text-[var(--text-muted)]">
            No discoverable account matched that phone number or username.
          </p>
        )}

        {discoverResults.length > 0 && (
          <div className="space-y-2 pt-1">
            {discoverResults.map((u) => {
              const alreadySaved = contacts.some((c) => c.contactUserId === u.id);
              return (
                <div
                  key={u.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <Avatar src={u.profilePicture} name={u.fullName} size="sm" isOnline={u.isOnline} />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold truncate">{u.fullName}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono-code truncate">
                        @{u.username} {u.phoneNumber ? `· ${u.phoneNumber}` : ''}
                      </div>
                    </div>
                  </div>
                  {alreadySaved ? (
                    <span className="text-[11px] font-medium text-[var(--accent)] shrink-0">Saved</span>
                  ) : (
                    <button
                      onClick={() => {
                        setAddingUser(u);
                        setCustomName(u.fullName);
                      }}
                      className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <UserPlus className="h-3 w-3" /> Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {addingUser && (
          <form
            onSubmit={handleSaveContact}
            className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Save {addingUser.fullName}</span>
              <button
                type="button"
                onClick={() => setAddingUser(null)}
                className="text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <input
              type="text"
              required
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Custom contact name"
              className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={savingContact}
              className="w-full h-8 rounded-lg bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> Save Contact
            </button>
          </form>
        )}
      </div>

      {/* Filter Saved Contacts */}
      <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)]">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter saved contacts…"
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-xs focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Contact List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
        {filteredContacts.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            No contacts yet. Search above by phone number or @username to add someone.
          </div>
        ) : (
          filteredContacts.map((contact) => (
            <div
              key={contact.id}
              className="px-3.5 py-3 hover:bg-[var(--bg-hover)]/60 flex items-center justify-between gap-2 transition-colors"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Avatar
                  src={contact.user.profilePicture}
                  name={contact.customName}
                  size="md"
                  isOnline={contact.user.isOnline && !contact.isBlocked}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{contact.customName}</span>
                    {contact.isBlocked && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-[var(--danger)] shrink-0">
                        Blocked
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] truncate">
                    {contact.user.isOnline
                      ? 'Online'
                      : contact.user.phoneNumber || `@${contact.user.username}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {!contact.isBlocked && (
                  <>
                    <button
                      onClick={() => onStartChat(contact.contactUserId)}
                      className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center cursor-pointer"
                      title="Message"
                      aria-label={`Message ${contact.customName}`}
                    >
                      <MessageSquare className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onStartCall(contact.user, 'audio')}
                      className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center cursor-pointer"
                      title="Audio call"
                      aria-label={`Audio call ${contact.customName}`}
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onStartCall(contact.user, 'video')}
                      className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center cursor-pointer"
                      title="Video call"
                      aria-label={`Video call ${contact.customName}`}
                    >
                      <Video className="h-4 w-4" />
                    </button>
                  </>
                )}
                <button
                  onClick={() => handleToggleBlock(contact)}
                  className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--warning)] flex items-center justify-center cursor-pointer"
                  title={contact.isBlocked ? 'Unblock' : 'Block'}
                  aria-label={contact.isBlocked ? 'Unblock contact' : 'Block contact'}
                >
                  <Ban className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => handleRemove(contact)}
                  className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--danger)] flex items-center justify-center cursor-pointer"
                  title="Remove contact"
                  aria-label="Remove contact"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Explicit-Consent Contact Sync Modal */}
      {showSyncModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 max-w-md w-full space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Sync Phone Contacts</h3>
              <button onClick={() => setShowSyncModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Only numbers belonging to users who opted into phone discovery will appear. No
              numbers are stored unless you explicitly add them.
            </p>
            <form onSubmit={handleSyncPhones} className="space-y-3">
              <textarea
                rows={4}
                placeholder="Paste international phone numbers (one per line), e.g. +919876543210"
                value={syncInput}
                onChange={(e) => setSyncInput(e.target.value)}
                className="w-full p-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-xs font-mono-code focus:outline-none focus:border-[var(--accent)]"
              />
              <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncConsent}
                  onChange={(e) => setSyncConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>I explicitly consent to checking these phone numbers against GeoChat.</span>
              </label>
              <button
                type="submit"
                disabled={!syncConsent || syncLoading}
                className="w-full h-9 rounded-lg bg-[var(--accent)] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
              >
                {syncLoading ? 'Checking…' : 'Find Matching Accounts'}
              </button>
            </form>

            {syncMatches.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pt-2 border-t border-[var(--border-hairline)]">
                {syncMatches.map((u) => (
                  <div key={u.id} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Avatar src={u.profilePicture} name={u.fullName} size="xs" />
                      <div>
                        <div className="font-medium">{u.fullName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{u.phoneNumber}</div>
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await apiFetch('/api/contacts', {
                          method: 'POST',
                          body: JSON.stringify({ contactUserId: u.id, customName: u.fullName }),
                        });
                        await onRefreshContacts();
                      }}
                      className="px-2.5 py-1 rounded bg-[var(--accent)] text-white cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
