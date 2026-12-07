export type PresenceStatus = 'online' | 'offline';

export interface PrivacySettings {
  discoverableByPhone: boolean;
  showLastSeen: 'everyone' | 'contacts' | 'nobody';
  showProfilePhoto: 'everyone' | 'contacts' | 'nobody';
  showAbout: 'everyone' | 'contacts' | 'nobody';
  showStatus: 'everyone' | 'contacts' | 'nobody';
  readReceipts: boolean;
  e2eeEnabled: boolean;
}

export interface UserDTO {
  id: string;
  fullName: string;
  username: string;
  phoneNumber: string; // E.164 normalized
  countryCode: string;
  profilePicture: string | null;
  about: string;
  isVerified: boolean;
  e2eePublicKey: string | null;
  privacySettings: PrivacySettings;
  lastSeen: string | null;
  isOnline?: boolean;
  createdAt: string;
}

export interface PublicUserDTO {
  id: string;
  fullName: string;
  username: string;
  phoneNumber?: string;
  profilePicture: string | null;
  about: string;
  e2eePublicKey?: string | null;
  lastSeen: string | null;
  isOnline?: boolean;
}

export interface ContactDTO {
  id: string;
  ownerId: string;
  contactUserId: string;
  customName: string;
  isBlocked: boolean;
  user: PublicUserDTO;
  createdAt: string;
}

export type ConversationType = 'private' | 'group';

export interface AttachmentDTO {
  id: string;
  url: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'file' | 'audio' | 'video';
}

export type MessageType = 'text' | 'image' | 'file' | 'system' | 'call';
export type DeliveryStatus = 'sent' | 'delivered' | 'read';

export interface MessageReplyPreviewDTO {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  messageType: MessageType;
}

export interface EncryptionMetaDTO {
  iv: string;
  senderPublicKey: string;
  recipientPublicKey?: string;
  version: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  sender?: PublicUserDTO;
  messageType: MessageType;
  content: string;
  isEncrypted?: boolean;
  encryptionMeta?: EncryptionMetaDTO | null;
  attachments: AttachmentDTO[];
  replyTo: MessageReplyPreviewDTO | null;
  deliveryStatus: DeliveryStatus;
  deliveredTo: string[];
  readBy: string[];
  isDeleted: boolean;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  type: ConversationType;
  participants: PublicUserDTO[];
  groupId: string | null;
  groupName: string | null;
  groupImage: string | null;
  groupDescription?: string | null;
  admins?: string[];
  lastMessage: MessageDTO | null;
  unreadCount: number;
  updatedAt: string;
  createdAt: string;
}

export type CallType = 'audio' | 'video';
export type CallMode = 'private' | 'group';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'rejected' | 'busy';

export interface CallDTO {
  id: string;
  callerId: string;
  caller?: PublicUserDTO;
  participants: PublicUserDTO[];
  conversationId: string | null;
  callType: CallType;
  callMode: CallMode;
  roomId: string;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  duration: number;
  status: CallStatus;
}

export interface GroupDTO {
  id: string;
  name: string;
  description: string;
  image: string | null;
  createdBy: string;
  members: PublicUserDTO[];
  admins: string[];
  conversationId: string;
  createdAt: string;
}

export type StatusMediaType = 'text' | 'image' | 'video';

export interface StatusViewerDTO {
  user: PublicUserDTO;
  viewedAt: string;
}

export interface StatusItemDTO {
  id: string;
  userId: string;
  type: StatusMediaType;
  content: string;
  mediaUrl: string | null;
  backgroundColor: string;
  isEncrypted?: boolean;
  viewers: StatusViewerDTO[];
  viewCount: number;
  viewedByMe: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface ContactStatusGroupDTO {
  user: PublicUserDTO;
  statuses: StatusItemDTO[];
  hasUnviewed: boolean;
  latestAt: string;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

// Socket.IO 1:1 & Messaging Events
export interface PrivateCallOfferPayload {
  callId: string;
  roomId: string;
  conversationId: string;
  targetUserId: string;
  callType: CallType;
}

export interface WebRTCSdpPayload {
  callId: string;
  targetUserId: string;
  sdp: RTCSessionDescriptionInit;
}

export interface WebRTCIcePayload {
  callId: string;
  targetUserId: string;
  candidate: RTCIceCandidateInit;
}

// Mediasoup SFU Signaling Contracts
export interface MediasoupPeerInfo {
  userId: string;
  fullName: string;
  username: string;
  profilePicture: string | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  connectionState: string;
}

export interface MediasoupProducerInfo {
  producerId: string;
  peerId: string;
  kind: 'audio' | 'video';
  source: 'mic' | 'camera' | 'screen';
}
