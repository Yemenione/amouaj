export type NavTab = 'live' | 'voice' | 'ludo' | 'friends' | 'calls' | 'moments' | 'rankings' | 'wallet' | 'profile';

export type DmPrivacy = 'friends' | 'everyone';

export type AdminSection =
  | 'overview'
  | 'rooms'
  | 'users'
  | 'ids'
  | 'gifts'
  | 'payouts'
  | 'moderation'
  | 'admins';

export type VipTier = 'none' | 'knight' | 'prince' | 'king' | 'emperor';

export type AvatarFrameId = 'none' | 'gold' | 'sapphire' | 'emerald' | 'crimson' | 'silver';

export type RoomThemeId = 'royal_violet' | 'royal_gold' | 'amber_night' | 'sapphire_palace' | 'emerald_majlis';

export type RoomCategory = 'pk' | 'music' | 'gaming' | 'talk' | 'voice';

export type RoomType = 'live' | 'voice';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface UserProfile {
  uid: string;
  numericId?: string;
  username?: string;
  displayName: string;
  email: string;
  photoURL?: string;
  coverUrl?: string;
  bio?: string;
  country?: string;
  avatarFrame?: AvatarFrameId;
  dmPrivacy?: DmPrivacy;
  coins: number;
  gameCoins?: number;
  spentCoins?: number;
  diamonds: number;
  vipTier: VipTier;
  isVerified?: boolean;
  bannedUntil?: string | null;
  banReason?: string | null;
  followersCount?: number;
  followingCount?: number;
  likesReceived?: number;
  receivedGifts?: Record<string, number>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicProfile {
  uid: string;
  numericId?: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  coverUrl?: string;
  bio?: string;
  country?: string;
  avatarFrame?: AvatarFrameId;
  dmPrivacy?: DmPrivacy;
  vipTier: VipTier;
  isVerified?: boolean;
  spentCoins?: number;
  diamonds?: number;
  followersCount?: number;
  followingCount?: number;
  likesReceived?: number;
  receivedGifts?: Record<string, number>;
  updatedAt?: unknown;
}

export interface FollowRelation {
  id: string;
  followerUid: string;
  targetUid: string;
  createdAt?: unknown;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  toName: string;
  fromAvatar?: string;
  toAvatar?: string;
  fromUsername?: string;
  toUsername?: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DmParticipantInfo {
  displayName: string;
  username?: string;
  photoURL?: string;
  vipTier?: VipTier;
  avatarFrame?: AvatarFrameId;
}

export interface DmThread {
  id: string;
  participantUids: string[];
  participantMap?: Record<string, DmParticipantInfo>;
  lastMessage?: string;
  lastSenderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DmMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  text: string;
  imageUrl?: string;
  replyToId?: string;
  replyToText?: string;
  createdAt?: unknown;
}

export interface RoomMemberEntry {
  uid: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  vipTier: VipTier;
  isVerified?: boolean;
  avatarFrame?: AvatarFrameId;
}

export interface HandRequestEntry {
  uid: string;
  displayName: string;
  photoURL?: string;
  vipTier: VipTier;
  avatarFrame?: AvatarFrameId;
  requestedAt: number;
}

export interface VoiceSeat {
  seatIndex: number;
  occupiedByUid: string;
  occupiedByName: string;
  occupiedByAvatar: string;
  occupiedByFrame?: AvatarFrameId;
  muted: boolean;
  hostMuted?: boolean;
  locked?: boolean;
  isSpeaking?: boolean;
}

export interface PinnedMessage {
  id: string;
  senderName: string;
  text: string;
  pinnedAt: number;
}

export interface LiveRoom {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  hostAvatar?: string;
  coverUrl: string;
  category: RoomCategory;
  roomType: RoomType;
  themeId?: RoomThemeId;
  notice?: string;
  isLive: boolean;
  isPk: boolean;
  isFeatured?: boolean;
  trendingUntil?: unknown;
  isLocked?: boolean;
  roomPin?: string;
  minVipTier?: VipTier;
  viewerCount: number;
  likesCount: number;
  diamondsEarned: number;
  pkOpponentName?: string;
  pkOpponentAvatar?: string;
  pkHostScore: number;
  pkOpponentScore: number;
  seats: VoiceSeat[];
  moderatorUids?: string[];
  bannedUids?: string[];
  roomMutedAll?: boolean;
  allowFreeMic?: boolean;
  allowGuests?: boolean;
  activeMembers?: RoomMemberEntry[];
  handRequests?: HandRequestEntry[];
  pinnedMessage?: PinnedMessage | null;
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemo?: boolean;
}

export interface RoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderUsername?: string;
  senderVip: VipTier;
  senderFrame?: AvatarFrameId;
  senderBubble?: string;
  senderBadge?: string;
  type: 'chat' | 'gift' | 'join' | 'system' | 'reaction';
  text: string;
  replyToId?: string;
  replyToSenderName?: string;
  replyToText?: string;
  mentions?: string[];
  giftName?: string;
  giftCoins?: number;
  createdAt?: unknown;
}

export interface MomentItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  caption: string;
  category: string;
  mediaUrl: string;
  durationLabel?: string;
  likesCount: number;
  likedByUids?: string[];
  commentsCount: number;
  giftsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemo?: boolean;
}

