'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDot,
  Lock,
  MessageSquare,
  Moon,
  Phone,
  Search,
  Settings,
  Sun,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '@shared/constants';
import type {
  AttachmentDTO,
  CallDTO,
  CallType,
  ContactDTO,
  ConversationDTO,
  MessageDTO,
  PublicUserDTO,
  UserDTO,
} from '@shared/types';
import { apiFetch } from '@/lib/api';
import {
  decryptMessageText,
  encryptMessageText,
  getOrCreateIdentityKeys,
  type StoredE2EEKeypair,
} from '@/lib/e2ee';
import {
  loadNotificationPrefs,
  playMessageTone,
  registerGeoChatServiceWorker,
  showSystemNotification,
  startRingtoneLoop,
} from '@/lib/notifications';
import { connectSignalingSocket, disconnectAllSockets } from '@/lib/socket';
import { useTheme } from '@/hooks/useTheme';
import { useWebRTCPrivateCall } from '@/hooks/useWebRTCPrivateCall';
import { useMediasoupGroupCall } from '@/hooks/useMediasoupGroupCall';
import { Avatar } from './Avatar';
import { ChatThread } from './ChatThread';
import { ContactsPanel } from './ContactsPanel';
import { CallsPanel } from './CallsPanel';
import { GroupsPanel } from './GroupsPanel';
import { SettingsPanel } from './SettingsPanel';
import { RightInspector } from './RightInspector';
import { StatusPanel } from './StatusPanel';
import { CallingOverlay } from './CallingOverlay';
import { GroupCallStage } from './GroupCallStage';
import { GeoChatLogo } from './GeoChatLogo';

type NavTab = 'chats' | 'status' | 'contacts' | 'calls' | 'groups' | 'settings';

interface WorkspaceAppProps {
  initialUser: UserDTO;
  onLoggedOut: () => void;
}

