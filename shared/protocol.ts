import { z } from 'zod';

export const DeviceTypeSchema = z.enum(['desktop', 'mobile', 'tablet']);
export type DeviceType = z.infer<typeof DeviceTypeSchema>;

export const SignalingPeerInfoSchema = z.object({
  peerId: z.string().uuid(),
  displayName: z.string().trim().min(1).max(48),
  deviceType: DeviceTypeSchema,
  osLabel: z.string().trim().min(1).max(32),
  avatarColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  animalId: z.string().min(1).max(24).optional(),
});
export type SignalingPeerInfo = z.infer<typeof SignalingPeerInfoSchema>;

export const WebRTCSignalDataSchema = z.object({
  sdp: z
    .object({
      type: z.enum(['offer', 'answer', 'pranswer', 'rollback']),
      sdp: z.string().max(65536).optional(),
    })
    .optional(),
  candidate: z
    .object({
      candidate: z.string().max(2048),
      sdpMid: z.string().max(128).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(128).nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type WebRTCSignalData = z.infer<typeof WebRTCSignalDataSchema>;

export const ClientSignalMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('register'),
    peer: SignalingPeerInfoSchema,
    roomSecrets: z.array(z.string().min(16).max(128)).max(100).default([]),
    allowNetworkDiscovery: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('update-profile'),
    displayName: z.string().trim().min(1).max(48),
    avatarColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    animalId: z.string().min(1).max(24).optional(),
  }),
  z.object({
    type: z.literal('pair-initiate'),
  }),
  z.object({
    type: z.literal('pair-join'),
    pairKey: z.string().regex(/^\d{6}$/),
  }),
  z.object({
    type: z.literal('unpair'),
    roomSecret: z.string().min(16).max(128),
  }),
  z.object({
    type: z.literal('room-join'),
    roomCode: z.string().regex(/^[A-Z0-9]{5}$/),
  }),
  z.object({
    type: z.literal('room-leave'),
    roomCode: z.string().regex(/^[A-Z0-9]{5}$/),
  }),
  z.object({
    type: z.literal('signal'),
    to: z.string().uuid(),
    data: WebRTCSignalDataSchema,
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);
export type ClientSignalMessage = z.infer<typeof ClientSignalMessageSchema>;

export const DiscoveryScopeSchema = z.enum(['lan', 'room', 'paired', 'network-hint']);
export type DiscoveryScope = z.infer<typeof DiscoveryScopeSchema>;

export const ServerSignalMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('welcome'),
    peerId: z.string().uuid(),
    mode: z.enum(['lan', 'hosted']),
    lanUrls: z.array(z.string()),
    isPrivateClient: z.boolean(),
    serverVersion: z.string(),
  }),
  z.object({
    type: z.literal('peers'),
    scope: DiscoveryScopeSchema,
    scopeKey: z.string(),
    peers: z.array(SignalingPeerInfoSchema),
  }),
  z.object({
    type: z.literal('peer-joined'),
    scope: DiscoveryScopeSchema,
    scopeKey: z.string(),
    peer: SignalingPeerInfoSchema,
  }),
  z.object({
    type: z.literal('peer-updated'),
    peer: SignalingPeerInfoSchema,
  }),
  z.object({
    type: z.literal('peer-left'),
    scope: DiscoveryScopeSchema,
    scopeKey: z.string(),
    peerId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('pair-key'),
    pairKey: z.string(),
    expiresAt: z.number(),
  }),
  z.object({
    type: z.literal('pair-success'),
    peer: SignalingPeerInfoSchema,
    roomSecret: z.string(),
  }),
  z.object({
    type: z.literal('pair-error'),
    reason: z.string(),
  }),
  z.object({
    type: z.literal('signal'),
    from: z.string().uuid(),
    data: WebRTCSignalDataSchema,
  }),
  z.object({
    type: z.literal('pong'),
  }),
]);
export type ServerSignalMessage = z.infer<typeof ServerSignalMessageSchema>;

// ─── WebRTC P2P Wire Protocol (travels ONLY over RTCDataChannel) ───────────────

