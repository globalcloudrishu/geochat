export const APP_NAME = 'GeoChat';

export const LIMITS = {
  MAX_FULL_NAME_LENGTH: 64,
  MIN_USERNAME_LENGTH: 3,
  MAX_USERNAME_LENGTH: 28,
  MAX_ABOUT_LENGTH: 160,
  MAX_MESSAGE_LENGTH: 4000,
  MAX_GROUP_NAME_LENGTH: 80,
  MAX_GROUP_DESCRIPTION_LENGTH: 280,
  MAX_GROUP_MEMBERS: 50,
  MAX_CALL_PARTICIPANTS: 12,
  MAX_UPLOAD_BYTES: 10 * 1024 * 1024, // 10MB
  OTP_LENGTH: 6,
  OTP_TTL_SECONDS: 300,
  OTP_MAX_ATTEMPTS: 5,
  CALL_RING_TIMEOUT_MS: 45_000,
  PAGE_SIZE_MESSAGES: 40,
  PAGE_SIZE_CONVERSATIONS: 30,
  PAGE_SIZE_CONTACTS: 50,
  PAGE_SIZE_CALLS: 40,
} as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'audio/mpeg',
  'audio/webm',
  'video/mp4',
  'video/webm',
] as const;

export const SOCKET_EVENTS = {
  // Presence & User
  PRESENCE_UPDATE: 'presence:update',
  PRESENCE_SYNC: 'presence:sync',

  // Messaging
  CONVERSATION_JOIN: 'conversation:join',
  CONVERSATION_LEAVE: 'conversation:leave',
  CONVERSATION_UPDATED: 'conversation:updated',
  MESSAGE_SEND: 'message:send',
  MESSAGE_NEW: 'message:new',
  MESSAGE_DELIVERED: 'message:delivered',
  MESSAGE_READ: 'message:read',
  MESSAGE_STATUS_UPDATE: 'message:status_update',
  MESSAGE_DELETE: 'message:delete',
  MESSAGE_DELETED: 'message:deleted',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  TYPING_UPDATE: 'typing:update',

  // 1:1 WebRTC Calling
  CALL_INITIATE: 'call:initiate',
  CALL_INCOMING: 'call:incoming',
  CALL_ACCEPT: 'call:accept',
  CALL_ACCEPTED: 'call:accepted',
  CALL_REJECT: 'call:reject',
  CALL_REJECTED: 'call:rejected',
  CALL_CANCEL: 'call:cancel',
  CALL_CANCELLED: 'call:cancelled',
  CALL_END: 'call:end',
  CALL_ENDED: 'call:ended',
  CALL_MISSED: 'call:missed',
  CALL_BUSY: 'call:busy',
  CALL_OFFER: 'call:offer',
  CALL_ANSWER: 'call:answer',
  CALL_ICE_CANDIDATE: 'call:ice_candidate',
  CALL_MEDIA_STATE: 'call:media_state',

  // Group Call Notification (Signaling server -> room/users)
  GROUP_CALL_STARTED: 'group_call:started',
  GROUP_CALL_INVITE: 'group_call:invite',
  GROUP_CALL_ENDED: 'group_call:ended',
} as const;

export const MEDIASOUP_EVENTS = {
  JOIN_ROOM: 'ms:join_room',
  LEAVE_ROOM: 'ms:leave_room',
  GET_ROUTER_RTP_CAPABILITIES: 'ms:get_router_rtp_capabilities',
  CREATE_WEBRTC_TRANSPORT: 'ms:create_webrtc_transport',
  CONNECT_TRANSPORT: 'ms:connect_transport',
  PRODUCE: 'ms:produce',
  CONSUME: 'ms:consume',
  RESUME_CONSUMER: 'ms:resume_consumer',
  CLOSE_PRODUCER: 'ms:close_producer',
  PAUSE_PRODUCER: 'ms:pause_producer',
  RESUME_PRODUCER: 'ms:resume_producer',
  PEER_JOINED: 'ms:peer_joined',
  PEER_LEFT: 'ms:peer_left',
  NEW_PRODUCER: 'ms:new_producer',
  PRODUCER_CLOSED: 'ms:producer_closed',
  PRODUCER_PAUSED: 'ms:producer_paused',
  PRODUCER_RESUMED: 'ms:producer_resumed',
  ACTIVE_SPEAKER: 'ms:active_speaker',
  PEER_STATE_CHANGED: 'ms:peer_state_changed',
  ROOM_CLOSED: 'ms:room_closed',
} as const;
