'use client';

import React, { useState } from 'react';
import { Check, Loader2, Plus, Users, Video, X } from 'lucide-react';
import type { CallType, ContactDTO, ConversationDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { Avatar } from './Avatar';

interface GroupsPanelProps {
  groups: ConversationDTO[];
  contacts: ContactDTO[];
  activeConversationId: string | null;
  onSelectConversation: (conv: ConversationDTO) => void;
  onGroupCreated: (conv: ConversationDTO) => void;
  onStartGroupCall: (conv: ConversationDTO, callType: CallType) => void;
}

export function GroupsPanel({
  groups,
  contacts,
  activeConversationId,
  onSelectConversation,
  onGroupCreated,
  onStartGroupCall,
}: GroupsPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedIds.length === 0) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{ conversation: ConversationDTO }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          memberIds: selectedIds,
        }),
      });
      onGroupCreated(res.conversation);
      setShowCreate(false);
      setName('');
      setDescription('');
      setSelectedIds([]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const unblockedContacts = contacts.filter((c) => !c.isBlocked);

  return (
    <div className="flex flex-col h-full">
      <div className="p-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Group Conversations
        </span>
        <button
          onClick={() => setShowCreate(true)}
          className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> New Group
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
        {groups.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            No groups yet. Create a group to chat or launch multi-participant video calls.
          </div>
        ) : (
          groups.map((g) => (
            <div
              key={g.id}
              onClick={() => onSelectConversation(g)}
              className={`px-3.5 py-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                activeConversationId === g.id
                  ? 'bg-[var(--accent-soft)]'
                  : 'hover:bg-[var(--bg-hover)]/60'
              }`}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Avatar src={g.groupImage} name={g.groupName || 'Group'} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{g.groupName}</div>
                  <div className="text-xs text-[var(--text-muted)] truncate">
                    {g.participants.length} members
                  </div>
                </div>
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onStartGroupCall(g, 'video');
                }}
                className="h-8 w-8 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center shrink-0 cursor-pointer"
                title="Start group video call"
                aria-label={`Start video call in ${g.groupName}`}
              >
                <Video className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 max-w-md w-full space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--accent)]" />
                <h3 className="text-base font-semibold">Create Group</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Group Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Product Design Sync"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  placeholder="Weekly reviews and calls"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Select Members ({selectedIds.length} selected)
                </label>
                <div className="max-h-44 overflow-y-auto border border-[var(--border-hairline)] rounded-xl divide-y divide-[var(--border-hairline)]">
                  {unblockedContacts.length === 0 ? (
                    <div className="p-4 text-xs text-[var(--text-muted)] text-center">
                      Save at least one contact first to add them to a group.
                    </div>
                  ) : (
                    unblockedContacts.map((c) => {
                      const selected = selectedIds.includes(c.contactUserId);
                      return (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => toggleMember(c.contactUserId)}
                          className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[var(--bg-hover)]/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={c.user.profilePicture} name={c.customName} size="xs" />
                            <span className="text-xs font-medium truncate">{c.customName}</span>
                          </div>
                          <span
                            className={`h-4 w-4 rounded border flex items-center justify-center ${
                              selected
                                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                : 'border-[var(--border-hairline)]'
                            }`}
                          >
                            {selected && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {error && <p className="text-xs text-[var(--danger)]">{error}</p>}

            <button
              type="submit"
              disabled={creating || !name.trim() || selectedIds.length === 0}
              className="w-full h-10 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Group'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