export const P2PAttachmentMetaSchema = z.object({
  attachmentId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(128),
  size: z.number().int().nonnegative().max(100 * 1024 * 1024), // 100 MB cap per attachment
  isImage: z.boolean(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  thumbnailDataUrl: z.string().max(150_000).optional(),
  totalChunks: z.number().int().nonnegative(),
});
export type P2PAttachmentMeta = z.infer<typeof P2PAttachmentMetaSchema>;

export const P2PChatMessagePayloadSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().min(1).max(128),
  conversationType: z.enum(['direct', 'group']),
  senderId: z.string().uuid(),
  senderName: z.string().min(1).max(48),
  kind: z.enum(['text', 'image', 'file', 'system']),
  text: z.string().max(32_000),
  replyToId: z.string().uuid().optional(),
  attachment: P2PAttachmentMetaSchema.optional(),
  createdAt: z.number().int().positive(),
  lamport: z.number().int().nonnegative(),
  reactions: z.record(z.string(), z.array(z.string().uuid())).default({}),
});
export type P2PChatMessagePayload = z.infer<typeof P2PChatMessagePayloadSchema>;

export const P2PGroupStateSchema = z.object({
  groupId: z.string().uuid(),
  name: z.string().trim().min(1).max(64),
  avatarDataUrl: z.string().max(300_000).optional(),
  adminId: z.string().uuid(),
  participantIds: z.array(z.string().uuid()).min(1).max(64),
  participantProfiles: z.record(
    z.string().uuid(),
    z.object({
      peerId: z.string().uuid(),
      displayName: z.string().max(48),
      avatarColor: z.string(),
      animalId: z.string().max(24).optional(),
      avatarDataUrl: z.string().max(300_000).optional(),
    })
  ),
  epoch: z.number().int().nonnegative(),
  updatedAt: z.number().int().positive(),
  createdAt: z.number().int().positive(),
});
export type P2PGroupState = z.infer<typeof P2PGroupStateSchema>;

export const P2PWirePacketSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('profile-announce'),
    peerId: z.string().uuid(),
    displayName: z.string().min(1).max(48),
    avatarColor: z.string(),
    animalId: z.string().max(24).optional(),
    avatarDataUrl: z.string().max(300_000).optional(),
    deviceType: DeviceTypeSchema,
    osLabel: z.string().max(32),
  }),
  z.object({
    type: z.literal('chat-message'),
    message: P2PChatMessagePayloadSchema,
  }),
  z.object({
    type: z.literal('message-ack'),
    conversationId: z.string().min(1).max(128),
    messageIds: z.array(z.string().uuid()).max(200),
    status: z.enum(['delivered', 'read']),
    byPeerId: z.string().uuid(),
    at: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('reaction-update'),
    conversationId: z.string().min(1).max(128),
    messageId: z.string().uuid(),
    emoji: z.string().min(1).max(16),
    peerId: z.string().uuid(),
    action: z.enum(['add', 'remove']),
    at: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('typing'),
    conversationId: z.string().min(1).max(128),
    peerId: z.string().uuid(),
    isTyping: z.boolean(),
  }),
  z.object({
    type: z.literal('group-invite'),
    group: P2PGroupStateSchema,
    invitedBy: z.string().uuid(),
  }),
  z.object({
    type: z.literal('group-state-update'),
    group: P2PGroupStateSchema,
  }),
  z.object({
    type: z.literal('sync-hello'),
    conversations: z.array(
      z.object({
        conversationId: z.string().min(1).max(128),
        conversationType: z.enum(['direct', 'group']),
        knownMessageIds: z.array(z.string().uuid()).max(2000),
        groupEpoch: z.number().int().nonnegative().optional(),
      })
    ),
  }),
  z.object({
    type: z.literal('sync-batch'),
    conversationId: z.string().min(1).max(128),
    messages: z.array(P2PChatMessagePayloadSchema).max(200),
    group: P2PGroupStateSchema.optional(),
  }),
  z.object({
    type: z.literal('attachment-request'),
    attachmentId: z.string().uuid(),
    messageId: z.string().uuid(),
  }),
  z.object({
    type: z.literal('attachment-chunk-meta'),
    attachmentId: z.string().uuid(),
    messageId: z.string().uuid(),
    chunkIndex: z.number().int().nonnegative(),
    totalChunks: z.number().int().positive(),
    byteLength: z.number().int().positive(),
    dataBase64: z.string().max(128_000),
  }),
]);
export type P2PWirePacket = z.infer<typeof P2PWirePacketSchema>;

export function makeDirectConversationId(peerA: string, peerB: string): string {
  return [peerA, peerB].sort().join('::');
}