export function WorkspaceApp({ initialUser, onLoggedOut }: WorkspaceAppProps) {
  const [user, setUser] = useState<UserDTO>(initialUser);
  const [activeTab, setActiveTab] = useState<NavTab>('chats');
  const [settingsSection, setSettingsSection] = useState<'profile' | 'privacy' | 'notifications'>('profile');
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [contacts, setContacts] = useState<ContactDTO[]>([]);
  const [calls, setCalls] = useState<CallDTO[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showInspector, setShowInspector] = useState(false);

  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessageDTO[]>>({});
  const [decryptedTexts, setDecryptedTexts] = useState<Record<string, string>>({});
  const [e2eeKeys, setE2eeKeys] = useState<StoredE2EEKeypair | null>(null);
  const e2eeKeysRef = useRef<StoredE2EEKeypair | null>(null);
  e2eeKeysRef.current = e2eeKeys;
  const [messageToast, setMessageToast] = useState<{
    conversationId: string;
    senderName: string;
    senderAvatar: string | null;
    preview: string;
  } | null>(null);
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [typingByConv, setTypingByConv] = useState<Record<string, Record<string, string>>>({});
  const [chatSearch, setChatSearch] = useState('');

  const [groupCallInvites, setGroupCallInvites] = useState<
    Record<string, { roomId: string; callType: CallType; groupName: string; starterName: string }>
  >({});

  const [socket, setSocket] = useState<Socket | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  activeConvIdRef.current = activeConversationId;

  const { theme, toggleTheme } = useTheme();

  const refreshConversations = useCallback(async () => {
    const res = await apiFetch<{ conversations: ConversationDTO[] }>('/api/conversations');
    setConversations(res.conversations);
  }, []);

  const refreshContacts = useCallback(async () => {
    const res = await apiFetch<{ contacts: ContactDTO[] }>('/api/contacts?includeBlocked=true');
    setContacts(res.contacts);
  }, []);

  const refreshCalls = useCallback(async () => {
    const res = await apiFetch<{ calls: CallDTO[] }>('/api/calls');
    setCalls(res.calls);
  }, []);

  const {
    callState,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endOrCancelCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    clearError,
  } = useWebRTCPrivateCall(socket, refreshCalls);

  const {
    groupCall,
    joinGroupCall,
    leaveGroupCall,
    toggleMic: toggleGroupMic,
    toggleCamera: toggleGroupCamera,
    toggleScreenShare,
  } = useMediasoupGroupCall(user.id);

  // Initial data load + E2EE device key sync + Service Worker registration
  useEffect(() => {
    Promise.all([refreshConversations(), refreshContacts(), refreshCalls()]).catch(() => {});
    registerGeoChatServiceWorker().catch(() => {});

    getOrCreateIdentityKeys(user.id)
      .then(async (keys) => {
        if (!keys) return;
        setE2eeKeys(keys);
        if (user.e2eePublicKey !== keys.publicKeyString) {
          const res = await apiFetch<{ user: UserDTO }>('/api/users/me', {
            method: 'PATCH',
            body: JSON.stringify({ e2eePublicKey: keys.publicKeyString }),
          }).catch(() => null);
          if (res?.user) setUser(res.user);
        }
      })
      .catch(() => {});
  }, [refreshCalls, refreshContacts, refreshConversations, user.e2eePublicKey, user.id]);

  // Decrypt any encrypted messages & lastMessage previews locally
  const decryptMessageIfNeeded = useCallback(
    async (msg: MessageDTO, keys: StoredE2EEKeypair): Promise<string | null> => {
      if (!msg.isEncrypted || msg.isDeleted || !msg.encryptionMeta) return null;
      const otherPub =
        msg.senderId === user.id
          ? msg.encryptionMeta.recipientPublicKey
          : msg.encryptionMeta.senderPublicKey;
      if (!otherPub) return 'Encrypted message';
      const res = await decryptMessageText(msg.content, msg.encryptionMeta.iv, keys, otherPub);
      return res.text;
    },
    [user.id]
  );

  useEffect(() => {
    if (!e2eeKeys) return;
    let cancelled = false;
    const pending: MessageDTO[] = [];
    for (const list of Object.values(messagesByConv)) {
      for (const m of list) {
        if (m.isEncrypted && !m.isDeleted && !(m.id in decryptedTexts)) pending.push(m);
      }
    }
    for (const c of conversations) {
      const lm = c.lastMessage;
      if (lm && lm.isEncrypted && !lm.isDeleted && !(lm.id in decryptedTexts)) {
        pending.push(lm);
      }
    }
    if (pending.length === 0) return;

    Promise.all(
      pending.map(async (m) => {
        const text = await decryptMessageIfNeeded(m, e2eeKeys);
        return text !== null ? ([m.id, text] as const) : null;
      })
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const e of entries) {
        if (e) next[e[0]] = e[1];
      }
      if (Object.keys(next).length > 0) {
        setDecryptedTexts((prev) => ({ ...prev, ...next }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [conversations, decryptMessageIfNeeded, decryptedTexts, e2eeKeys, messagesByConv]);

  // Incoming call ringtone & background alert
  useEffect(() => {
    if (callState.phase !== 'incoming') return;
    const prefs = loadNotificationPrefs();
    if (!prefs.callNotifications) return;

    const stopRing = startRingtoneLoop();
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      showSystemNotification({
        title: `Incoming ${callState.callType} call`,
        body: callState.peer?.fullName || 'Someone is calling you on GeoChat',
        tag: `call-${callState.callId}`,
      }).catch(() => {});
    }
    return () => stopRing();
  }, [callState.callId, callState.callType, callState.peer?.fullName, callState.phase]);

  // Connect Signaling Socket.IO
  useEffect(() => {
    let active = true;
    let instance: Socket | null = null;

    connectSignalingSocket()
      .then((s) => {
        if (!active) {
          s.disconnect();
          return;
        }
        instance = s;
        setSocket(s);

        s.on(SOCKET_EVENTS.MESSAGE_NEW, (msg: MessageDTO) => {
          setMessagesByConv((prev) => {
            const existing = prev[msg.conversationId] || [];
            if (existing.some((m) => m.id === msg.id)) return prev;
            return { ...prev, [msg.conversationId]: [...existing, msg] };
          });

          const isPageVisible =
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            document.hasFocus();

          if (
            activeConvIdRef.current === msg.conversationId &&
            msg.senderId !== user.id &&
            isPageVisible
          ) {
            s.emit(SOCKET_EVENTS.MESSAGE_READ, {
              conversationId: msg.conversationId,
              messageIds: [msg.id],
            });
          } else if (msg.senderId !== user.id) {
            const prefs = loadNotificationPrefs();
            if (prefs.messageNotifications) {
              playMessageTone();
              const senderName = msg.sender?.fullName || 'New message';
              const keys = e2eeKeysRef.current;
              const resolvePreview = async (): Promise<string> => {
                if (!prefs.showPreview) return 'New encrypted message';
                if (msg.isEncrypted && msg.encryptionMeta && keys) {
                  const dec = await decryptMessageText(
                    msg.content,
                    msg.encryptionMeta.iv,
                    keys,
                    msg.encryptionMeta.senderPublicKey
                  );
                  return dec.ok ? dec.text : 'Encrypted message';
                }
                return msg.content || 'Sent an attachment';
              };

              resolvePreview().then((previewText) => {
                setMessageToast({
                  conversationId: msg.conversationId,
                  senderName,
                  senderAvatar: msg.sender?.profilePicture || null,
                  preview: previewText,
                });
                if (!isPageVisible) {
                  showSystemNotification({
                    title: senderName,
                    body: previewText,
                    tag: `msg-${msg.conversationId}`,
                    conversationId: msg.conversationId,
                  }).catch(() => {});
                }
              });
            }
          }
          refreshConversations().catch(() => {});
        });

        s.on(SOCKET_EVENTS.CONVERSATION_UPDATED, () => {
          refreshConversations().catch(() => {});
        });

        s.on(
          SOCKET_EVENTS.MESSAGE_STATUS_UPDATE,
          (data: {
            conversationId: string;
            readerId?: string;
            recipientId?: string;
            deliveryStatus: 'delivered' | 'read';
            messageIds?: string[];
          }) => {
            setMessagesByConv((prev) => {
              const list = prev[data.conversationId];
              if (!list) return prev;
              const targetIds = data.messageIds ? new Set(data.messageIds) : null;

              return {
                ...prev,
                [data.conversationId]: list.map((m) => {
                  if (targetIds && !targetIds.has(m.id)) return m;

                  if (data.deliveryStatus === 'delivered' && data.recipientId) {
                    const nextDelivered = m.deliveredTo.includes(data.recipientId)
                      ? m.deliveredTo
                      : [...m.deliveredTo, data.recipientId];
                    return {
                      ...m,
                      deliveryStatus: m.deliveryStatus === 'read' ? 'read' : 'delivered',
                      deliveredTo: nextDelivered,
                    };
                  }

                  if (data.deliveryStatus === 'read' && data.readerId && data.readerId !== user.id) {
                    const nextReadBy = m.readBy.includes(data.readerId)
                      ? m.readBy
                      : [...m.readBy, data.readerId];
                    return {
                      ...m,
                      deliveryStatus: 'read',
                      readBy: nextReadBy,
                    };
                  }

                  return m;
                }),
              };
            });
          }
        );

        s.on(
          SOCKET_EVENTS.MESSAGE_DELETED,
          (data: { conversationId: string; messageId: string }) => {
            setMessagesByConv((prev) => {
              const list = prev[data.conversationId];
              if (!list) return prev;
              return {
                ...prev,
                [data.conversationId]: list.map((m) =>
                  m.id === data.messageId
                    ? { ...m, isDeleted: true, content: 'This message was deleted', attachments: [] }
                    : m
                ),
              };
            });
          }
        );

        s.on(
          SOCKET_EVENTS.TYPING_UPDATE,
          (data: { conversationId: string; userId: string; fullName: string; isTyping: boolean }) => {
            setTypingByConv((prev) => {
              const current = { ...(prev[data.conversationId] || {}) };
              if (data.isTyping) current[data.userId] = data.fullName;
              else delete current[data.userId];
              return { ...prev, [data.conversationId]: current };
            });
          }
        );

        s.on(
          SOCKET_EVENTS.PRESENCE_UPDATE,
          (data: { userId: string; isOnline: boolean; lastSeen: string | null }) => {
            setConversations((prev) =>
              prev.map((c) => ({
                ...c,
                participants: c.participants.map((p) =>
                  p.id === data.userId
                    ? { ...p, isOnline: data.isOnline, lastSeen: data.lastSeen ?? p.lastSeen }
                    : p
                ),
              }))
            );
            setContacts((prev) =>
              prev.map((c) =>
                c.contactUserId === data.userId
                  ? {
                      ...c,
                      user: {
                        ...c.user,
                        isOnline: data.isOnline,
                        lastSeen: data.lastSeen ?? c.user.lastSeen,
                      },
                    }
                  : c
              )
            );
          }
        );

        s.on(
          SOCKET_EVENTS.GROUP_CALL_STARTED,
          (data: {
            conversationId: string;
            groupName: string;
            roomId: string;
            callType: CallType;
            startedBy: PublicUserDTO | null;
          }) => {
            setGroupCallInvites((prev) => ({
              ...prev,
              [data.conversationId]: {
                roomId: data.roomId,
                callType: data.callType,
                groupName: data.groupName,
                starterName: data.startedBy?.fullName || 'Someone',
              },
            }));
          }
        );
      })
      .catch(() => {});

    return () => {
      active = false;
      if (instance) {
        instance.disconnect();
      }
    };
  }, [refreshConversations, user.id]);

  // Mark active conversation messages read when window gains focus/visibility
  useEffect(() => {
    const markVisibleChatRead = () => {
      const convId = activeConvIdRef.current;
      if (!convId || !socket || document.visibilityState !== 'visible') return;
      socket.emit(SOCKET_EVENTS.MESSAGE_READ, { conversationId: convId });
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );
    };
    window.addEventListener('focus', markVisibleChatRead);
    document.addEventListener('visibilitychange', markVisibleChatRead);
    return () => {
      window.removeEventListener('focus', markVisibleChatRead);
      document.removeEventListener('visibilitychange', markVisibleChatRead);
    };
  }, [socket]);

  // Load messages when selecting a conversation
  const selectConversation = useCallback(
    async (conv: ConversationDTO) => {
      setActiveConversationId(conv.id);
      setActiveTab((tab) => (tab === 'settings' ? 'chats' : tab));
      socket?.emit(SOCKET_EVENTS.CONVERSATION_JOIN, conv.id);

      if (!messagesByConv[conv.id]) {
        setLoadingMsgs(true);
        try {
          const res = await apiFetch<{ messages: MessageDTO[]; hasMore: boolean }>(
            `/api/conversations/${conv.id}/messages`
          );
          setMessagesByConv((prev) => ({ ...prev, [conv.id]: res.messages }));
          setHasMoreByConv((prev) => ({ ...prev, [conv.id]: res.hasMore }));
        } finally {
          setLoadingMsgs(false);
        }
      }

      socket?.emit(SOCKET_EVENTS.MESSAGE_READ, { conversationId: conv.id });
      if (conv.unreadCount > 0) {
        setConversations((prev) =>
          prev.map((c) => (c.id === conv.id ? { ...c, unreadCount: 0 } : c))
        );
      }
    },
    [messagesByConv, socket]
  );

  const loadOlderMessages = useCallback(async () => {
    if (!activeConversationId) return;
    const current = messagesByConv[activeConversationId] || [];
    const oldest = current[0];
    if (!oldest) return;
    setLoadingMsgs(true);
    try {
      const res = await apiFetch<{ messages: MessageDTO[]; hasMore: boolean }>(
        `/api/conversations/${activeConversationId}/messages?before=${encodeURIComponent(oldest.createdAt)}`
      );
      setMessagesByConv((prev) => ({
        ...prev,
        [activeConversationId]: [...res.messages, ...(prev[activeConversationId] || [])],
      }));
      setHasMoreByConv((prev) => ({ ...prev, [activeConversationId]: res.hasMore }));
    } finally {
      setLoadingMsgs(false);
    }
  }, [activeConversationId, messagesByConv]);

  const handleSendMessage = useCallback(
    async (payload: {
      content: string;
      attachments: AttachmentDTO[];
      replyToId: string | null;
    }) => {
      if (!socket || !activeConversationId) {
        throw new Error('Messaging socket is not connected.');
      }

      const activeConv = conversations.find((c) => c.id === activeConversationId);
      const peer =
        activeConv?.type === 'private'
          ? activeConv.participants.find((p) => p.id !== user.id) || activeConv.participants[0]
          : null;

      let wireContent = payload.content;
      let isEncrypted = false;
      let encryptionMeta: MessageDTO['encryptionMeta'] = null;

      if (
        payload.content &&
        activeConv?.type === 'private' &&
        (user.privacySettings?.e2eeEnabled ?? true) &&
        e2eeKeys &&
        peer?.e2eePublicKey
      ) {
        const enc = await encryptMessageText(payload.content, e2eeKeys, peer.e2eePublicKey);
        wireContent = enc.ciphertext;
        isEncrypted = true;
        encryptionMeta = {
          iv: enc.iv,
          senderPublicKey: enc.senderPublicKey,
          recipientPublicKey: enc.recipientPublicKey,
          version: enc.version,
        };
      }

      await new Promise<void>((resolve, reject) => {
        socket.emit(
          SOCKET_EVENTS.MESSAGE_SEND,
          {
            conversationId: activeConversationId,
            content: wireContent,
            isEncrypted,
            encryptionMeta,
            attachments: payload.attachments,
            replyToId: payload.replyToId,
          },
          (res: { ok: boolean; message?: MessageDTO; error?: string }) => {
            if (!res.ok) {
              reject(new Error(res.error || 'Failed to send'));
              return;
            }
            if (res.message) {
              if (isEncrypted && payload.content) {
                setDecryptedTexts((prev) => ({ ...prev, [res.message!.id]: payload.content }));
              }
              setMessagesByConv((prev) => {
                const existing = prev[activeConversationId] || [];
                if (existing.some((m) => m.id === res.message!.id)) return prev;
                return { ...prev, [activeConversationId]: [...existing, res.message!] };
              });
            }
            resolve();
          }
        );
      });
    },
    [activeConversationId, conversations, e2eeKeys, socket, user.id, user.privacySettings?.e2eeEnabled]
  );

  const handleDeleteMessage = useCallback(
    (messageId: string) => {
      if (!socket || !activeConversationId) return;
      socket.emit(SOCKET_EVENTS.MESSAGE_DELETE, {
        conversationId: activeConversationId,
        messageId,
      });
    },
    [activeConversationId, socket]
  );

  const handleTypingChange = useCallback(
    (isTyping: boolean) => {
      if (!socket || !activeConversationId) return;
      socket.emit(
        isTyping ? SOCKET_EVENTS.TYPING_START : SOCKET_EVENTS.TYPING_STOP,
        activeConversationId
      );
    },
    [activeConversationId, socket]
  );

  const handleStartChatWithUser = useCallback(
    async (targetUserId: string) => {
      const res = await apiFetch<{ conversation: ConversationDTO }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      await refreshConversations();
      setActiveTab('chats');
      await selectConversation(res.conversation);
    },
    [refreshConversations, selectConversation]
  );

  const handleStartOrJoinGroupCall = useCallback(
    async (conv: ConversationDTO, callType: CallType, existingRoomId?: string) => {
      let roomId = existingRoomId;
      if (!roomId) {
        const res = await apiFetch<{ call: { roomId: string } }>('/api/calls', {
          method: 'POST',
          body: JSON.stringify({ conversationId: conv.id, callType }),
        });
        roomId = res.call.roomId;
        socket?.emit(SOCKET_EVENTS.GROUP_CALL_INVITE, {
          conversationId: conv.id,
          roomId,
          callType,
        });
      }

      setGroupCallInvites((prev) => {
        const copy = { ...prev };
        delete copy[conv.id];
        return copy;
      });

      await joinGroupCall({
        roomId,
        conversationId: conv.id,
        title: conv.groupName || 'Group Call',
        callType,
      });
      refreshCalls().catch(() => {});
    },
    [joinGroupCall, refreshCalls, socket]
  );

  const handleLogout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    disconnectAllSockets();
    onLoggedOut();
  }, [onLoggedOut]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [activeConversationId, conversations]
  );

  const filteredConversations = useMemo(() => {
    if (!chatSearch.trim()) return conversations;
    const q = chatSearch.toLowerCase();
    return conversations.filter((c) => {
      if (c.type === 'group') return (c.groupName || '').toLowerCase().includes(q);
      const other = c.participants.find((p) => p.id !== user.id);
      return (
        (other?.fullName || '').toLowerCase().includes(q) ||
        (other?.username || '').toLowerCase().includes(q)
      );
    });
  }, [chatSearch, conversations, user.id]);

  const groupConversations = useMemo(
    () => conversations.filter((c) => c.type === 'group'),
    [conversations]
  );

  const totalUnread = useMemo(
    () => conversations.reduce((acc, c) => acc + c.unreadCount, 0),
    [conversations]
  );

  // Sync browser tab title with unread count & incoming calls
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (callState.phase === 'incoming') {
      document.title = `Incoming call — GeoChat`;
    } else if (totalUnread > 0) {
      document.title = `(${totalUnread}) GeoChat`;
    } else {
      document.title = 'GeoChat — Encrypted Messaging, Video Calling & Status';
    }
  }, [callState.phase, totalUnread]);

  // Auto-dismiss in-app notification toast
  useEffect(() => {
    if (!messageToast) return;
    const t = setTimeout(() => setMessageToast(null), 5000);
    return () => clearTimeout(t);
  }, [messageToast]);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="h-5 w-5" />, badge: totalUnread },
    { id: 'status', label: 'Status', icon: <CircleDot className="h-5 w-5" /> },
    { id: 'contacts', label: 'Contacts', icon: <Users className="h-5 w-5" /> },
    { id: 'calls', label: 'Calls', icon: <Phone className="h-5 w-5" /> },
    { id: 'groups', label: 'Groups', icon: <Video className="h-5 w-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  const incomingInviteList = Object.entries(groupCallInvites);

  return (
    <div className="h-[100dvh] w-full bg-[var(--bg-app)] text-[var(--text-primary)] flex flex-col md:flex-row overflow-hidden">
      {/* Desktop Left Navigation Rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden md:flex w-[68px] border-r border-[var(--border-hairline)] bg-[var(--bg-rail)] flex-col items-center justify-between py-4 shrink-0"
      >
        <div className="flex flex-col items-center gap-5 w-full">
          <div title="GeoChat">
            <GeoChatLogo size={38} />
          </div>

          <div className="flex flex-col items-center gap-1.5 w-full px-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  className={`relative w-full h-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs border border-[var(--border-hairline)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.icon}
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute top-1.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label="Toggle theme"
            className="h-9 w-9 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsSection('profile');
              setActiveTab('settings');
            }}
            title={user.fullName}
            aria-label="Open profile"
            className="cursor-pointer rounded-full"
          >
            <Avatar src={user.profilePicture} name={user.fullName} size="sm" isOnline />
          </button>
        </div>
      </nav>

      {/* Main Content Shell */}
      {activeTab === 'settings' ? (
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden pb-16 md:pb-0">
          <SettingsPanel
            user={user}
            blockedContacts={contacts.filter((c) => c.isBlocked)}
            theme={theme}
            initialSection={settingsSection}
            onToggleTheme={toggleTheme}
            onUserUpdated={setUser}
            onUnblockContact={async (contactId) => {
              await apiFetch(`/api/contacts/${contactId}`, {
                method: 'PATCH',
                body: JSON.stringify({ isBlocked: false }),
              });
              await refreshContacts();
            }}
            onLogout={handleLogout}
          />
        </main>
      ) : (
        <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden pb-16 md:pb-0">
          {/* Master List Column */}
          <aside
            className={`${
              activeConversation ? 'hidden md:flex' : 'flex'
            } w-full md:w-[340px] lg:w-[360px] border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] flex-col shrink-0`}
          >
            <header className="h-16 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
              <h1 className="text-lg font-semibold tracking-tight capitalize">{activeTab}</h1>
              <div className="flex items-center gap-2 md:hidden">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="h-8 w-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsSection('profile');
                    setActiveTab('settings');
                    setActiveConversationId(null);
                  }}
                  aria-label="Open profile"
                  title={user.fullName}
                  className="rounded-full cursor-pointer"
                >
                  <Avatar src={user.profilePicture} name={user.fullName} size="xs" isOnline />
                </button>
              </div>
            </header>

            {activeTab === 'chats' && (
              <>
                <div className="p-3 border-b border-[var(--border-hairline)]">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                      placeholder="Search conversations…"
                      className="w-full h-9 pl-8 pr-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                  {filteredConversations.length === 0 ? (
                    <div className="p-8 text-center space-y-3">
                      <p className="text-xs text-[var(--text-muted)]">
                        No conversations yet. Find a contact by phone number or username to start
                        messaging.
                      </p>
                      <button
                        onClick={() => setActiveTab('contacts')}
                        className="px-3.5 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
                      >
                        Go to Contacts
                      </button>
                    </div>
                  ) : (
                    filteredConversations.map((conv) => {
                      const isGroup = conv.type === 'group';
                      const peer = !isGroup
                        ? conv.participants.find((p) => p.id !== user.id)
                        : null;
                      const label = isGroup
                        ? conv.groupName || 'Group'
                        : peer?.fullName || 'Conversation';
                      const avatar = isGroup ? conv.groupImage : peer?.profilePicture;
                      const selected = conv.id === activeConversationId;
                      const preview = conv.lastMessage
                        ? conv.lastMessage.isDeleted
                          ? 'Message deleted'
                          : conv.lastMessage.isEncrypted
                            ? (decryptedTexts[conv.lastMessage.id] ?? '🔒 Encrypted message')
                            : conv.lastMessage.content || 'Attachment'
                        : 'No messages yet';

                      return (
                        <button
                          key={conv.id}
                          onClick={() => selectConversation(conv)}
                          className={`w-full px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[var(--accent-soft)]'
                              : 'hover:bg-[var(--bg-hover)]/60'
                          }`}
                        >
                          <Avatar
                            src={avatar}
                            name={label}
                            size="md"
                            isOnline={!isGroup && Boolean(peer?.isOnline)}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium truncate">{label}</span>
                              {conv.lastMessage && (
                                <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                                  {new Date(conv.lastMessage.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="text-xs text-[var(--text-secondary)] truncate">
                                {preview}
                              </span>
                              {conv.unreadCount > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums shrink-0">
                                  {conv.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {activeTab === 'status' && (
              <StatusPanel
                selfUser={user}
                onOpenPrivacySettings={() => {
                  setSettingsSection('privacy');
                  setActiveTab('settings');
                }}
              />
            )}

            {activeTab === 'contacts' && (
              <ContactsPanel
                contacts={contacts}
                onRefreshContacts={refreshContacts}
                onStartChat={handleStartChatWithUser}
                onStartCall={(peer, type) => startCall(peer, type, null)}
              />
            )}

            {activeTab === 'calls' && (
              <CallsPanel
                selfUserId={user.id}
                calls={calls}
                onStartPrivateCall={(peer, type) => startCall(peer, type, null)}
                onJoinGroupCall={(call) =>
                  joinGroupCall({
                    roomId: call.roomId,
                    conversationId: call.conversationId,
                    title: 'Group Conference',
                    callType: call.callType,
                  })
                }
              />
            )}

            {activeTab === 'groups' && (
              <GroupsPanel
                groups={groupConversations}
                contacts={contacts}
                activeConversationId={activeConversationId}
                onSelectConversation={selectConversation}
                onGroupCreated={async (conv) => {
                  await refreshConversations();
                  await selectConversation(conv);
                }}
                onStartGroupCall={(conv, callType) => handleStartOrJoinGroupCall(conv, callType)}
              />
            )}
          </aside>

          {/* Active Conversation Stage */}
          <main
            className={`${
              activeConversation ? 'flex' : 'hidden md:flex'
            } flex-1 flex-col min-w-0 min-h-0`}
          >
            {activeConversation ? (
              <ChatThread
                selfUser={user}
                conversation={activeConversation}
                messages={messagesByConv[activeConversation.id] || []}
                decryptedTexts={decryptedTexts}
                loadingMessages={loadingMsgs}
                hasMoreMessages={Boolean(hasMoreByConv[activeConversation.id])}
                typingUsers={Object.values(typingByConv[activeConversation.id] || {})}
                activeGroupCallBanner={
                  groupCallInvites[activeConversation.id]
                    ? {
                        roomId: groupCallInvites[activeConversation.id].roomId,
                        callType: groupCallInvites[activeConversation.id].callType,
                      }
                    : null
                }
                onBackMobile={() => setActiveConversationId(null)}
                onToggleInspector={() => setShowInspector((v) => !v)}
                onLoadMore={loadOlderMessages}
                onSendMessage={handleSendMessage}
                onDeleteMessage={handleDeleteMessage}
                onTypingChange={handleTypingChange}
                onStartPrivateCall={(peer, callType) =>
                  startCall(peer, callType, activeConversation.id)
                }
                onStartOrJoinGroupCall={(callType, existingRoomId) =>
                  handleStartOrJoinGroupCall(activeConversation, callType, existingRoomId)
                }
              />
            ) : activeTab === 'status' ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[var(--bg-app)]">
                <div className="h-16 w-16 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent)] shadow-xs">
                  <CircleDot className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-lg font-semibold tracking-tight">
                  Share Status Updates
                </h2>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-sm">
                  Click any contact on the left to view their 24-hour text, photo, or video updates, or post your own from the Status panel.
                </p>
                <div className="mt-5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Your status updates are end-to-end encrypted
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[var(--bg-app)]">
                <div className="h-16 w-16 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center shadow-xs">
                  <GeoChatLogo size={38} />
                </div>
                <h2 className="mt-4 text-lg font-semibold tracking-tight">
                  Welcome to GeoChat
                </h2>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-sm">
                  Select a conversation from the sidebar, find someone by phone number or @username, or start a video call.
                </p>
                <div className="mt-5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  End-to-end encrypted messaging & calling
                </div>
              </div>
            )}
          </main>

          {/* Optional Right Inspector */}
          {activeConversation && showInspector && (
            <RightInspector
              selfUser={user}
              conversation={activeConversation}
              messages={messagesByConv[activeConversation.id] || []}
              contacts={contacts}
              onClose={() => setShowInspector(false)}
              onStartPrivateCall={(peer, callType) =>
                startCall(peer, callType, activeConversation.id)
              }
              onStartGroupCall={(callType) =>
                handleStartOrJoinGroupCall(activeConversation, callType)
              }
              onAddContact={async (peer) => {
                await apiFetch('/api/contacts', {
                  method: 'POST',
                  body: JSON.stringify({ contactUserId: peer.id, customName: peer.fullName }),
                });
                await refreshContacts();
              }}
              onToggleBlock={async (contact) => {
                await apiFetch(`/api/contacts/${contact.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ isBlocked: !contact.isBlocked }),
                });
                await refreshContacts();
              }}
            />
          )}
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 h-16 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-around px-2 z-30"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id);
                if (item.id !== 'chats') setActiveConversationId(null);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-medium cursor-pointer ${
                active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-0.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-white text-[9px] font-semibold flex items-center justify-center">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* In-app Message Notification Toast */}
      {messageToast && (
        <div className="fixed top-4 right-4 z-40 max-w-xs w-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-3.5 shadow-xl flex items-start gap-3">
          <Avatar src={messageToast.senderAvatar} name={messageToast.senderName} size="sm" />
          <button
            type="button"
            onClick={() => {
              const conv = conversations.find((c) => c.id === messageToast.conversationId);
              setMessageToast(null);
              if (conv) selectConversation(conv);
            }}
            className="flex-1 min-w-0 text-left cursor-pointer"
          >
            <div className="text-xs font-semibold truncate">{messageToast.senderName}</div>
            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
              {messageToast.preview}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMessageToast(null)}
            aria-label="Dismiss notification"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Incoming Group Call Invite Toast */}
      {!groupCall.active &&
        callState.phase === 'idle' &&
        incomingInviteList.length > 0 && (
          <div className="fixed top-4 right-4 z-40 max-w-xs w-full bg-[var(--bg-surface)] border border-[var(--accent)] rounded-2xl p-4 shadow-xl space-y-3">
            {(() => {
              const [convId, invite] = incomingInviteList[0];
              return (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[var(--accent)] uppercase tracking-wider">
                        Group {invite.callType} Call
                      </div>
                      <div className="text-sm font-semibold mt-0.5">{invite.groupName}</div>
                      <div className="text-xs text-[var(--text-muted)]">
                        Started by {invite.starterName}
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        setGroupCallInvites((prev) => {
                          const c = { ...prev };
                          delete c[convId];
                          return c;
                        })
                      }
                      className="text-[var(--text-muted)] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      const targetConv = conversations.find((c) => c.id === convId);
                      if (targetConv) {
                        handleStartOrJoinGroupCall(targetConv, invite.callType, invite.roomId);
                      } else {
                        joinGroupCall({
                          roomId: invite.roomId,
                          conversationId: convId,
                          title: invite.groupName,
                          callType: invite.callType,
                        });
                      }
                    }}
                    className="w-full h-9 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
                  >
                    Join Group Call
                  </button>
                </>
              );
            })()}
          </div>
        )}

      {/* 1:1 WebRTC Calling Overlay */}
      <CallingOverlay
        callState={callState}
        onAccept={acceptIncomingCall}
        onReject={rejectIncomingCall}
        onEndOrCancel={endOrCancelCall}
        onToggleMute={toggleMute}
        onToggleCamera={toggleCamera}
        onSwitchCamera={switchCamera}
        onClearError={clearError}
      />

      {/* Mediasoup SFU Multi-Participant Group Call Stage */}
      <GroupCallStage
        selfUser={user}
        groupCall={groupCall}
        onToggleMic={toggleGroupMic}
        onToggleCamera={toggleGroupCamera}
        onToggleScreenShare={toggleScreenShare}
        onLeave={leaveGroupCall}
      />
    </div>
  );
}