export interface MomentComment {
  id: string;
  momentId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: unknown;
}

export interface WalletTransaction {
  id: string;
  ownerId: string;
  ownerName: string;
  type: 'topup' | 'gift' | 'vip' | 'payout';
  amountCoins: number;
  amountUsd: number;
  description: string;
  targetRoomId?: string;
  targetName?: string;
  status: 'completed' | 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
}

export interface PayoutRequest {
  id: string;
  ownerId: string;
  creatorName: string;
  diamondsAmount: number;
  usdAmount: number;
  method: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemo?: boolean;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'room' | 'moment' | 'user';
  targetId: string;
  targetTitle: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemo?: boolean;
}

export interface VirtualGift {
  id: string;
  name: string;
  coins: number;
  accent: string;
  iconKey:
    | 'rose'
    | 'dallah'
    | 'gem'
    | 'lantern'
    | 'car'
    | 'crown'
    | 'falcon'
    | 'plane'
    | 'castle'
    | 'lion'
    | 'flag_sa'
    | 'flag_ae'
    | 'flag_ye'
    | 'flag_eg'
    | 'flag_kw'
    | 'flag_qa'
    | 'flag_iq'
    | 'flag_ma';
  tagline: string;
  active?: boolean;
  /** Optional transparent animated GIF/WebP URL (e.g. /gifts/rose.gif) */
  gifUrl?: string;
}

export interface GiftRecipient {
  uid: string;
  name: string;
}

export interface GiftSendOptions {
  quantity?: number;
  recipients?: GiftRecipient[];
}

export interface CoinPackage {
  id: string;
  coins: number;
  bonusCoins: number;
  priceUsd: number;
  label: string;
  featured?: boolean;
}

export interface VipTierConfig {
  id: Exclude<VipTier, 'none'>;
  name: string;
  priceCoins: number;
  vehicleName: string;
  badgeColor: string;
  perks: string[];
}

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  avatar: string;
  vipTier: VipTier;
  isVerified?: boolean;
  score: number;
  level: number;
  subtitle: string;
}

export interface AnnouncementBanner {
  id: string;
  message: string;
  active: boolean;
}

export type PresenceStatus = 'online' | 'in_call' | 'in_room' | 'busy';

export interface PresenceEntry {
  uid: string;
  displayName: string;
  photoURL?: string;
  vipTier: VipTier;
  isVerified?: boolean;
  status: PresenceStatus;
  activeRoomId?: string;
  lastSeen?: unknown;
}

export interface SdpPayload {
  type: 'offer' | 'answer';
  sdp: string;
}

export type CallStatus = 'ringing' | 'accepted' | 'rejected' | 'ended';

export type CallConnectionState =
  | 'idle'
  | 'ringing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ended';

export interface VoiceCallDoc {
  id: string;
  callerId: string;
  callerName: string;
  callerAvatar?: string;
  calleeId: string;
  calleeName: string;
  calleeAvatar?: string;
  status: CallStatus;
  offer?: SdpPayload;
  answer?: SdpPayload;
  durationSec?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IceCandidateDoc {
  id: string;
  fromUid: string;
  candidate: RTCIceCandidateInit;
  createdAt?: unknown;
}

export interface RoomPeerSignal {
  id: string;
  roomId: string;
  fromUid: string;
  fromName?: string;
  toUid: string;
  type: 'offer' | 'answer' | 'ice' | 'bye';
  payload?: Record<string, unknown>;
  createdAt?: unknown;
}

