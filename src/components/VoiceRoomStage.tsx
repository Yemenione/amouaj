import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  AtSign,
  AudioLines,
  Award,
  Check,
  Coins,
  Copy,
  Crown,
  Diamond,
  Flag,
  Flame,
  Gift,
  Hand,
  ImagePlus,
  KeyRound,
  Lock,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  Palette,
  Pin,
  Power,
  Reply,
  Send,
  Share2,
  Shield,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trophy,
  Unlock,
  UserMinus,
  Users,
  UserX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  arrayRemove,
  arrayUnion,
  collection,
  db,
  doc,
  getDoc,
  handleFirestoreError,
  limit,
  onSnapshot,
  orderBy,
  query,
  safeId,
  serverTimestamp,
  setDoc,
  updateDoc,
} from '../lib/db';
import { GIFT_EARNING_RATE, VIP_LABELS, VIP_TIERS } from '../data/catalog';
import {
  listAudioInputDevices,
  MicMeterHandle,
  playRoomEffect,
  playSeatTone,
  startMicLevelMonitor,
} from '../lib/audioEngine';
import {
  calcGiftEarning,
  calcRoomHeat,
  copyToClipboard,
  deriveUsername,
  extractMentions,
  formatHandle,
  formatHeatScore,
  getNumericId,
  splitTextByMentions,
} from '../lib/chatUtils';
import { compressImageFile } from '../lib/imageUpload';
import { supabase } from '../lib/supabase';
import {
  getRoomTheme,
  PROFILE_COVER_PRESETS,
  ROOM_REACTION_EMOJIS,
  ROOM_THEMES,
  VIP_STYLES,
} from '../lib/royalThemes';
import { useVisualViewportLock } from '../lib/useVisualViewport';
import { AgoraVoiceEngine } from '../lib/agoraVoice';
import { RoomVoiceMesh } from '../lib/webrtc';
import {
  GiftRecipient,
  AvatarFrameId,
  GiftSendOptions,
  LiveRoom,
  OperationType,
  RoomMemberEntry,
  RoomMessage,
  RoomThemeId,
  UserProfile,
  VipTier,
  VirtualGift,
  VoiceSeat,
} from '../types';
import { FramedAvatar } from './FramedAvatar';
import { ActiveGiftAnimation, GiftAnimationOverlay } from './GiftAnimationOverlay';
import { GiftIcon } from './GiftIcon';
import { MediaImage } from './MediaImage';
import { ProfileModalTarget, PublicProfileModal } from './PublicProfileModal';
import { RoomShareModal, ShareFriendOption } from './RoomShareModal';
import { STORE_VEHICLES } from './StoreSection';
import { VIP_VEHICLE_LABELS, VipEntranceOverlay } from './VipEntranceOverlay';

interface VoiceRoomStageProps {
  room: LiveRoom;
  giftCatalog: VirtualGift[];
  userProfile: UserProfile | null;
  roomRank?: number;
  followedUids: Set<string>;
  ownedInventoryKeys?: Set<string>;
  shareFriends?: ShareFriendOption[];
  onShareRoomToFriend?: (room: LiveRoom, friend: ShareFriendOption) => Promise<void>;
  onShareRoomToMoments?: (room: LiveRoom) => Promise<void>;
  onToggleFollow: (targetUid: string) => void;
  onDirectCall?: (target: ProfileModalTarget) => void;
  minimized?: boolean;
  onMinimize?: () => void;
  onOpenMessages?: () => void;
  messagesBadgeCount?: number;
  onClose: (notice?: string) => void;
  onRequireAuth: () => void;
  onUpdateSeats: (room: LiveRoom, seats: VoiceSeat[]) => Promise<void>;
  onSendGift: (
    room: LiveRoom,
    gift: VirtualGift,
    options?: GiftSendOptions,
  ) => Promise<boolean>;
  onSubmitReport: (
    targetType: 'room' | 'moment' | 'user',
    targetId: string,
    targetTitle: string,
    reason: string,
  ) => Promise<void>;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  offsetPct: number;
}

interface FloatingVoiceGift {
  id: string;
  gift: VirtualGift;
  senderName: string;
  recipientLabel: string;
  quantity: number;
}

const TOTAL_SEATS = 9; // 1 center Host + 8 guest speaker seats (2 right, 2 left, 4 bottom)

const QUICK_CHAT_CHIPS = [
  'السلام عليكم 👋',
  'منورين المجلس',
  'عاشت أصواتكم',
  'أهلاً بالجميع',
];

// Calm symmetric envelope for the centered audio spectrum equalizer
const SPECTRUM_BASE = [
  0.14, 0.18, 0.24, 0.2, 0.34, 0.44, 0.26, 0.3, 0.56, 0.38, 0.48, 0.68, 0.44,
  0.76, 0.92, 0.62, 0.82, 0.52, 0.66, 0.42, 0.56, 0.32, 0.4, 0.24, 0.3, 0.18,
  0.22, 0.15, 0.12,
];

function formatMessageTime(ts: unknown): string {
  const millis = (ts as { toMillis?: () => number } | null | undefined)?.toMillis?.();
  if (!millis) return 'الآن';
  try {
    return new Date(millis).toLocaleTimeString('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

function SoundWaveArcs({
  side,
  color,
  active,
}: {
  side: 'left' | 'right';
  color: string;
  active: boolean;
}) {
  return (
    <svg
      viewBox="0 0 28 72"
      fill="none"
      aria-hidden="true"
      className={`w-5 h-12 sm:w-7 sm:h-16 shrink-0 transition-opacity duration-300 ${
        side === 'left' ? 'scale-x-[-1]' : ''
      } ${active ? 'opacity-95' : 'opacity-30'}`}
    >
      <path
        d="M5 24C9.5 31 9.5 41 5 48"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
        className={active ? 'animate-sound-arc' : ''}
      />
      <path
        d="M12.5 16C20 28.5 20 43.5 12.5 56"
        stroke={color}
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0.72"
        className={active ? 'animate-sound-arc-delay-1' : ''}
      />
      <path
        d="M20 8C30 25 30 47 20 64"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.46"
        className={active ? 'animate-sound-arc-delay-2' : ''}
      />
    </svg>
  );
}

const EMPTY_OWNED_KEYS = new Set<string>();

export function VoiceRoomStage({
  room,
  giftCatalog,
  userProfile,
  roomRank,
  followedUids,
  ownedInventoryKeys = EMPTY_OWNED_KEYS,
  shareFriends = [],
  onShareRoomToFriend,
  onShareRoomToMoments,
  onToggleFollow,
  onDirectCall,
  minimized = false,
  onMinimize,
  onOpenMessages,
  messagesBadgeCount = 0,
  onClose,
  onRequireAuth,
  onUpdateSeats,
  onSendGift,
  onSubmitReport,
}: VoiceRoomStageProps) {
  const [liveRoom, setLiveRoom] = useState<LiveRoom>(room);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [pendingMessages, setPendingMessages] = useState<RoomMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(!room.isDemo);
  const [chatError, setChatError] = useState('');
  const [chatEmojiOpen, setChatEmojiOpen] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState<RoomMessage | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [roomLinkCopied, setRoomLinkCopied] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [prevSpeakerVol, setPrevSpeakerVol] = useState(85);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [vipEntranceBanner, setVipEntranceBanner] = useState<{
    id: string;
    text: string;
    vipTier: Exclude<VipTier, 'none'>;
    vehicleLabel?: string;
    imageUrl?: string;
    blendScreen?: boolean;
  } | null>(null);
  const vipJoinSentRef = useRef<string | null>(null);

  // Drawers & modals
  const [giftOpen, setGiftOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState('');
  const [selectedRecipientKey, setSelectedRecipientKey] = useState('');
  const [giftQuantity, setGiftQuantity] = useState<1 | 5 | 10>(1);
  const [floatingGifts, setFloatingGifts] = useState<FloatingVoiceGift[]>([]);
  const [activeGiftAnim, setActiveGiftAnim] = useState<ActiveGiftAnimation | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [membersTab, setMembersTab] = useState<'active' | 'hands' | 'banned'>('active');
  const [supportersOpen, setSupportersOpen] = useState(false);
  const [chatFilter, setChatFilter] = useState<'all' | 'chat' | 'gift' | 'system'>('all');
  const [roomIdCopied, setRoomIdCopied] = useState(false);
  const [boostingTrend, setBoostingTrend] = useState(false);
  const [trendConfirm, setTrendConfirm] = useState<{ priceCoins: number; durationMinutes: number } | null>(null);
  const [loadingTrendCfg, setLoadingTrendCfg] = useState(false);
  const [giftCategoryTab, setGiftCategoryTab] = useState<'all' | 'luxury' | 'flags' | 'classic'>('all');
  const [showQuickChips, setShowQuickChips] = useState(true);
  const [pkSecondsLeft, setPkSecondsLeft] = useState(0);
  const [pkWinnerText, setPkWinnerText] = useState('');
  const [themeOpen, setThemeOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [sendingGift, setSendingGift] = useState(false);
  const [noticeDraft, setNoticeDraft] = useState(room.notice || '');
  const [lockDraft, setLockDraft] = useState(Boolean(room.isLocked));
  const [pinDraft, setPinDraft] = useState(room.roomPin || '');
  const [vipDraft, setVipDraft] = useState<VipTier>(room.minVipTier || 'none');
  const [titleDraft, setTitleDraft] = useState(room.title || '');
  const [allowFreeMicDraft, setAllowFreeMicDraft] = useState(room.allowFreeMic !== false);
  const [allowGuestsDraft, setAllowGuestsDraft] = useState(room.allowGuests !== false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [wallpaperMsg, setWallpaperMsg] = useState('');
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [micHint, setMicHint] = useState('');
  const [selectedProfile, setSelectedProfile] = useState<ProfileModalTarget | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  // Real Web Audio / WebRTC state
  const [micLevel, setMicLevel] = useState(0);
  const [micEnabled, setMicEnabled] = useState(false);
  const [micError, setMicError] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [speakerVolume, setSpeakerVolume] = useState(85);
  const [peerLevels, setPeerLevels] = useState<Record<string, number>>({});
  const [peerStates, setPeerStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [mutedPeers, setMutedPeers] = useState<Record<string, boolean>>({});
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [guestCount, setGuestCount] = useState(0);
  const guestSessionKeyRef = useRef<string>(`guest-${Math.random().toString(36).slice(2, 10)}`);

  // Track unauthenticated Guest visitors live via Supabase Realtime Presence (zero DB writes)
  useEffect(() => {
    if (room.isDemo) return undefined;
    const isGuest = !userProfile;
    const channel = supabase.channel(`room-guests-${room.id}`, {
      config: { presence: { key: isGuest ? guestSessionKeyRef.current : `member-${userProfile.uid}` } },
    });

    const syncCount = () => {
      const state = channel.presenceState() as Record<string, Array<{ guest?: boolean }>>;
      let count = 0;
      Object.values(state).forEach((entries) => {
        if (Array.isArray(entries) && entries.some((e) => e?.guest)) count += 1;
      });
      setGuestCount(count);
    };

    channel
      .on('presence', { event: 'sync' }, syncCount)
      .on('presence', { event: 'join' }, syncCount)
      .on('presence', { event: 'leave' }, syncCount)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && isGuest) {
          await channel.track({ guest: true, joinedAt: Date.now() });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [room.id, room.isDemo, userProfile]);

  const viewport = useVisualViewportLock(!minimized);
  const micHandleRef = useRef<MicMeterHandle | null>(null);
  const meshRef = useRef<RoomVoiceMesh | AgoraVoiceEngine | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  const initialChatScrolledRef = useRef(false);
  const ejectedRef = useRef(false);
  const seenReactionIdsRef = useRef(new Set<string>());
  const initialMessagesLoadedRef = useRef(false);
  const mountedAtRef = useRef(Date.now());

  useEffect(() => {
    setLiveRoom(room);
    setNoticeDraft(room.notice || '');
    setLockDraft(Boolean(room.isLocked));
    setPinDraft(room.roomPin || '');
    setVipDraft(room.minVipTier || 'none');
  }, [room]);

  // Real live session duration clock
  useEffect(() => {
    const startMs =
      (liveRoom.createdAt as { toMillis?: () => number } | null | undefined)?.toMillis?.() ||
      mountedAtRef.current;
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [liveRoom.createdAt]);

  // Real-time room snapshot for persisted rooms (seats, theme, wallpaper, lock, VIP, notice, close)
  useEffect(() => {
    if (room.isDemo) return undefined;
    const roomPath = `liveRooms/${room.id}`;
    const unsub = onSnapshot(
      doc(db, roomPath),
      (snap) => {
        if (!snap.exists()) {
          if (!ejectedRef.current) {
            ejectedRef.current = true;
            void meshRef.current?.attachLocalStream(null, true);
            micHandleRef.current?.stop();
            micHandleRef.current = null;
            onClose('تم إغلاق الغرفة.');
          }
          return;
        }
        const next = { id: snap.id, ...snap.data(), isDemo: false } as LiveRoom;
        setLiveRoom(next);
        if (!next.isLive && !ejectedRef.current) {
          ejectedRef.current = true;
          void meshRef.current?.attachLocalStream(null, true);
          micHandleRef.current?.stop();
          micHandleRef.current = null;
          onClose('تم إغلاق الغرفة وإنهاء البث.');
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, roomPath);
      },
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, room.isDemo]);

  // Register self in activeMembers (bounded array) for persisted rooms so host/mod can manage listeners
  useEffect(() => {
    if (room.isDemo || !userProfile) return undefined;
    const myEntry: RoomMemberEntry = {
      uid: userProfile.uid,
      username: userProfile.username || deriveUsername(userProfile.displayName, userProfile.uid),
      displayName: userProfile.displayName.slice(0, 80),
      photoURL: userProfile.photoURL || '',
      vipTier: userProfile.vipTier,
      avatarFrame: userProfile.avatarFrame || 'none',
    };
    const roomRef = doc(db, 'liveRooms', room.id);
    const currentBanned = room.bannedUids || [];
    if (currentBanned.includes(userProfile.uid)) return undefined;

    void updateDoc(roomRef, {
      activeMembers: arrayUnion(myEntry),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return () => {
      void updateDoc(roomRef, {
        activeMembers: arrayRemove(myEntry),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, room.isDemo, userProfile?.uid]);

  const isHost = Boolean(userProfile && userProfile.uid === liveRoom.hostId);
  const moderators = liveRoom.moderatorUids || [];
  const bannedUids = liveRoom.bannedUids || [];
  const isModerator = Boolean(userProfile && moderators.includes(userProfile.uid));
  const canModerate = isHost || isModerator;
  const roomMutedAll = Boolean(liveRoom.roomMutedAll);
  const theme = getRoomTheme(liveRoom.themeId || 'royal_violet');

  const normalizedSeats: VoiceSeat[] = useMemo(
    () =>
      Array.from({ length: TOTAL_SEATS }, (_, idx) => {
        const existing = liveRoom.seats.find((s) => s.seatIndex === idx);
        return (
          existing || {
            seatIndex: idx,
            occupiedByUid: '',
            occupiedByName: '',
            occupiedByAvatar: '',
            occupiedByFrame: 'none',
            muted: false,
            hostMuted: false,
            locked: false,
          }
        );
      }),
    [liveRoom.seats],
  );

  const mySeat = userProfile
    ? normalizedSeats.find((s) => s.occupiedByUid === userProfile.uid)
    : undefined;
  const isForceMutedByHost = Boolean(mySeat?.hostMuted) || (roomMutedAll && !canModerate);

  // Compute ranked supporters list for this room session
  const { supportersList, totalRoomSupport, topSupporter } = useMemo(() => {
    const totals = new Map<
      string,
      { uid: string; name: string; coins: number; avatar?: string; frame?: AvatarFrameId; vipTier: VipTier }
    >();
    let sum = 0;
    for (const m of messages) {
      if (m.type !== 'gift' || !m.senderId) continue;
      const amt = Number(m.giftCoins || 0);
      if (amt <= 0) continue;
      sum += amt;
      const prev = totals.get(m.senderId);
      const seat = normalizedSeats.find((s) => s.occupiedByUid === m.senderId);
      const member = (liveRoom.activeMembers || []).find((am) => am.uid === m.senderId);
      if (prev) {
        prev.coins += amt;
        prev.name = m.senderName || prev.name;
      } else {
        totals.set(m.senderId, {
          uid: m.senderId,
          name: m.senderName || member?.displayName || seat?.occupiedByName || 'داعم',
          coins: amt,
          avatar: member?.photoURL || seat?.occupiedByAvatar || '',
          frame: m.senderFrame || member?.avatarFrame || seat?.occupiedByFrame || 'none',
          vipTier: m.senderVip || member?.vipTier || 'none',
        });
      }
    }
    const list = Array.from(totals.values())
      .sort((a, b) => b.coins - a.coins)
      .map((entry, idx) => ({
        ...entry,
        rank: idx + 1,
        pct: sum > 0 ? Math.max(1, Math.round((entry.coins / sum) * 100)) : 0,
      }));
    return {
      supportersList: list,
      totalRoomSupport: sum,
      topSupporter: list[0] || null,
    };
  }, [messages, normalizedSeats, liveRoom.activeMembers]);

  const allowFreeMic = liveRoom.allowFreeMic !== false;
  const handRequests = liveRoom.handRequests || [];
  const hasRaisedHand = Boolean(userProfile && handRequests.some((h) => h.uid === userProfile.uid));

  const savedBubble =
    typeof window !== 'undefined' && userProfile?.uid
      ? window.localStorage.getItem(`mawj_equipped_bubble:${userProfile.uid}`) || ''
      : '';
  const savedBadge =
    typeof window !== 'undefined' && userProfile?.uid
      ? window.localStorage.getItem(`mawj_equipped_badge:${userProfile.uid}`) || ''
      : '';
  const myBubbleId =
    savedBubble && ownedInventoryKeys.has(`badge:${savedBubble}`)
      ? savedBubble
      : ownedInventoryKeys.has('badge:bubble_crimson')
        ? 'bubble_crimson'
        : ownedInventoryKeys.has('badge:bubble_neon')
          ? 'bubble_neon'
          : ownedInventoryKeys.has('badge:bubble_gold')
            ? 'bubble_gold'
            : undefined;
  const myBadgeId =
    savedBadge && ownedInventoryKeys.has(`badge:${savedBadge}`)
      ? savedBadge
      : ownedInventoryKeys.has('badge:badge_top')
        ? 'badge_top'
        : ownedInventoryKeys.has('badge:badge_legend')
          ? 'badge_legend'
          : undefined;

  const handlePinMessage = async (msg: RoomMessage) => {
    if (!canModerate || room.isDemo) return;
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        pinnedMessage: {
          id: msg.id,
          senderName: msg.senderName,
          text: msg.text.slice(0, 200),
          pinnedAt: Date.now(),
        },
        updatedAt: serverTimestamp(),
      });
      setMicHint('📌 تم تثبيت الرسالة في أعلى الدردشة.');
    } catch {
      setMicHint('تعذر تثبيت الرسالة.');
    }
  };

  const handleUnpinMessage = async () => {
    if (!canModerate || room.isDemo) return;
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        pinnedMessage: null,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore
    }
  };

  const handleToggleRaiseHand = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (mySeat) return;
    if (room.isDemo) {
      setMicHint('هذه غرفة تجريبية. افتح غرفتك بحسابك لاستخدام طلب المايك.');
      return;
    }
    const existing = handRequests.filter((h) => h.uid !== userProfile.uid);
    const next = hasRaisedHand
      ? existing
      : [
          ...existing,
          {
            uid: userProfile.uid,
            displayName: userProfile.displayName,
            photoURL: userProfile.photoURL || '',
            vipTier: userProfile.vipTier || 'none',
            avatarFrame: userProfile.avatarFrame || 'none',
            requestedAt: Date.now(),
          },
        ];
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        handRequests: next,
        updatedAt: serverTimestamp(),
      });
      setMicHint(hasRaisedHand ? 'تم إلغاء طلب المايك.' : '✋ تم إرسال طلب المايك للمضيف.');
    } catch {
      setMicHint('تعذر تحديث طلب المايك الآن.');
    }
  };

  const handleApproveHandRequest = async (req: {
    uid: string;
    displayName: string;
    photoURL?: string;
    avatarFrame?: AvatarFrameId;
  }) => {
    if (!canModerate) return;
    const freeSeat = normalizedSeats.find(
      (s) => s.seatIndex > 0 && !s.occupiedByUid && !s.locked,
    );
    if (!freeSeat) {
      setMicHint('لا يوجد مقعد شاغر غير مقفل حالياً.');
      return;
    }
    const nextSeats = normalizedSeats.map((s) =>
      s.seatIndex === freeSeat.seatIndex
        ? {
            ...s,
            occupiedByUid: req.uid,
            occupiedByName: req.displayName,
            occupiedByAvatar: req.photoURL || '',
            occupiedByFrame: req.avatarFrame || 'none',
            muted: true,
            hostMuted: false,
          }
        : s,
    );
    const nextHands = handRequests.filter((h) => h.uid !== req.uid);
    try {
      await onUpdateSeats(liveRoom, nextSeats);
      await updateDoc(doc(db, 'liveRooms', room.id), {
        handRequests: nextHands,
        updatedAt: serverTimestamp(),
      });
      setMicHint(`تم إصعاد ${req.displayName} إلى المقعد ${freeSeat.seatIndex + 1}.`);
    } catch {
      setMicHint('تعذر إصعاد العضو.');
    }
  };

  const handleRejectHandRequest = async (uid: string) => {
    if (!canModerate) return;
    const nextHands = handRequests.filter((h) => h.uid !== uid);
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        handRequests: nextHands,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore
    }
  };

  // Enforce real-time kick/ban ejection
  useEffect(() => {
    if (!userProfile || room.isDemo || ejectedRef.current) return;
    if (bannedUids.includes(userProfile.uid) && !isHost) {
      ejectedRef.current = true;
      void meshRef.current?.attachLocalStream(null, true);
      micHandleRef.current?.stop();
      micHandleRef.current = null;
      onClose('تم طردك وحظرك من هذه الغرفة بواسطة إدارة الغرفة.');
    }
  }, [bannedUids, userProfile, room.isDemo, isHost, onClose]);

  // Enforce real-time WebRTC mute when host force-mutes me or locks all room mics
  useEffect(() => {
    if (!mySeat) return;
    const mustMute = Boolean(mySeat.muted) || isForceMutedByHost;
    micHandleRef.current?.setMuted(mustMute);
    meshRef.current?.setLocalMuted(mustMute);
  }, [mySeat, isForceMutedByHost]);

  const occupiedPeerUidsKey = normalizedSeats
    .map((s) => s.occupiedByUid)
    .filter((uid) => Boolean(uid) && uid !== userProfile?.uid)
    .sort()
    .join(',');

  const connectedPeerCount = Object.values(peerStates).filter((s) => s === 'connected').length;

  useEffect(() => {
    void listAudioInputDevices().then(setDevices).catch(() => {});
  }, []);

  // Initialize Agora SFU Voice Engine (when VITE_AGORA_APP_ID is set) or fallback to WebRTC Mesh.
  // Unauthenticated guests join seamlessly as listen-only audience!
  useEffect(() => {
    if (room.isDemo) return undefined;
    if (!userProfile && liveRoom.allowGuests === false) return undefined;
    // Prefer proven WebRTC + Metered TURN (16kbps Opus mono + FEC + DTX) which works reliably across Yemen ISPs;
    // Agora can be re-enabled explicitly by setting VITE_VOICE_PROVIDER=agora once Token/App Certificate is configured.
    const useAgora = String(import.meta.env.VITE_VOICE_PROVIDER || '').trim() === 'agora';
    const agoraAppId = useAgora ? String(import.meta.env.VITE_AGORA_APP_ID || '').trim() : '';
    const myUid = userProfile ? userProfile.uid : guestSessionKeyRef.current;
    const myName = userProfile ? userProfile.displayName : 'زائر';
    const callbacks = {
      onPeerLevels: (levels: Record<string, number>) => setPeerLevels(levels),
      onPeerStates: (states: Record<string, RTCPeerConnectionState>) => setPeerStates(states),
      onAutoplayBlocked: () => setAutoplayBlocked(true),
      onError: (msg: string) => setMicError(msg),
    };
    const mesh = agoraAppId
      ? new AgoraVoiceEngine({ appId: agoraAppId, roomId: room.id, myUid, myName, callbacks })
      : new RoomVoiceMesh({ roomId: room.id, myUid, myName, callbacks });
    meshRef.current = mesh;
    mesh.setSpeakerVolume(speakerVolume);
    mesh.start();
    const initialPeers = occupiedPeerUidsKey ? occupiedPeerUidsKey.split(',') : [];
    mesh.syncPeers(initialPeers);

    return () => {
      mesh.dispose();
      meshRef.current = null;
      setPeerLevels({});
      setPeerStates({});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, room.isDemo, userProfile?.uid, liveRoom.allowGuests]);

  useEffect(() => {
    if (!meshRef.current) return;
    const uids = occupiedPeerUidsKey ? occupiedPeerUidsKey.split(',') : [];
    meshRef.current.syncPeers(uids);
  }, [occupiedPeerUidsKey, userProfile?.uid, liveRoom.allowGuests]);

  useEffect(() => {
    meshRef.current?.setSpeakerVolume(speakerVolume);
  }, [speakerVolume]);

  useEffect(() => {
    return () => {
      micHandleRef.current?.stop();
      micHandleRef.current = null;
    };
  }, []);

  const spawnReaction = (id: string, emoji: string) => {
    const offsetPct = 14 + ((id.charCodeAt(id.length - 1) || 5) % 72);
    setFloatingReactions((prev) =>
      prev.some((r) => r.id === id) ? prev : [...prev.slice(-14), { id, emoji, offsetPct }],
    );
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2400);
  };

  useEffect(() => {
    if (pkSecondsLeft <= 0) return undefined;
    const t = window.setInterval(() => {
      setPkSecondsLeft((prev) => {
        if (prev <= 1) {
          const h = liveRoom.pkHostScore || 0;
          const o = liveRoom.pkOpponentScore || 0;
          const msg =
            h === o
              ? 'انتهت الجولة بتعادل مشوّق!'
              : h > o
                ? `🏆 فاز ${liveRoom.hostName} بجولة PK!`
                : `🏆 فاز ${liveRoom.pkOpponentName || 'المنافس'} بجولة PK!`;
          setPkWinnerText(msg);
          playRoomEffect('pkWin', speakerVolume / 100);
          window.setTimeout(() => setPkWinnerText(''), 5000);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [pkSecondsLeft, liveRoom.pkHostScore, liveRoom.pkOpponentScore, liveRoom.hostName, liveRoom.pkOpponentName, speakerVolume]);

  useEffect(() => {
    if (!userProfile || room.isDemo || typeof window === 'undefined') return;
    if (userProfile.vipTier !== 'none') return;
    const eqId = window.localStorage.getItem(`mawj_equipped_vehicle:${userProfile.uid}`);
    if (!eqId) return;
    const matched = STORE_VEHICLES.find((v) => v.id === eqId);
    if (!matched) return;
    setVipEntranceBanner({
      id: `eq-veh-${userProfile.uid}-${Date.now()}`,
      vipTier: matched.styleTier,
      vehicleLabel: matched.name,
      imageUrl: matched.imageUrl,
      blendScreen: matched.blendScreen,
      text: `دخل ${userProfile.displayName} على متن ${matched.name}`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, userProfile?.uid]);

  // Real-time chat, gift alerts, system moderation logs & live emoji reactions
  useEffect(() => {
    initialMessagesLoadedRef.current = false;
    initialChatScrolledRef.current = false;
    prevMsgCountRef.current = 0;
    seenReactionIdsRef.current.clear();
    setPendingMessages([]);
    setUnreadCount(0);
    setChatError('');

    if (room.isDemo) {
      setChatLoading(false);
      setMessages([
        {
          id: 'v-seed-1',
          roomId: room.id,
          senderId: room.hostId,
          senderName: room.hostName,
          senderVip: 'king',
          senderFrame: 'gold',
          type: 'system',
          text: 'مرحباً بكم في المجلس الصوتي. أنشئ غرفتك بحسابك لتفعيل الميكروفونات والدردشة الحية.',
        },
        {
          id: 'v-seed-2',
          roomId: room.id,
          senderId: 'demo-voice-2',
          senderName: 'ليلى الشهابي',
          senderVip: 'prince',
          type: 'chat',
          text: 'أهلاً بالجميع، صوت الغرفة صافي ومرتب ما شاء الله ✨',
        },
        {
          id: 'v-seed-3',
          roomId: room.id,
          senderId: 'demo-voice-4',
          senderName: 'عمر الدوسري',
          senderVip: 'knight',
          type: 'chat',
          text: 'منورين المجلس، أمسية سعيدة للكل!',
        },
      ]);
      return undefined;
    }

    setChatLoading(true);
    const msgPath = `liveRooms/${room.id}/messages`;
    const q = query(collection(db, msgPath), orderBy('createdAt', 'desc'), limit(120));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as RoomMessage)
          .filter((m) => m.type !== 'reaction')
          .sort((a, b) => {
            const ta = (a.createdAt as { toMillis?: () => number } | null | undefined)?.toMillis?.();
            const tb = (b.createdAt as { toMillis?: () => number } | null | undefined)?.toMillis?.();
            if (ta == null && tb == null) return a.id.localeCompare(b.id);
            if (ta == null) return 1;
            if (tb == null) return -1;
            if (ta !== tb) return ta - tb;
            return a.id.localeCompare(b.id);
          });
        setMessages(docs);
        setChatLoading(false);
        setChatError('');
        // Drop confirmed optimistic messages once Firestore snapshot delivers them
        const serverIds = new Set(docs.map((d) => d.id));
        setPendingMessages((prev) =>
          prev.some((p) => serverIds.has(p.id))
            ? prev.filter((p) => !serverIds.has(p.id))
            : prev,
        );

        if (!initialMessagesLoadedRef.current) {
          snap.docs.forEach((d) => {
            if ((d.data() as RoomMessage).type === 'reaction') {
              seenReactionIdsRef.current.add(d.id);
            }
          });
          initialMessagesLoadedRef.current = true;
          return;
        }

        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const m = change.doc.data() as RoomMessage;
            if (m.type === 'reaction' && !seenReactionIdsRef.current.has(change.doc.id)) {
              seenReactionIdsRef.current.add(change.doc.id);
              spawnReaction(change.doc.id, m.text);
            }
            if (m.type === 'join' && m.senderVip && m.senderVip !== 'none') {
              setVipEntranceBanner({
                id: change.doc.id,
                text: m.text,
                vipTier: m.senderVip,
              });
              window.setTimeout(() => {
                setVipEntranceBanner((cur) => (cur?.id === change.doc.id ? null : cur));
              }, 4500);
            }
            if (m.type === 'gift' && m.senderId !== userProfile?.uid && m.giftName) {
              const matched = giftCatalog.find((g) => g.name === m.giftName);
              if (matched) {
                setActiveGiftAnim({
                  id: `rx-${change.doc.id}`,
                  gift: matched,
                  senderName: m.senderName,
                  recipientLabel: 'الجميع',
                  quantity: Math.max(1, Math.round((m.giftCoins || matched.coins) / Math.max(1, matched.coins))),
                });
              }
            }
          }
        });
      },
      (err) => {
        setChatLoading(false);
        setChatError('تعذر مزامنة الدردشة مؤقتاً. تأكد من الاتصال بالإنترنت.');
        handleFirestoreError(err, OperationType.LIST, msgPath);
      },
    );
    return unsub;
  }, [room.id, room.isDemo, room.hostId, room.hostName]);

  // Broadcast VIP entrance announcement when a VIP member joins the room
  useEffect(() => {
    if (!userProfile || userProfile.vipTier === 'none' || room.isDemo) return;
    const key = `${room.id}:${userProfile.uid}`;
    if (vipJoinSentRef.current === key) return;
    vipJoinSentRef.current = key;

    const tierCfg = VIP_TIERS.find((t) => t.id === userProfile.vipTier);
    const vehicle = tierCfg ? ` بمركبة ${tierCfg.vehicleName}` : '';
    const text = `👑 انضم ${userProfile.displayName} (${VIP_LABELS[userProfile.vipTier]})${vehicle}!`;
    const msgId = safeId('vipjoin');
    void setDoc(doc(db, `liveRooms/${room.id}/messages`, msgId), {
      id: msgId,
      roomId: room.id,
      senderId: userProfile.uid,
      senderName: userProfile.displayName,
      senderUsername: userProfile.username || '',
      senderVip: userProfile.vipTier,
      senderFrame: userProfile.avatarFrame || 'none',
      type: 'join',
      text: text.slice(0, 280),
      createdAt: serverTimestamp(),
    }).catch(() => {});
  }, [room.id, room.isDemo, userProfile]);

  const displayedMessages = useMemo(() => {
    const serverIds = new Set(messages.map((m) => m.id));
    const merged =
      pendingMessages.length === 0
        ? messages
        : [...messages, ...pendingMessages.filter((p) => !serverIds.has(p.id))];
    if (chatFilter === 'all') return merged;
    return merged.filter((m) => {
      if (chatFilter === 'chat') return !m.type || m.type === 'chat';
      if (chatFilter === 'system') return m.type === 'system' || m.type === 'join';
      return m.type === chatFilter;
    });
  }, [messages, pendingMessages, chatFilter]);

  const scrollChatToBottom = (force = false) => {
    const el = chatScrollRef.current;
    if (!el) return;
    if (force || isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      isNearBottomRef.current = true;
      setUnreadCount(0);
    }
  };

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 96;
    isNearBottomRef.current = nearBottom;
    if (nearBottom && unreadCount > 0) {
      setUnreadCount(0);
    }
  };

  // Scroll strictly inside chat box (instant top assignment prevents mobile keyboard jump)
  useEffect(() => {
    const count = displayedMessages.length;
    if (count === 0) return;

    if (!initialChatScrolledRef.current) {
      initialChatScrolledRef.current = true;
      prevMsgCountRef.current = count;
      window.requestAnimationFrame(() => scrollChatToBottom(true));
      return;
    }

    const added = count - prevMsgCountRef.current;
    prevMsgCountRef.current = count;
    if (added <= 0) return;

    const latest = displayedMessages[count - 1];
    const sentByMe = Boolean(userProfile && latest?.senderId === userProfile.uid);
    if (isNearBottomRef.current || sentByMe) {
      window.requestAnimationFrame(() => scrollChatToBottom(true));
    } else {
      setUnreadCount((prev) => prev + added);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedMessages.length]);

  const stopMicStream = () => {
    void meshRef.current?.attachLocalStream(null, true);
    micHandleRef.current?.stop();
    micHandleRef.current = null;
    setMicEnabled(false);
    setMicLevel(0);
  };

  const activateMic = async (deviceId?: string, forceMuted?: boolean) => {
    micHandleRef.current?.stop();
    micHandleRef.current = null;
    try {
      const handle = await startMicLevelMonitor(
        (lvl) => setMicLevel(lvl),
        deviceId || selectedDeviceId || undefined,
      );
      micHandleRef.current = handle;
      setMicEnabled(true);
      setMicError('');
      const mustMute = forceMuted ?? (Boolean(mySeat?.muted) || isForceMutedByHost);
      handle.setMuted(mustMute);
      await meshRef.current?.attachLocalStream(handle.stream, mustMute);
      const refreshed = await listAudioInputDevices();
      setDevices(refreshed);
    } catch {
      setMicError('اضغط زر «السماح بالمايك» بالأسفل لتشغيل الصوت (أو فعّله من أيقونة القفل 🔒 بجانب الرابط).');
      setMicEnabled(false);
    }
  };

  const logSystemEvent = async (text: string) => {
    if (!userProfile) return;
    const msgId = safeId('sys');
    const sysMsg: RoomMessage = {
      id: msgId,
      roomId: room.id,
      senderId: userProfile.uid,
      senderName: userProfile.displayName,
      senderVip: userProfile.vipTier,
      type: 'system',
      text: text.slice(0, 300),
    };
    if (room.isDemo) {
      setMessages((prev) => [...prev, sysMsg]);
      return;
    }
    try {
      await setDoc(doc(db, `liveRooms/${room.id}/messages`, msgId), {
        ...sysMsg,
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal log error
    }
  };

  const handleSeatAction = async (seat: VoiceSeat) => {
    const isOccupied = Boolean(seat.occupiedByUid);
    if (isOccupied) {
      setSelectedProfile({
        uid: seat.occupiedByUid,
        displayName: seat.occupiedByName,
        photoURL: seat.occupiedByAvatar,
        avatarFrame: seat.occupiedByFrame || 'none',
        seatIndex: seat.seatIndex,
        isSeated: true,
        isHostMuted: Boolean(seat.hostMuted),
        isMuted: Boolean(seat.muted),
        isHost: seat.occupiedByUid === liveRoom.hostId,
        isModerator: moderators.includes(seat.occupiedByUid),
      });
      return;
    }

    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (seat.seatIndex === 0 && !isHost) {
      setMicHint('مقعد المضيف مخصص لصاحب الغرفة فقط.');
      window.setTimeout(() => setMicHint(''), 2800);
      return;
    }
    if (seat.locked) {
      setMicHint(canModerate ? '🔒 هذا المايك مقفل — افتحه أولاً لتصعد إليه.' : '🔒 هذا المايك مقفل حالياً.');
      window.setTimeout(() => setMicHint(''), 2800);
      return;
    }
    if (bannedUids.includes(userProfile.uid) && !isHost) return;

    if (!allowFreeMic && !canModerate && !mySeat) {
      await handleToggleRaiseHand();
      return;
    }

    playSeatTone('join', speakerVolume / 100);
    meshRef.current?.unlockAudio();
    setAutoplayBlocked(false);
    const updated = normalizedSeats.map((s) => {
      if (s.occupiedByUid === userProfile.uid) {
        return {
          ...s,
          occupiedByUid: '',
          occupiedByName: '',
          occupiedByAvatar: '',
          occupiedByFrame: 'none' as const,
          muted: false,
          hostMuted: false,
          isSpeaking: false,
        };
      }
      if (s.seatIndex === seat.seatIndex) {
        return {
          seatIndex: s.seatIndex,
          occupiedByUid: userProfile.uid,
          occupiedByName: userProfile.displayName,
          occupiedByAvatar: userProfile.photoURL || '',
          occupiedByFrame: userProfile.avatarFrame || 'none',
          // Always ascend muted by default; user opens mic explicitly when ready
          muted: true,
          hostMuted: false,
          locked: false,
          isSpeaking: false,
        };
      }
      return s;
    });
    await onUpdateSeats(liveRoom, updated);
    await activateMic(undefined, true);
    setMicHint('تم صعودك والمايك مغلق — اضغط زر المايك للتحدث');
    window.setTimeout(() => setMicHint(''), 3800);
  };

  const handleLeaveMySeat = async () => {
    if (!userProfile || !mySeat) return;
    stopMicStream();
    playSeatTone('leave', speakerVolume / 100);
    const updated = normalizedSeats.map((s) =>
      s.seatIndex === mySeat.seatIndex
        ? {
            ...s,
            occupiedByUid: '',
            occupiedByName: '',
            occupiedByAvatar: '',
            occupiedByFrame: 'none' as const,
            muted: false,
            hostMuted: false,
            isSpeaking: false,
          }
        : s,
    );
    await onUpdateSeats(liveRoom, updated);
  };

  const handleToggleLock = async (seatIndex: number) => {
    if (!canModerate) return;
    const target = normalizedSeats[seatIndex];
    const nextLocked = !target.locked;
    const updated = normalizedSeats.map((s) =>
      s.seatIndex === seatIndex ? { ...s, locked: nextLocked } : s,
    );
    await onUpdateSeats(liveRoom, updated);
    void logSystemEvent(
      nextLocked
        ? `قام ${userProfile?.displayName} بقفل المقعد ${seatIndex + 1}`
        : `قام ${userProfile?.displayName} بفتح المقعد ${seatIndex + 1}`,
    );
  };

  const handleToggleMyMute = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (!mySeat) {
      const freeSeat = normalizedSeats.find(
        (s) => (s.seatIndex > 0 || isHost) && !s.occupiedByUid && !s.locked,
      );
      if (freeSeat) {
        await handleSeatAction(freeSeat);
      } else {
        setMicHint('🔒 جميع المايكات مشغولة أو مقفلة حالياً.');
        window.setTimeout(() => setMicHint(''), 2800);
      }
      return;
    }
    if (isForceMutedByHost) {
      setMicError(
        mySeat.hostMuted
          ? 'تم كتم المايك إجبارياً من قِبل إدارة الغرفة.'
          : 'جميع المايكات مقفلة حالياً من قِبل المضيف.',
      );
      return;
    }
    setMicError('');
    meshRef.current?.unlockAudio();
    setAutoplayBlocked(false);
    const nextMuted = !mySeat.muted;
    if (!micHandleRef.current && !nextMuted) {
      await activateMic();
    } else {
      micHandleRef.current?.setMuted(nextMuted);
      meshRef.current?.setLocalMuted(nextMuted);
    }
    const updated = normalizedSeats.map((s) =>
      s.seatIndex === mySeat.seatIndex
        ? { ...s, muted: nextMuted, isSpeaking: !nextMuted }
        : s,
    );
    await onUpdateSeats(liveRoom, updated);
  };

  const handleToggleRoomMuteAll = async () => {
    if (!canModerate) return;
    const next = !roomMutedAll;
    setLiveRoom((r) => ({ ...r, roomMutedAll: next }));
    if (!room.isDemo) {
      try {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          roomMutedAll: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    void logSystemEvent(
      next
        ? `قام ${userProfile?.displayName} بقفل جميع مايكات الغرفة`
        : `قام ${userProfile?.displayName} بفتح جميع مايكات الغرفة`,
    );
  };

  const canModerateTarget = (targetUid: string): boolean => {
    if (!canModerate || !targetUid) return false;
    if (targetUid === liveRoom.hostId) return false;
    if (!isHost && moderators.includes(targetUid)) return false;
    return true;
  };

  const formatCompactK = (n: number): string => {
    if (n >= 1000) {
      const k = n / 1000;
      return `${k >= 10 ? Math.round(k) : Number(k.toFixed(1))}ك`;
    }
    return n.toLocaleString('en-US');
  };

  const handleForceMuteUser = async (targetUid: string, nextHostMuted: boolean) => {
    if (!canModerateTarget(targetUid)) return;
    const targetSeat = normalizedSeats.find((s) => s.occupiedByUid === targetUid);
    if (!targetSeat) return;
    const updated = normalizedSeats.map((s) =>
      s.occupiedByUid === targetUid
        ? { ...s, hostMuted: nextHostMuted, muted: nextHostMuted ? true : false, isSpeaking: !nextHostMuted }
        : s,
    );
    await onUpdateSeats(liveRoom, updated);
    void logSystemEvent(
      nextHostMuted
        ? `تم كتم مايك ${targetSeat.occupiedByName} إجبارياً`
        : `تم فك كتم مايك ${targetSeat.occupiedByName}`,
    );
  };

  const handleRemoveFromSeat = async (targetUid: string) => {
    if (!canModerateTarget(targetUid)) return;
    const targetSeat = normalizedSeats.find((s) => s.occupiedByUid === targetUid);
    if (!targetSeat) return;
    const updated = normalizedSeats.map((s) =>
      s.occupiedByUid === targetUid
        ? {
            ...s,
            occupiedByUid: '',
            occupiedByName: '',
            occupiedByAvatar: '',
            occupiedByFrame: 'none' as const,
            muted: false,
            hostMuted: false,
            isSpeaking: false,
          }
        : s,
    );
    await onUpdateSeats(liveRoom, updated);
    void logSystemEvent(`تم إنزال ${targetSeat.occupiedByName} من المقعد ${targetSeat.seatIndex + 1}`);
  };

  const MAX_MODERATORS = 6;

  const handleToggleModerator = async (targetUid: string, nextIsMod: boolean) => {
    if (!isHost) return;
    if (nextIsMod && !moderators.includes(targetUid) && moderators.length >= MAX_MODERATORS) {
      setMicHint(`الحد الأقصى هو ${MAX_MODERATORS} مشرفين لكل غرفة. أزل مشرفاً أولاً.`);
      window.setTimeout(() => setMicHint(''), 3500);
      return;
    }
    const nextMods = nextIsMod
      ? Array.from(new Set([...moderators, targetUid]))
      : moderators.filter((id) => id !== targetUid);
    setLiveRoom((r) => ({ ...r, moderatorUids: nextMods }));
    if (!room.isDemo) {
      try {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          moderatorUids: nextMods,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    const name =
      normalizedSeats.find((s) => s.occupiedByUid === targetUid)?.occupiedByName ||
      liveRoom.activeMembers?.find((m) => m.uid === targetUid)?.displayName ||
      'العضو';
    void logSystemEvent(nextIsMod ? `تم تعيين ${name} مشرفاً في الغرفة` : `تمت إزالة الإشراف عن ${name}`);
  };

  const handleKickBan = async (targetUid: string, targetName: string) => {
    if (!canModerateTarget(targetUid)) return;
    const nextBanned = Array.from(new Set([...bannedUids, targetUid]));
    const nextSeats = normalizedSeats.map((s) =>
      s.occupiedByUid === targetUid
        ? {
            ...s,
            occupiedByUid: '',
            occupiedByName: '',
            occupiedByAvatar: '',
            occupiedByFrame: 'none' as const,
            muted: false,
            hostMuted: false,
            isSpeaking: false,
          }
        : s,
    );
    const nextMods = moderators.filter((id) => id !== targetUid);
    const nextMembers = (liveRoom.activeMembers || []).filter((m) => m.uid !== targetUid);
    setLiveRoom((r) => ({
      ...r,
      bannedUids: nextBanned,
      seats: nextSeats,
      moderatorUids: isHost ? nextMods : r.moderatorUids,
      activeMembers: nextMembers,
    }));
    if (!room.isDemo) {
      try {
        const updates: Record<string, unknown> = {
          bannedUids: nextBanned,
          seats: nextSeats,
          activeMembers: nextMembers,
          updatedAt: serverTimestamp(),
        };
        if (isHost) updates.moderatorUids = nextMods;
        await updateDoc(doc(db, 'liveRooms', room.id), updates);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    void logSystemEvent(`تم طرد وحظر ${targetName} من الغرفة`);
  };

  const handleUnban = async (targetUid: string) => {
    if (!canModerate) return;
    const nextBanned = bannedUids.filter((id) => id !== targetUid);
    setLiveRoom((r) => ({ ...r, bannedUids: nextBanned }));
    if (!room.isDemo) {
      try {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          bannedUids: nextBanned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    void logSystemEvent('تم فك الحظر عن أحد المستخدمين');
  };

  const handleSelectTheme = async (themeId: RoomThemeId) => {
    if (!canModerate) return;
    setLiveRoom((r) => ({ ...r, themeId }));
    if (!room.isDemo) {
      try {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          themeId,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    const label = getRoomTheme(themeId).name;
    void logSystemEvent(`تم تغيير خلفية الغرفة إلى ${label}`);
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost) return;
    const cleaned = noticeDraft.trim().slice(0, 200);
    const cleanedTitle = titleDraft.trim().slice(0, 80) || liveRoom.title;
    const nextPin = lockDraft ? pinDraft.replace(/\D/g, '').slice(0, 6) : '';
    const nextLocked = Boolean(lockDraft && nextPin.length >= 4);
    const updates = {
      title: cleanedTitle,
      notice: cleaned,
      isLocked: nextLocked,
      roomPin: nextPin,
      minVipTier: vipDraft,
      allowFreeMic: allowFreeMicDraft,
      allowGuests: allowGuestsDraft,
    };
    setLiveRoom((r) => ({ ...r, ...updates }));
    if (!room.isDemo) {
      try {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          ...updates,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    setThemeOpen(false);
    if (cleaned) void logSystemEvent(`إعلان مثبت: ${cleaned}`);
    if (nextLocked) void logSystemEvent('تم تفعيل قفل الغرفة برمز سري');
    else if (room.isLocked && !nextLocked) void logSystemEvent('تم فتح قفل الغرفة');
    if (vipDraft !== 'none') void logSystemEvent(`تم تخصيص الغرفة لفئة ${VIP_LABELS[vipDraft]} فأعلى`);
  };

  const handleApplyHostWallpaper = async () => {
    if (!isHost) return;
    setWallpaperBusy(true);
    setWallpaperMsg('');
    try {
      let nextCover = liveRoom.hostAvatar || liveRoom.coverUrl;
      const hostSnap = await getDoc(doc(db, 'publicProfiles', liveRoom.hostId));
      if (hostSnap.exists()) {
        const data = hostSnap.data() as { coverUrl?: string; photoURL?: string };
        if (data.coverUrl) nextCover = data.coverUrl;
        else if (data.photoURL) nextCover = data.photoURL;
      }
      setLiveRoom((r) => ({ ...r, coverUrl: nextCover }));
      if (!room.isDemo) {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          coverUrl: nextCover,
          updatedAt: serverTimestamp(),
        });
      }
      setWallpaperMsg('تم تطبيق خلفية صاحب الغرفة بنجاح.');
      void logSystemEvent(`قام ${userProfile?.displayName} بتطبيق خلفية صاحب الغرفة`);
    } catch {
      setWallpaperMsg('تعذر تحميل خلفية صاحب الغرفة حالياً.');
    } finally {
      setWallpaperBusy(false);
    }
  };

  const handleUploadWallpaper = async (file?: File | null) => {
    if (!file || !canModerate) return;
    setWallpaperBusy(true);
    setWallpaperMsg('');
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1080,
        maxHeight: 1080,
        quality: 0.7,
        maxBytes: 240_000,
      });
      setLiveRoom((r) => ({ ...r, coverUrl: compressed }));
      if (!room.isDemo) {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          coverUrl: compressed,
          updatedAt: serverTimestamp(),
        });
      }
      setWallpaperMsg('تم رفع وتحديث خلفية الغرفة بنجاح.');
      void logSystemEvent(`قام ${userProfile?.displayName} بتغيير صورة خلفية الغرفة`);
    } catch (err) {
      setWallpaperMsg(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setWallpaperBusy(false);
      if (wallpaperInputRef.current) wallpaperInputRef.current.value = '';
    }
  };

  const handleLeaveRoom = async () => {
    stopMicStream();
    ejectedRef.current = true;
    if (!room.isDemo && userProfile) {
      try {
        const roomRef = doc(db, 'liveRooms', room.id);
        const snap = await getDoc(roomRef);
        if (snap.exists()) {
          const data = snap.data() as LiveRoom;
          const nextSeats = (data.seats || normalizedSeats).map((s) =>
            s.occupiedByUid === userProfile.uid
              ? {
                  ...s,
                  occupiedByUid: '',
                  occupiedByName: '',
                  occupiedByAvatar: '',
                  occupiedByFrame: 'none' as const,
                  muted: false,
                  hostMuted: false,
                  isSpeaking: false,
                }
              : s,
          );
          const remainingMembers = (data.activeMembers || []).filter(
            (m) => m.uid !== userProfile.uid,
          );
          const anyOccupied = nextSeats.some((s) => Boolean(s.occupiedByUid));
          const shouldAutoClose = remainingMembers.length === 0;

          await updateDoc(roomRef, {
            seats: shouldAutoClose
              ? nextSeats.map((s) => ({
                  ...s,
                  occupiedByUid: '',
                  occupiedByName: '',
                  occupiedByAvatar: '',
                  occupiedByFrame: 'none' as const,
                }))
              : nextSeats,
            activeMembers: remainingMembers,
            viewerCount: Math.max(0, remainingMembers.length),
            ...(shouldAutoClose ? { isLive: false } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // best-effort exit cleanup
      }
    }
    onClose();
  };

  const handleCloseRoomForAll = async () => {
    if (!isHost) return;
    stopMicStream();
    ejectedRef.current = true;
    if (!room.isDemo) {
      try {
        const clearedSeats: VoiceSeat[] = normalizedSeats.map((s) => ({
          ...s,
          occupiedByUid: '',
          occupiedByName: '',
          occupiedByAvatar: '',
          occupiedByFrame: 'none' as const,
          muted: false,
          hostMuted: false,
          isSpeaking: false,
        }));
        await logSystemEvent('تم إنهاء وإغلاق الغرفة بواسطة المضيف.');
        await updateDoc(doc(db, 'liveRooms', room.id), {
          isLive: false,
          seats: clearedSeats,
          activeMembers: [],
          viewerCount: 0,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `liveRooms/${room.id}`);
      }
    }
    setExitPromptOpen(false);
    onClose('تم إغلاق الغرفة للجميع.');
  };

  const handleSendReaction = async (emoji: string) => {
    const id = safeId('rx');
    seenReactionIdsRef.current.add(id);
    spawnReaction(id, emoji);
    if (!userProfile || room.isDemo) return;
    try {
      await setDoc(doc(db, `liveRooms/${room.id}/messages`, id), {
        id,
        roomId: room.id,
        senderId: userProfile.uid,
        senderName: userProfile.displayName,
        senderVip: userProfile.vipTier,
        type: 'reaction',
        text: emoji,
        createdAt: serverTimestamp(),
      });
    } catch {
      // ignore reaction failure
    }
  };

  const togglePeerLocalMute = (peerUid: string) => {
    setMutedPeers((prev) => {
      const nextMuted = !prev[peerUid];
      meshRef.current?.setPeerMuted(peerUid, nextMuted);
      return { ...prev, [peerUid]: nextMuted };
    });
  };

  const handleDeviceChange = async (newDeviceId: string) => {
    setSelectedDeviceId(newDeviceId);
    if (micEnabled) {
      await activateMic(newDeviceId);
    }
  };

  const myHandle = userProfile
    ? deriveUsername(userProfile.username || userProfile.displayName, userProfile.uid)
    : '';

  const focusChatInput = () => {
    const target = window.innerWidth >= 1024 ? desktopInputRef.current : mobileInputRef.current;
    target?.focus({ preventScroll: true });
  };

  const handleChatInputChange = (val: string) => {
    setChatInput(val);
    // Open quick @mention picker when user types '@' at start or after a space
    const lastChar = val.slice(-1);
    const prevChar = val.slice(-2, -1);
    if (lastChar === '@' && (!prevChar || prevChar === ' ')) {
      setMentionOpen(true);
      setChatEmojiOpen(false);
    } else if (mentionOpen && !val.includes('@')) {
      setMentionOpen(false);
    }
  };

  const handleInsertMention = (handle: string) => {
    const clean = handle.replace(/^@+/, '');
    setChatInput((prev) => {
      const replaced = prev.endsWith('@') ? prev.slice(0, -1) : prev;
      const spacer = replaced && !replaced.endsWith(' ') ? ' ' : '';
      return `${replaced}${spacer}@${clean} `.slice(0, 300);
    });
    setMentionOpen(false);
    focusChatInput();
  };

  const handleReplyToMessage = (msg: RoomMessage) => {
    setReplyTarget(msg);
    setMentionOpen(false);
    setChatEmojiOpen(false);
    focusChatInput();
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId((curr) => (curr === msgId ? null : curr)), 1600);
    }
  };

  const jumpToMessage = (msgId: string) => {
    const container = chatScrollRef.current;
    if (!container) return;
    const node = container.querySelector(`[data-msg-id="${msgId}"]`) as HTMLElement | null;
    if (node) {
      container.scrollTop = Math.max(0, node.offsetTop - 24);
      setHighlightedMsgId(msgId);
      window.setTimeout(() => setHighlightedMsgId((curr) => (curr === msgId ? null : curr)), 1800);
    }
  };

  const sendChatText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sendingChat) return;
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setSendingChat(true);
    setChatError('');
    setChatEmojiOpen(false);
    setMentionOpen(false);
    const currentReply = replyTarget;
    setReplyTarget(null);
    setChatInput('');
    const msgId = safeId('vmsg');
    const mentions = extractMentions(text);
    const newMessage: RoomMessage = {
      id: msgId,
      roomId: room.id,
      senderId: userProfile.uid,
      senderName: userProfile.displayName,
      senderUsername: myHandle,
      senderVip: userProfile.vipTier,
      senderFrame: userProfile.avatarFrame || 'none',
      ...(myBubbleId ? { senderBubble: myBubbleId } : {}),
      ...(myBadgeId ? { senderBadge: myBadgeId } : {}),
      type: 'chat',
      text: text.slice(0, 300),
      ...(currentReply
        ? {
            replyToId: currentReply.id,
            replyToSenderName: currentReply.senderName.slice(0, 80),
            replyToText: currentReply.text.slice(0, 140),
          }
        : {}),
      ...(mentions.length > 0 ? { mentions } : {}),
    };
    if (room.isDemo) {
      setMessages((prev) => [...prev, newMessage]);
      setSendingChat(false);
      return;
    }
    // Instant optimistic append; removed automatically once Firestore confirms
    setPendingMessages((prev) => [...prev, newMessage]);
    try {
      await setDoc(doc(db, `liveRooms/${room.id}/messages`, msgId), {
        ...newMessage,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setPendingMessages((prev) => prev.filter((p) => p.id !== msgId));
      setChatInput(text);
      if (currentReply) setReplyTarget(currentReply);
      setChatError('تعذر إرسال الرسالة، يرجى المحاولة مرة أخرى.');
      handleFirestoreError(err, OperationType.CREATE, `liveRooms/${room.id}/messages`);
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendChatText(chatInput);
  };

  const activeGifts = useMemo(
    () => giftCatalog.filter((g) => g.active !== false),
    [giftCatalog],
  );

  const giftRecipientCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<GiftRecipient & { avatar: string; isHost: boolean; seatIndex: number }> = [];
    const myUid = userProfile?.uid || '';
    normalizedSeats.forEach((s) => {
      if (s.occupiedByUid && s.occupiedByUid !== myUid && !seen.has(s.occupiedByUid)) {
        seen.add(s.occupiedByUid);
        list.push({
          uid: s.occupiedByUid,
          name: s.occupiedByName || 'متحدث',
          avatar: s.occupiedByAvatar || '',
          isHost: s.occupiedByUid === liveRoom.hostId || s.seatIndex === 0,
          seatIndex: s.seatIndex,
        });
      }
    });
    // Also allow gifting other non-seated active members if no one else is seated
    (liveRoom.activeMembers || []).forEach((m) => {
      if (m.uid && m.uid !== myUid && !seen.has(m.uid)) {
        seen.add(m.uid);
        list.push({
          uid: m.uid,
          name: m.displayName || 'عضو',
          avatar: m.photoURL || '',
          isHost: m.uid === liveRoom.hostId,
          seatIndex: -1,
        });
      }
    });
    if (list.length === 0 && liveRoom.hostId && liveRoom.hostId !== myUid) {
      list.push({
        uid: liveRoom.hostId,
        name: liveRoom.hostName || 'المضيف',
        avatar: liveRoom.hostAvatar || '',
        isHost: true,
        seatIndex: 0,
      });
    }
    return list;
  }, [normalizedSeats, liveRoom.activeMembers, liveRoom.hostId, liveRoom.hostName, liveRoom.hostAvatar, userProfile?.uid]);

  useEffect(() => {
    if (!selectedGiftId && activeGifts.length > 0) {
      setSelectedGiftId(activeGifts[0].id);
    }
  }, [activeGifts, selectedGiftId]);

  useEffect(() => {
    if (!giftOpen) return;
    if (
      selectedRecipientKey === 'all' &&
      giftRecipientCandidates.length >= 2
    ) {
      return;
    }
    if (!giftRecipientCandidates.some((c) => c.uid === selectedRecipientKey)) {
      const hostMatch = giftRecipientCandidates.find((c) => c.isHost);
      const next = hostMatch || giftRecipientCandidates[0];
      setSelectedRecipientKey(next ? next.uid : '');
    }
  }, [giftOpen, giftRecipientCandidates, selectedRecipientKey]);

  const selectedGift = useMemo(
    () => activeGifts.find((g) => g.id === selectedGiftId) || activeGifts[0] || null,
    [activeGifts, selectedGiftId],
  );

  const selectedGiftRecipients = useMemo(() => {
    if (selectedRecipientKey === 'all' && giftRecipientCandidates.length >= 2) {
      return giftRecipientCandidates;
    }
    const found = giftRecipientCandidates.find((c) => c.uid === selectedRecipientKey);
    if (found) return [found];
    return giftRecipientCandidates[0] ? [giftRecipientCandidates[0]] : [];
  }, [selectedRecipientKey, giftRecipientCandidates]);

  const totalGiftCoins = selectedGift
    ? selectedGift.coins * giftQuantity * selectedGiftRecipients.length
    : 0;

  const canAffordGift = !userProfile || userProfile.coins >= totalGiftCoins;

  const recipientSummaryLabel =
    selectedRecipientKey === 'all' && giftRecipientCandidates.length >= 2
      ? `الكل على المايك (${giftRecipientCandidates.length})`
      : selectedGiftRecipients[0]?.name || liveRoom.hostName;

  const handleGift = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (!selectedGift || sendingGift) return;
    if (!canAffordGift) return;

    const targets: GiftRecipient[] = selectedGiftRecipients
      .filter((r) => r.uid !== userProfile.uid)
      .map((r) => ({
        uid: r.uid,
        name: r.name,
      }));
    if (targets.length === 0) {
      setMicHint('لا يمكنك إرسال هدية لنفسك — اختر عضواً آخر أو انتظر انضمام عضو.');
      window.setTimeout(() => setMicHint(''), 3200);
      return;
    }
    const qty = giftQuantity;
    const recipientLabel = recipientSummaryLabel;
    const totalCoins = selectedGift.coins * qty * targets.length;

    setSendingGift(true);
    try {
      const ok = await onSendGift(liveRoom, selectedGift, {
        quantity: qty,
        recipients: targets,
      });
      if (ok) {
        const animId = safeId('vfg');
        setFloatingGifts((prev) => [
          ...prev.slice(-3),
          {
            id: animId,
            gift: selectedGift,
            senderName: userProfile.displayName,
            recipientLabel,
            quantity: qty,
          },
        ]);
        setActiveGiftAnim({
          id: `tx-${animId}`,
          gift: selectedGift,
          senderName: userProfile.displayName,
          recipientLabel,
          quantity: qty,
        });
        window.setTimeout(() => {
          setFloatingGifts((prev) => prev.filter((item) => item.id !== animId));
        }, 3200);

        const qtyText = qty > 1 ? `×${qty} ` : '';
        const msgId = safeId('vgift');
        const msg: RoomMessage = {
          id: msgId,
          roomId: room.id,
          senderId: userProfile.uid,
          senderName: userProfile.displayName,
          senderVip: userProfile.vipTier,
          senderFrame: userProfile.avatarFrame || 'none',
          type: 'gift',
          text: `أرسل ${qtyText}${selectedGift.name} إلى ${recipientLabel}`,
          giftName: selectedGift.name,
          giftCoins: totalCoins,
        };
        if (room.isDemo) {
          setMessages((prev) => [...prev, msg]);
        } else {
          await setDoc(doc(db, `liveRooms/${room.id}/messages`, msgId), {
            ...msg,
            createdAt: serverTimestamp(),
          });
        }
      }
    } finally {
      setSendingGift(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReason.trim()) return;
    await onSubmitReport('room', room.id, liveRoom.title, reportReason.trim());
    setReportReason('');
    setReportOpen(false);
  };

  // Merge seated users & activeMembers for complete roster + chat avatar lookup
  const rosterMap = useMemo(() => {
    const map = new Map<string, ProfileModalTarget>();
    normalizedSeats.forEach((s) => {
      if (s.occupiedByUid) {
        map.set(s.occupiedByUid, {
          uid: s.occupiedByUid,
          displayName: s.occupiedByName,
          photoURL: s.occupiedByAvatar,
          avatarFrame: s.occupiedByFrame || 'none',
          seatIndex: s.seatIndex,
          isSeated: true,
          isHostMuted: Boolean(s.hostMuted),
          isMuted: Boolean(s.muted),
          isHost: s.occupiedByUid === liveRoom.hostId,
          isModerator: moderators.includes(s.occupiedByUid),
        });
      }
    });
    (liveRoom.activeMembers || []).forEach((m) => {
      if (!map.has(m.uid)) {
        map.set(m.uid, {
          uid: m.uid,
          username: m.username,
          displayName: m.displayName,
          photoURL: m.photoURL,
          vipTier: m.vipTier,
          avatarFrame: m.avatarFrame || 'none',
          isSeated: false,
          isHost: m.uid === liveRoom.hostId,
          isModerator: moderators.includes(m.uid),
        });
      }
    });
    return map;
  }, [normalizedSeats, liveRoom.activeMembers, liveRoom.hostId, moderators]);

  const roster = Array.from(rosterMap.values());
  const occupiedCount = normalizedSeats.filter((s) => Boolean(s.occupiedByUid)).length;

  const getSenderAvatar = (uid: string): string => {
    if (userProfile && uid === userProfile.uid && userProfile.photoURL) return userProfile.photoURL;
    if (uid === liveRoom.hostId && liveRoom.hostAvatar) return liveRoom.hostAvatar;
    return rosterMap.get(uid)?.photoURL || '';
  };

  // Compute calm real-time speaking level per seat
  const getSeatAudioState = (seat: VoiceSeat) => {
    const isOccupied = Boolean(seat.occupiedByUid);
    const isMe = Boolean(userProfile && userProfile.uid === seat.occupiedByUid);
    const isSeatHost = seat.seatIndex === 0 || (isOccupied && seat.occupiedByUid === liveRoom.hostId);
    const isSeatMod = Boolean(isOccupied && moderators.includes(seat.occupiedByUid));
    const effectiveMuted = Boolean(
      seat.muted || seat.hostMuted || (roomMutedAll && !isSeatHost && !isSeatMod),
    );
    const isPeerMutedLocally = Boolean(mutedPeers[seat.occupiedByUid]);
    const remoteLevel = !isMe && isOccupied ? peerLevels[seat.occupiedByUid] || 0 : 0;
    const rawLevel = isMe
      ? micEnabled && !effectiveMuted
        ? micLevel
        : 0
      : !effectiveMuted && !isPeerMutedLocally
        ? remoteLevel
        : 0;
    const demoSpeaking = Boolean(room.isDemo && isOccupied && !effectiveMuted && seat.isSpeaking);
    const isSpeaking = rawLevel > 8 || demoSpeaking;
    return { isOccupied, isMe, isSeatHost, isSeatMod, effectiveMuted, rawLevel, isSpeaking };
  };

  const maxRoomLevel = Math.max(
    micEnabled && mySeat && !mySeat.muted && !isForceMutedByHost ? micLevel : 0,
    ...Object.values(peerLevels),
  );
  const hasAnyActiveSpeaker =
    maxRoomLevel > 8 ||
    (room.isDemo && normalizedSeats.some((s) => Boolean(s.occupiedByUid) && !s.muted && s.isSpeaking));

  // Seat topology matching the clean reference layout: 1 Host Center + 2 Right + 2 Left + 4 Bottom
  const hostSeat = normalizedSeats[0];
  const rightFlank = [normalizedSeats[1], normalizedSeats[3]];
  const leftFlank = [normalizedSeats[2], normalizedSeats[4]];
  const bottomRow = [normalizedSeats[5], normalizedSeats[6], normalizedSeats[7], normalizedSeats[8]];

  const renderHostSeat = (seat: VoiceSeat) => {
    const { isOccupied, isMe, effectiveMuted, rawLevel, isSpeaking } = getSeatAudioState(seat);
    const hostDisplayAvatar = isOccupied ? seat.occupiedByAvatar : liveRoom.hostAvatar || '';
    const hostDisplayName = isOccupied ? seat.occupiedByName : 'المضيف';
    const ringScale = isSpeaking ? 1 + Math.min(rawLevel || 24, 100) / 700 : 1;

    return (
      <div className="flex flex-col items-center gap-2 shrink-0 select-none">
        <div className="flex items-center justify-center gap-1.5 sm:gap-2.5">
          <SoundWaveArcs side="right" color={theme.waveStroke} active={isSpeaking && !effectiveMuted} />

          <div className="relative flex flex-col items-center">
            {/* Calm centered Crown directly above Host avatar */}
            <Crown
              aria-hidden="true"
              className="w-6 h-6 sm:w-7 sm:h-7 mb-1 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
              style={{ color: theme.accentHex, fill: theme.accentHex }}
            />

            <button
              type="button"
              onClick={() => void handleSeatAction(seat)}
              aria-label={isOccupied ? `ملف المضيف ${hostDisplayName}` : 'الصعود إلى مقعد المضيف'}
              className="relative group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full"
            >
              {/* Soft breathing halo when Host is actively speaking */}
              <span
                aria-hidden="true"
                className={`absolute -inset-2 rounded-full transition-all duration-200 pointer-events-none ${
                  isSpeaking && !effectiveMuted ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  transform: `scale(${ringScale})`,
                  boxShadow: `0 0 28px ${theme.accentHex}66`,
                }}
              />

              <div
                className={`w-[88px] h-[88px] sm:w-[106px] sm:h-[106px] md:w-[116px] md:h-[116px] rounded-full overflow-hidden bg-[#191534] flex items-center justify-center text-3xl font-bold text-white transition-all duration-200 ${
                  isOccupied && !effectiveMuted
                    ? theme.hostRingClass
                    : 'ring-2 ring-white/25'
                }`}
              >
                {isOccupied && hostDisplayAvatar ? (
                  <MediaImage
                    src={hostDisplayAvatar}
                    alt={hostDisplayName}
                    fallbackTitle={hostDisplayName}
                    className="w-full h-full object-cover"
                  />
                ) : isOccupied ? (
                  <span>{hostDisplayName.slice(0, 1)}</span>
                ) : (
                  <div className="flex flex-col items-center justify-center text-white/60 group-hover:text-white transition-colors">
                    {seat.locked ? <Lock className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
                  </div>
                )}
              </div>

              {/* Clean compact Host pill overlapping bottom edge of circle */}
              <span
                className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${
                  isOccupied && effectiveMuted
                    ? 'bg-[#232138] border border-white/20 text-slate-100'
                    : theme.hostPillClass
                }`}
              >
                {isOccupied && effectiveMuted ? (
                  <MicOff className="w-3 h-3" />
                ) : (
                  <Mic className="w-3 h-3" />
                )}
                <span>المضيف</span>
              </span>
            </button>

            {/* Quiet leave control if user is sitting on host seat */}
            {isMe && (
              <button
                type="button"
                onClick={() => void handleLeaveMySeat()}
                aria-label="النزول من المقعد"
                className="absolute top-6 -left-2 w-6 h-6 rounded-full bg-black/65 border border-white/15 text-slate-200 hover:text-[#FDA4AF] flex items-center justify-center cursor-pointer"
              >
                <UserMinus className="w-3 h-3" />
              </button>
            )}
          </div>

          <SoundWaveArcs side="left" color={theme.waveStroke} active={isSpeaking && !effectiveMuted} />
        </div>

        <div className="text-center pt-1.5 max-w-[140px]">
          <p className="text-xs sm:text-[13px] font-semibold text-white truncate">
            {isOccupied ? hostDisplayName : 'مقعد المضيف'}
          </p>
          {isOccupied && seat.hostMuted && (
            <p className="text-[10px] text-[#FDA4AF]">مكتوم إدارياً</p>
          )}
        </div>
      </div>
    );
  };

  const renderGuestSeat = (seat: VoiceSeat) => {
    const { isOccupied, isMe, isSeatMod, effectiveMuted, isSpeaking } = getSeatAudioState(seat);

    return (
      <div
        key={seat.seatIndex}
        className="relative flex flex-col items-center gap-1.5 select-none"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => void handleSeatAction(seat)}
            aria-label={
              isOccupied
                ? `${seat.occupiedByName} — عرض الملف`
                : seat.locked
                  ? `مقعد ${seat.seatIndex + 1} مقفل`
                  : `الصعود إلى مقعد ${seat.seatIndex + 1}`
            }
            className="relative group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full block"
          >
            {/* Calm circular photo — no heavy rectangular card wrapper */}
            <div
              className={`w-[60px] h-[60px] sm:w-[70px] sm:h-[70px] md:w-[76px] md:h-[76px] rounded-full overflow-hidden flex items-center justify-center text-lg font-semibold text-white transition-all duration-200 ${
                isOccupied
                  ? isSpeaking && !effectiveMuted
                    ? 'bg-[#191534] ring-2'
                    : 'bg-[#191534] ring-[1.5px] ring-white/30 group-hover:ring-white/60'
                  : seat.locked
                    ? 'bg-white/[0.04] border border-white/10 text-slate-400'
                    : 'bg-white/[0.06] border border-dashed border-white/25 hover:border-white/55 text-white/65 hover:text-white'
              }`}
              style={
                isOccupied && isSpeaking && !effectiveMuted
                  ? {
                      boxShadow: `0 0 0 2px ${theme.accentHex}, 0 0 18px ${theme.accentHex}55`,
                    }
                  : undefined
              }
            >
              {isOccupied ? (
                seat.occupiedByAvatar ? (
                  <MediaImage
                    src={seat.occupiedByAvatar}
                    alt={seat.occupiedByName}
                    fallbackTitle={seat.occupiedByName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{(seat.occupiedByName || 'ض').slice(0, 1)}</span>
                )
              ) : seat.locked ? (
                <Lock className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </div>

            {/* Signature calm circular Mic Status Badge on bottom edge */}
            {isOccupied && (
              <span
                aria-label={effectiveMuted ? 'مكتوم' : 'يتحدث'}
                className={`absolute -bottom-0.5 -left-0.5 w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full flex items-center justify-center transition-colors ${
                  effectiveMuted
                    ? seat.hostMuted
                      ? 'bg-[#4C1728] border border-[#FDA4AF]/40 text-[#FDA4AF]'
                      : 'bg-[#211E36]/95 border border-white/20 text-slate-200'
                    : theme.micActiveClass
                }`}
              >
                {effectiveMuted ? (
                  <MicOff className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                ) : (
                  <AudioLines className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                )}
              </span>
            )}

            {/* Quiet Moderator badge */}
            {isOccupied && isSeatMod && (
              <span
                aria-label="مشرف"
                className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-sky-500 text-slate-950 flex items-center justify-center ring-2 ring-[#120D29]"
              >
                <Shield className="w-2.5 h-2.5" />
              </span>
            )}
          </button>

          {/* Host/Mod Lock Toggle on empty seats */}
          {canModerate && !isOccupied && (
            <button
              type="button"
              onClick={() => void handleToggleLock(seat.seatIndex)}
              aria-label={seat.locked ? 'فتح المقعد' : 'قفل المقعد'}
              className="absolute -top-1 -left-1 w-6 h-6 rounded-full bg-black/65 border border-white/15 text-slate-100 hover:bg-black/85 flex items-center justify-center cursor-pointer"
            >
              {seat.locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
            </button>
          )}

          {/* Self Leave Seat control */}
          {isMe && (
            <button
              type="button"
              onClick={() => void handleLeaveMySeat()}
              aria-label="النزول من المقعد"
              className="absolute -top-1 -left-1 w-6 h-6 rounded-full bg-black/65 border border-white/15 text-slate-200 hover:text-[#FDA4AF] flex items-center justify-center cursor-pointer"
            >
              <UserMinus className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Clean single-line speaker name */}
        <p className="text-[11px] sm:text-xs font-medium text-white/95 truncate max-w-[78px] sm:max-w-[92px] text-center">
          {isOccupied
            ? seat.occupiedByName
            : seat.locked
              ? 'مقفل'
              : `مقعد ${seat.seatIndex + 1}`}
        </p>
      </div>
    );
  };

  return (
    <div
      style={
        viewport.height
          ? { height: `${viewport.height}px`, top: `${viewport.offsetTop}px`, bottom: 'auto' }
          : undefined
      }
      className={`fixed inset-0 h-[100dvh] z-50 ${theme.bgClass} flex flex-col overflow-hidden overscroll-none`}
    >
      {/* Calm Layered Atmospheric Background (supports custom photo wallpaper & host cover preset) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {liveRoom.coverUrl?.startsWith('preset:') ? (
          <div
            className={`w-full h-full ${
              (PROFILE_COVER_PRESETS.find((p) => p.url === liveRoom.coverUrl) ||
                PROFILE_COVER_PRESETS[0]).previewClass
            }`}
          />
        ) : (
          <MediaImage
            src={liveRoom.coverUrl}
            alt=""
            className="w-full h-full object-cover opacity-35"
          />
        )}
        <div
          className={`absolute inset-0 ${theme.scrimClass} ${
            liveRoom.coverUrl && !liveRoom.coverUrl.includes('voice_room_lounge')
              ? 'opacity-75'
              : 'opacity-100'
          }`}
        />
        <div
          className="absolute -top-24 -right-24 w-[420px] h-[420px] rounded-full blur-3xl opacity-80"
          style={{ background: theme.orbPrimaryStyle }}
        />
        <div
          className="absolute bottom-[-120px] -left-24 w-[460px] h-[460px] rounded-full blur-3xl opacity-75"
          style={{ background: theme.orbSecondaryStyle }}
        />
      </div>

      {/* Main Fixed Split Container: Stage + Always-Visible Fixed Chat */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Stage Column */}
        <div
          className="relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden"
          onClick={() => {
            if (autoplayBlocked) {
              meshRef.current?.unlockAudio();
              setAutoplayBlocked(false);
            }
          }}
        >
          {/* Sleek Zero-Overlap 2-Row Room Header */}
          <header className="px-3.5 md:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 flex flex-col gap-2 shrink-0 border-b border-white/[0.06] bg-black/15 backdrop-blur-sm">
            {/* Row 1: Room Identity + Essential Controls (Members · Minimize · Close) */}
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedProfile({
                      uid: liveRoom.hostId,
                      displayName: liveRoom.hostName,
                      photoURL: liveRoom.hostAvatar,
                      isHost: true,
                      isSeated: normalizedSeats.some((s) => s.occupiedByUid === liveRoom.hostId),
                    })
                  }
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden border border-white/25 bg-gradient-to-br from-[#231B36] to-[#111524] flex items-center justify-center shrink-0 cursor-pointer shadow-md"
                  aria-label="ملف المضيف"
                >
                  {liveRoom.hostAvatar || (isHost && userProfile?.photoURL) ? (
                    <MediaImage
                      src={liveRoom.hostAvatar || (isHost ? userProfile?.photoURL || '' : '')}
                      alt={liveRoom.hostName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-extrabold text-white">
                      {(liveRoom.hostName || 'م').trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSelectedProfile({
                      uid: liveRoom.hostId,
                      displayName: liveRoom.hostName,
                      photoURL: liveRoom.hostAvatar,
                      isHost: true,
                      isSeated: normalizedSeats.some((s) => s.occupiedByUid === liveRoom.hostId),
                    })
                  }
                  className="min-w-0 flex-1 text-right cursor-pointer"
                >
                  <h1 className="text-sm sm:text-base font-bold font-display text-white truncate">
                    {liveRoom.title}
                  </h1>
                  <p className="text-[11px] text-white/60 truncate">{liveRoom.hostName}</p>
                </button>

                {!isHost && userProfile && (
                  <button
                    type="button"
                    onClick={() => onToggleFollow(liveRoom.hostId)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 cursor-pointer transition-all ${
                      followedUids.has(liveRoom.hostId)
                        ? 'bg-white/[0.12] text-slate-200 border border-white/20'
                        : 'bg-gradient-to-l from-[#7C3AED] to-[#A855F7] text-white shadow-md shadow-purple-500/30 hover:brightness-110'
                    }`}
                  >
                    {followedUids.has(liveRoom.hostId) ? 'متابع' : 'متابعة'}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (canModerate && handRequests.length > 0) setMembersTab('hands');
                    setMembersOpen(true);
                  }}
                  aria-label="المتواجدون في الغرفة"
                  className="relative inline-flex items-center gap-1 px-2.5 h-8 rounded-full bg-white/[0.1] hover:bg-white/[0.16] text-xs font-semibold text-white cursor-pointer tabular-nums transition-colors"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{Math.max(liveRoom.viewerCount, roster.length + guestCount).toLocaleString('en-US')}</span>
                  {guestCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-400/25 border border-amber-300/40 text-[9px] font-extrabold text-[#FDE68A]">
                      {guestCount} زائر
                    </span>
                  )}
                  {canModerate && handRequests.length > 0 && (
                    <span className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-[#F43F5E] text-white text-[9px] font-bold flex items-center justify-center animate-pulse">
                      {handRequests.length}
                    </span>
                  )}
                </button>
                {onMinimize && (
                  <button
                    type="button"
                    onClick={onMinimize}
                    aria-label="تصغير الغرفة مع البقاء متصلاً"
                    title="تصغير الغرفة مع البقاء متصلاً"
                    className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-white/90 cursor-pointer transition-colors"
                  >
                    <Minimize2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isHost) {
                      setExitPromptOpen(true);
                    } else {
                      void handleLeaveRoom();
                    }
                  }}
                  aria-label="مغادرة الغرفة"
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-white/85 hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Row 2: Room Stats Pills (ID · Diamonds · Rank/Heat) + Clean Action Tools (Trend · Theme · DM · Report) */}
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    const nid = getNumericId(liveRoom.hostId, isHost ? userProfile?.numericId : undefined);
                    void copyToClipboard(nid);
                    setRoomIdCopied(true);
                    window.setTimeout(() => setRoomIdCopied(false), 1800);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 cursor-pointer transition-colors tabular-nums ${
                    getNumericId(liveRoom.hostId, isHost ? userProfile?.numericId : undefined).length <= 5
                      ? 'bg-gradient-to-l from-amber-500/30 to-rose-500/25 border border-amber-300/60 text-[#FDE047] font-bold'
                      : 'bg-white/[0.08] hover:bg-white/[0.16] text-white/85'
                  }`}
                  title="انسخ رقم الغرفة"
                >
                  <span>{roomIdCopied ? 'نُسخ ✓' : `ID:${getNumericId(liveRoom.hostId, isHost ? userProfile?.numericId : undefined)}`}</span>
                </button>

                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.07] text-[10px] font-semibold tabular-nums text-white/90 shrink-0">
                  <Diamond className="w-2.5 h-2.5" style={{ color: theme.accentHex }} />
                  {formatCompactK(liveRoom.diamondsEarned)}
                </span>

                <button
                  type="button"
                  onClick={() => setSupportersOpen(true)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-l from-orange-500/25 to-rose-500/25 border border-orange-400/40 text-[10px] font-extrabold text-orange-200 tabular-nums shrink-0 cursor-pointer"
                  title="ترتيب الغرفة وشعلة التفاعل"
                >
                  <Flame className="w-2.5 h-2.5 text-orange-400" />
                  <span>{roomRank && roomRank > 0 ? `#${roomRank}` : '•'}</span>
                  <span>{formatHeatScore(calcRoomHeat(liveRoom))}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isHost && !room.isDemo && (
                  <button
                    type="button"
                    disabled={boostingTrend || loadingTrendCfg}
                    onClick={async () => {
                      setLoadingTrendCfg(true);
                      try {
                        const res = await fetch('/api/boost-room');
                        const json = (await res.json()) as { priceCoins?: number; durationMinutes?: number };
                        setTrendConfirm({
                          priceCoins: Math.max(50, Number(json.priceCoins || 500)),
                          durationMinutes: Math.max(5, Number(json.durationMinutes || 30)),
                        });
                      } catch {
                        setTrendConfirm({ priceCoins: 500, durationMinutes: 30 });
                      } finally {
                        setLoadingTrendCfg(false);
                      }
                    }}
                    aria-label="رفع الغرفة ترند"
                    title="رفع الغرفة ترند"
                    className="h-7 px-2.5 inline-flex items-center gap-1 rounded-full bg-gradient-to-l from-orange-500 to-amber-400 hover:brightness-110 disabled:opacity-60 text-slate-950 text-[10px] font-extrabold cursor-pointer transition-all shrink-0 shadow-md shadow-orange-500/25"
                  >
                    <Flame className="w-3 h-3" />
                    <span>{boostingTrend || loadingTrendCfg ? '...' : 'ترند'}</span>
                  </button>
                )}

                {onOpenMessages && (
                  <button
                    type="button"
                    onClick={onOpenMessages}
                    aria-label="الرسائل الخاصة"
                    title="الرسائل الخاصة"
                    className="relative w-7 h-7 flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/90 cursor-pointer transition-colors shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    {messagesBadgeCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[14px] h-3.5 px-0.5 rounded-full bg-[#F43F5E] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                        {messagesBadgeCount > 9 ? '9+' : messagesBadgeCount}
                      </span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  aria-label="إبلاغ عن الغرفة"
                  title="إبلاغ عن الغرفة"
                  className="w-7 h-7 flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/75 cursor-pointer transition-colors shrink-0"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </header>

          {/* Floating Emoji Reactions */}
          <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
            {floatingReactions.map((r) => (
              <span
                key={r.id}
                className="animate-float-reaction absolute bottom-24 text-3xl select-none"
                style={{ right: `${r.offsetPct}%` }}
              >
                {r.emoji}
              </span>
            ))}
          </div>

          {/* Full-Stage Animated Gift Showcase (Airplane, Car, Castle, Crown, Gem, Rose) */}
          <GiftAnimationOverlay
            animation={activeGiftAnim}
            onDone={() => setActiveGiftAnim(null)}
          />

          {/* Floating Gift Banners */}
          {floatingGifts.length > 0 && (
            <div className="pointer-events-none absolute top-[68px] right-4 left-4 z-30 flex flex-col items-start gap-2">
              {floatingGifts.map((fg) => (
                <div
                  key={fg.id}
                  className="animate-float-gift inline-flex items-center gap-2.5 pl-4 pr-2.5 py-1.5 rounded-full bg-[#15112B]/90 border border-[#F59E0B]/40 backdrop-blur-md shadow-xl max-w-full"
                >
                  <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                    <GiftIcon iconKey={fg.gift.iconKey} className="w-5 h-5" color={fg.gift.accent} />
                  </span>
                  <div className="min-w-0 text-xs leading-tight">
                    <p className="font-bold text-white truncate">
                      {fg.senderName}{' '}
                      <span className="font-normal text-white/75">أرسل إلى</span>{' '}
                      <span className="text-[#FCD34D]">{fg.recipientLabel}</span>
                    </p>
                    <p className="text-[11px] text-white/85 truncate">
                      {fg.gift.name}
                      {fg.quantity > 1 && (
                        <span className="font-mono font-bold text-[#F59E0B] mr-1.5">
                          ×{fg.quantity}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Full-Stage VIP Vehicle Entrance Animation (BMW, Maybach, Rolls-Royce, Yacht + Sound) */}
          <VipEntranceOverlay
            entrance={
              vipEntranceBanner
                ? {
                    id: vipEntranceBanner.id,
                    vipTier: vipEntranceBanner.vipTier,
                    userName: '',
                    vehicleLabel: vipEntranceBanner.vehicleLabel || VIP_VEHICLE_LABELS[vipEntranceBanner.vipTier],
                    message: vipEntranceBanner.text,
                    imageUrl: vipEntranceBanner.imageUrl,
                    blendScreen: vipEntranceBanner.blendScreen,
                  }
                : null
            }
            volume={speakerVolume / 100}
            onDone={() => setVipEntranceBanner(null)}
          />

          {/* Floating Side Raise-Hand Button for Host & Moderators */}
          {canModerate && (!allowFreeMic || handRequests.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setMembersTab('hands');
                setMembersOpen(true);
              }}
              aria-label="طلبات المايك"
              title={`${handRequests.length} طلب مايك بانتظار الموافقة`}
              className={`absolute left-3 top-[132px] z-30 flex flex-col items-center justify-center gap-0.5 w-12 h-14 rounded-2xl border cursor-pointer transition-all ${
                handRequests.length > 0
                  ? 'bg-gradient-to-b from-amber-400 to-amber-600 text-slate-950 shadow-[0_6px_24px_rgba(245,158,11,0.55)] border-yellow-200/80 animate-bounce'
                  : 'bg-[#11131B]/85 text-amber-200 border-amber-400/35 hover:bg-amber-500/20'
              }`}
            >
              <Hand className="w-5 h-5" />
              <span className="text-[11px] font-extrabold leading-none tabular-nums">
                {handRequests.length}
              </span>
            </button>
          )}

          {/* Main Scrollable Stage */}
          <div className="relative z-10 flex-1 overflow-y-auto px-4 md:px-8 pb-2 flex flex-col">
            {/* Compact Status Bar: Live dot + real timer + room info */}
            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5 pb-1.5 max-w-2xl w-full mx-auto">
              <div className="flex items-center gap-2 text-[11px] sm:text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/30 text-white font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>مباشر</span>
                </span>
                <span className="px-2.5 py-1 rounded-full bg-black/25 text-white/85 font-mono tabular-nums">
                  {formatDuration(elapsedSec)}
                </span>
                {topSupporter && (
                  <button
                    type="button"
                    onClick={() => setSupportersOpen(true)}
                    title="لوحة داعمي الغرفة"
                    className="inline-flex items-center gap-1.5 cursor-pointer group"
                  >
                    {supportersList.slice(0, 3).map((s) => (
                      <div key={s.uid} className="relative flex flex-col items-center">
                        <div className="rounded-full ring-1 ring-amber-300/60 shadow-[0_0_12px_rgba(245,158,11,0.35)]">
                          <FramedAvatar
                            src={s.avatar}
                            name={s.name}
                            frame={s.frame || 'none'}
                            size="xs"
                            showCrown={s.rank === 1}
                          />
                        </div>
                        <span className="-mt-1.5 relative z-10 px-1.5 py-px rounded-full bg-[#090A0F]/95 border border-amber-300/60 text-[9px] font-extrabold text-[#FDE68A] tabular-nums leading-none">
                          {formatCompactK(s.coins)}
                        </span>
                      </div>
                    ))}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-[11px] text-white/65 tabular-nums flex-wrap justify-end">
                {liveRoom.isLocked && (
                  <span className="inline-flex items-center gap-1 text-[#FCD34D] font-semibold">
                    <KeyRound className="w-3 h-3" />
                    مقفلة
                  </span>
                )}
                {liveRoom.minVipTier && liveRoom.minVipTier !== 'none' && (
                  <span className="inline-flex items-center gap-1 text-[#C4B5FD] font-semibold">
                    <Crown className="w-3 h-3" />
                    {VIP_LABELS[liveRoom.minVipTier]}+
                  </span>
                )}
                {roomMutedAll && (
                  <span className="inline-flex items-center gap-1 text-[#FDA4AF] font-medium">
                    <Lock className="w-3 h-3" />
                    المايكات مقفلة
                  </span>
                )}
                <span>
                  {!room.isDemo && connectedPeerCount > 0
                    ? `متصل مع ${connectedPeerCount} · `
                    : ''}
                  {occupiedCount} / {TOTAL_SEATS} على المايك
                </span>
              </div>
            </div>

            {/* Pinned Notice / Autoplay Recovery / Mic Warning */}
            <div className="max-w-2xl w-full mx-auto space-y-1.5">
              {liveRoom.isPk && (() => {
                const hScore = liveRoom.pkHostScore || 0;
                const oScore = liveRoom.pkOpponentScore || 0;
                const total = Math.max(1, hScore + oScore);
                const hostPct = hScore === 0 && oScore === 0 ? 50 : Math.round((hScore / total) * 100);
                return (
                  <div className="rounded-2xl bg-[#11131B]/90 border border-[#F43F5E]/35 p-3 space-y-2 backdrop-blur-md">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-[#FCD34D] truncate">
                        {liveRoom.hostName} ({formatCompactK(hScore)})
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-[#F43F5E]/25 border border-[#F43F5E]/50 text-[#FDA4AF] font-mono text-[10px] tabular-nums">
                          {pkSecondsLeft > 0 ? formatDuration(pkSecondsLeft) : 'PK'}
                        </span>
                        {isHost && (
                          <button
                            type="button"
                            onClick={() => setPkSecondsLeft((v) => (v > 0 ? 0 : 180))}
                            className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold cursor-pointer"
                          >
                            {pkSecondsLeft > 0 ? 'إيقاف' : 'بدء 3د'}
                          </button>
                        )}
                      </div>
                      <span className="text-sky-300 truncate">
                        {liveRoom.pkOpponentName || 'المنافس'} ({formatCompactK(oScore)})
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full overflow-hidden bg-sky-500/40 flex">
                      <div
                        className="h-full bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] transition-all duration-500"
                        style={{ width: `${hostPct}%` }}
                      />
                    </div>
                    {pkWinnerText && (
                      <p className="text-center text-xs font-extrabold text-[#FDE047] animate-pulse">
                        {pkWinnerText}
                      </p>
                    )}
                  </div>
                );
              })()}
              {liveRoom.notice && (
                <div className="rounded-xl bg-black/25 px-3.5 py-1.5 flex items-center gap-2 text-xs text-white/85">
                  <Megaphone className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accentHex }} />
                  <p className="truncate">{liveRoom.notice}</p>
                </div>
              )}

              {micHint && (
                <div className="rounded-xl bg-[#1E1938]/90 border border-[#A78BFA]/40 px-4 py-1.5 text-xs text-[#E9D5FF] text-center">
                  {micHint}
                </div>
              )}

              {autoplayBlocked && !room.isDemo && (
                <button
                  type="button"
                  onClick={() => {
                    meshRef.current?.unlockAudio();
                    setAutoplayBlocked(false);
                  }}
                  className={`w-full rounded-xl px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${theme.hostPillClass}`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span>اضغط هنا لتشغيل سماع أصوات الغرفة</span>
                </button>
              )}

              {micError && (
                <div className="rounded-2xl bg-[#2A1016]/90 border border-[#F43F5E]/40 px-3.5 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-right">
                  <span className="text-[11px] font-semibold text-[#FDA4AF] leading-relaxed">
                    {micError}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMicError('');
                        void activateMic(selectedDeviceId || undefined, false);
                      }}
                      className="px-3 py-1.5 rounded-full bg-gradient-to-l from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-md"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>السماح بالمايك</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMicError('')}
                      aria-label="إغلاق"
                      className="w-7 h-7 rounded-full bg-white/[0.08] text-white/70 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Centered Compact Audio Spectrum Waveform */}
            <div
              aria-hidden="true"
              className="max-w-xl w-full mx-auto mt-0.5 mb-1 flex flex-col items-center select-none pointer-events-none"
            >
              <div className="h-5 sm:h-7 w-full flex items-end justify-center gap-[3px] sm:gap-[5px]">
                {SPECTRUM_BASE.map((base, idx) => {
                  const amp = hasAnyActiveSpeaker
                    ? Math.min(1, base * (0.58 + (maxRoomLevel / 100) * 0.65 + (idx % 3 === 0 ? 0.16 : 0)))
                    : base * 0.38;
                  return (
                    <span
                      key={idx}
                      className={`w-[3px] sm:w-[4px] rounded-full bg-gradient-to-t ${theme.waveBarClass} transition-all duration-150`}
                      style={{ height: `${Math.max(4, Math.round(amp * 36))}px`, opacity: hasAnyActiveSpeaker ? 0.92 : 0.45 }}
                    />
                  );
                })}
              </div>
              <div className="h-3 w-full flex items-start justify-center gap-[3px] sm:gap-[5px] opacity-25">
                {SPECTRUM_BASE.map((base, idx) => {
                  const amp = hasAnyActiveSpeaker ? base * 0.55 : base * 0.25;
                  return (
                    <span
                      key={`m-${idx}`}
                      className={`w-[3px] sm:w-[4px] rounded-b-full bg-gradient-to-b ${theme.waveBarClass} transition-all duration-150`}
                      style={{ height: `${Math.max(2, Math.round(amp * 12))}px` }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Symmetric Equal Mic Grid (Yalla / HelloTalk Style): Centered Host + 2 Equal Rows of 4 */}
            <div className="relative max-w-[460px] sm:max-w-[540px] w-full mx-auto mt-0 mb-auto pt-0.5 pb-1 space-y-2.5 sm:space-y-3.5">
              {/* Warm VIP Overhead Spotlight Cone behind Host */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 w-48 sm:w-64 h-36 sm:h-44 rounded-full blur-3xl opacity-30"
                style={{
                  background: `radial-gradient(ellipse at top, ${theme.accentHex}AA 0%, transparent 72%)`,
                }}
              />

              {/* Centered Host Seat */}
              <div className="flex items-center justify-center">
                {renderHostSeat(hostSeat)}
              </div>

              {/* Uniform 2 × 4 Equal Speaker Grid (Seats 2–9) */}
              <div className="grid grid-cols-4 gap-x-2 gap-y-3.5 sm:gap-x-5 sm:gap-y-5 justify-items-center">
                {[...rightFlank, ...leftFlank, ...bottomRow]
                  .sort((a, b) => a.seatIndex - b.seatIndex)
                  .map((s) => renderGuestSeat(s))}
              </div>
            </div>
          </div>

          {/* Desktop-Only Clean Stage Control Row */}
          <div className="hidden lg:flex relative z-20 px-6 py-3 bg-black/20 backdrop-blur-md border-t border-white/[0.08] items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleMyMute()}
                className={`inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  !mySeat
                    ? 'bg-white/[0.12] hover:bg-white/[0.18] text-white'
                    : mySeat.muted || isForceMutedByHost
                      ? 'bg-[#361624] border border-[#FDA4AF]/35 text-[#FDA4AF]'
                      : theme.hostPillClass
                }`}
              >
                {mySeat && (mySeat.muted || isForceMutedByHost) ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
                <span>
                  {!mySeat
                    ? 'صعود للمايك'
                    : isForceMutedByHost
                      ? 'مكتوم إدارياً'
                      : mySeat.muted
                        ? 'فتح المايك'
                        : 'كتم المايك'}
                </span>
              </button>

              {canModerate && (
                <button
                  type="button"
                  onClick={() => void handleToggleRoomMuteAll()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    roomMutedAll
                      ? 'bg-[#F43F5E] text-white'
                      : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/90'
                  }`}
                >
                  {roomMutedAll ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>{roomMutedAll ? 'فتح جميع المايكات' : 'قفل جميع المايكات'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setControlsOpen((v) => !v);
                  setGiftOpen(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  controlsOpen
                    ? 'bg-white/20 text-white'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/90'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>التحكم والصوت</span>
              </button>

              {!mySeat && !allowFreeMic && (
                <button
                  type="button"
                  onClick={() => void handleToggleRaiseHand()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-full text-xs font-bold cursor-pointer transition-colors ${
                    hasRaisedHand
                      ? 'bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/35 animate-pulse'
                      : 'bg-amber-500/18 border border-amber-400/40 text-amber-200 hover:bg-amber-500/28'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                  <span>{hasRaisedHand ? 'إلغاء طلب المايك' : 'رفع اليد'}</span>
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(liveRoom.title);
                    setAllowFreeMicDraft(liveRoom.allowFreeMic !== false);
                    setAllowGuestsDraft(liveRoom.allowGuests !== false);
                    setThemeOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/90 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Palette className="w-4 h-4" />
                  <span>الخلفية والقفل</span>
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={() => setExitPromptOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] rounded-full bg-[#361624] border border-[#FDA4AF]/35 text-[#FDA4AF] hover:bg-[#4B1B2E] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Power className="w-4 h-4" />
                  <span>إغلاق الغرفة</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setGiftOpen((v) => !v);
                  setControlsOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] rounded-full bg-gradient-to-l from-[#F43F5E] to-[#E11D48] text-white text-xs font-bold shadow-md cursor-pointer whitespace-nowrap"
              >
                <Gift className="w-4 h-4" />
                <span>إرسال هدية</span>
              </button>
            </div>
          </div>
        </div>

        {/* Single Unified Chat Stream: Translucent Floating Bubbles on Mobile, Full Fixed Rail on Desktop */}
        <aside className="relative flex flex-col bg-transparent lg:bg-black/25 lg:backdrop-blur-md lg:border-r lg:border-white/[0.1] h-[160px] sm:h-[185px] shrink-0 lg:h-full lg:w-[385px] lg:shrink-0 overflow-hidden">
          {/* Desktop-only Chat Header */}
          <div className="hidden lg:flex px-4 py-3 border-b border-white/[0.08] items-center justify-between shrink-0 bg-black/20">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4" style={{ color: theme.accentHex }} />
              <h2 className="text-sm font-bold text-white">دردشة المجلس</h2>
            </div>
            <span className="text-[11px] text-white/55 tabular-nums">
              {displayedMessages.length} رسالة
            </span>
          </div>

          {/* Independently Scrollable Message Stream */}
          {liveRoom.pinnedMessage?.text && (
            <div className="mx-3.5 mt-1.5 mb-0.5 px-3 py-1.5 rounded-xl bg-amber-500/18 border border-amber-400/40 backdrop-blur-md flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex items-center gap-2 text-[11px]">
                <Pin className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" />
                <div className="min-w-0 truncate">
                  <span className="font-bold text-[#FCD34D] ml-1.5">
                    {liveRoom.pinnedMessage.senderName}:
                  </span>
                  <span className="text-amber-50">{liveRoom.pinnedMessage.text}</span>
                </div>
              </div>
              {canModerate && (
                <button
                  type="button"
                  onClick={() => void handleUnpinMessage()}
                  aria-label="إلغاء تثبيت الرسالة"
                  className="text-amber-200/80 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Compact In-Room Chat Filter Pills (All · Chat · Gift · Notice) */}
          <div className="px-3.5 pt-2 pb-1 flex items-center gap-1.5 overflow-x-auto shrink-0 border-b border-white/[0.06]">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'chat', label: 'الشات' },
                { id: 'gift', label: 'الهدايا' },
                { id: 'system', label: 'الإشعارات' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setChatFilter(f.id)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  chatFilter === f.id
                    ? 'bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] text-white shadow-sm'
                    : 'bg-white/[0.06] text-slate-300/80 hover:bg-white/[0.12] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div
            ref={chatScrollRef}
            onScroll={handleChatScroll}
            className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-1.5 lg:py-3 space-y-1.5 lg:space-y-2"
          >
            {chatLoading ? (
              <div className="h-full flex items-center justify-center text-xs text-white/55 py-4">
                جاري تحميل رسائل الغرفة...
              </div>
            ) : displayedMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-1.5 py-4 text-white/55">
                <MessageCircle className="w-5 h-5" style={{ color: theme.accentHex }} />
                <p className="text-xs">ابدأ المحادثة وحيّ أعضاء المجلس</p>
              </div>
            ) : (
              displayedMessages.map((m) => {
                const isMine = userProfile?.uid === m.senderId;
                const isPending = pendingMessages.some((p) => p.id === m.id);
                const isMsgHost = m.senderId === liveRoom.hostId;
                const isMsgMod = moderators.includes(m.senderId);
                const timeLabel = isPending ? 'جاري الإرسال...' : formatMessageTime(m.createdAt);
                const senderAvatar = getSenderAvatar(m.senderId);
                const senderHandle = formatHandle(
                  m.senderUsername || rosterMap.get(m.senderId)?.username,
                  m.senderName,
                  m.senderId,
                );
                const mentionsMe = Boolean(
                  myHandle &&
                    (m.mentions?.includes(myHandle.toLowerCase()) ||
                      m.text.toLowerCase().includes(`@${myHandle.toLowerCase()}`)),
                );
                const isHighlighted = highlightedMsgId === m.id;

                if (m.type === 'system') {
                  return (
                    <div key={m.id} data-msg-id={m.id} className="flex justify-start lg:justify-center py-0.5">
                      <span className="px-3 py-1 rounded-full bg-white/[0.08] text-[11px] text-white/80">
                        {m.text}
                      </span>
                    </div>
                  );
                }

                if (m.type === 'gift') {
                  return (
                    <div
                      key={m.id}
                      data-msg-id={m.id}
                      className="max-w-[94%] lg:max-w-full px-3 py-1.5 rounded-2xl bg-gradient-to-l from-[#F59E0B]/22 to-[#F43F5E]/16 border border-white/10 inline-flex lg:flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-[#FCD34D] ml-1.5">{m.senderName}</span>
                        <span className="text-white/95">{m.text}</span>
                      </div>
                      {m.giftCoins ? (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-mono text-[#FCD34D] shrink-0 tabular-nums">
                          <Diamond className="w-3 h-3" />
                          {m.giftCoins}
                        </span>
                      ) : null}
                    </div>
                  );
                }

                const bubbleClass =
                  m.senderBubble === 'bubble_crimson'
                    ? 'bg-gradient-to-l from-rose-600/35 via-rose-500/25 to-amber-500/20 border border-rose-300/50 shadow-[0_2px_14px_rgba(244,63,94,0.22)]'
                    : m.senderBubble === 'bubble_neon'
                      ? 'bg-gradient-to-l from-purple-600/35 via-fuchsia-500/25 to-indigo-600/25 border border-fuchsia-300/50 shadow-[0_2px_14px_rgba(168,85,247,0.22)]'
                      : m.senderBubble === 'bubble_gold'
                        ? 'bg-gradient-to-l from-amber-500/30 via-yellow-500/20 to-amber-700/25 border border-amber-300/55 shadow-[0_2px_14px_rgba(245,158,11,0.22)]'
                        : isMine
                          ? 'bg-white/[0.12]'
                          : 'bg-white/[0.08]';

                return (
                  <div
                    key={m.id}
                    data-msg-id={m.id}
                    className={`group max-w-[96%] lg:max-w-full flex items-start gap-2 px-2.5 py-1.5 lg:px-3 lg:py-2 rounded-2xl backdrop-blur-sm transition-all ${
                      isHighlighted
                        ? 'bg-[#F59E0B]/25 ring-1 ring-[#F59E0B]'
                        : mentionsMe && !isMine
                          ? 'bg-[#8B5CF6]/22 ring-1 ring-[#A78BFA]/45'
                          : bubbleClass
                    } ${isPending ? 'opacity-70' : 'opacity-100'}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProfile({
                          uid: m.senderId,
                          username: senderHandle.slice(1),
                          displayName: m.senderName,
                          photoURL: senderAvatar,
                          vipTier: m.senderVip,
                          avatarFrame: m.senderFrame || 'none',
                          isHost: isMsgHost,
                          isModerator: isMsgMod,
                        })
                      }
                      className="w-6 h-6 lg:w-8 lg:h-8 rounded-full overflow-hidden bg-white/15 flex items-center justify-center text-[11px] font-bold text-white shrink-0 cursor-pointer mt-0.5"
                    >
                      {senderAvatar ? (
                        <MediaImage
                          src={senderAvatar}
                          alt={m.senderName}
                          fallbackTitle={m.senderName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{(m.senderName || 'ع').slice(0, 1)}</span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProfile({
                              uid: m.senderId,
                              username: senderHandle.slice(1),
                              displayName: m.senderName,
                              photoURL: senderAvatar,
                              vipTier: m.senderVip,
                              avatarFrame: m.senderFrame || 'none',
                              isHost: isMsgHost,
                              isModerator: isMsgMod,
                            })
                          }
                          className={`inline-flex items-center gap-1 text-[11px] lg:text-xs font-semibold hover:underline cursor-pointer min-w-0 ${theme.accentTextClass}`}
                        >
                          {isMsgHost && <Crown className="w-3 h-3 shrink-0" />}
                          {!isMsgHost && isMsgMod && <Shield className="w-3 h-3 text-sky-400 shrink-0" />}
                          <span className="truncate">{m.senderName}</span>
                          {m.senderVip && m.senderVip !== 'none' && (
                            <span className="px-1.5 py-px rounded-full bg-amber-500/25 border border-amber-300/45 text-[9px] font-mono font-bold text-[#FDE68A] shrink-0">
                              {m.senderVip === 'emperor'
                                ? 'Lv.99'
                                : m.senderVip === 'king'
                                  ? 'Lv.60'
                                  : m.senderVip === 'prince'
                                    ? 'Lv.35'
                                    : 'Lv.15'}
                            </span>
                          )}
                          {m.senderBadge && (
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${
                                m.senderBadge === 'badge_top'
                                  ? 'bg-gradient-to-l from-amber-400/30 to-rose-400/30 border border-amber-300/60 text-amber-100'
                                  : 'bg-sky-500/25 border border-sky-300/50 text-sky-100'
                              }`}
                            >
                              <Award className="w-2.5 h-2.5" />
                              {m.senderBadge === 'badge_top' ? 'داعم القمة' : 'الأسطورة'}
                            </span>
                          )}
                          <span dir="ltr" className="hidden lg:inline text-[10px] font-mono text-white/45 shrink-0">
                            {senderHandle}
                          </span>
                          {m.senderVip !== 'none' && (
                            <span className="hidden lg:inline text-[10px] text-white/55 shrink-0">
                              · {VIP_LABELS[m.senderVip]}
                            </span>
                          )}
                        </button>

                        {/* Inline Message Quick Actions: Reply, @Mention, Copy */}
                        <div className="flex items-center gap-1 shrink-0">
                          {timeLabel && (
                            <span className="hidden lg:inline text-[10px] text-white/40 tabular-nums ml-1">
                              {timeLabel}
                            </span>
                          )}
                          {canModerate && !room.isDemo && (
                            <button
                              type="button"
                              onClick={() => void handlePinMessage(m)}
                              aria-label="تثبيت الرسالة"
                              title="تثبيت الرسالة"
                              className="p-1 rounded-full text-white/50 hover:text-[#FCD34D] hover:bg-white/10 cursor-pointer transition-colors"
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleReplyToMessage(m)}
                            aria-label="رد على الرسالة"
                            title="رد"
                            className="p-1 rounded-full text-white/50 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                          >
                            <Reply className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInsertMention(senderHandle)}
                            aria-label={`منشن ${senderHandle}`}
                            title="منشن"
                            className="p-1 rounded-full text-white/50 hover:text-sky-300 hover:bg-white/10 cursor-pointer transition-colors"
                          >
                            <AtSign className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(m.id, m.text)}
                            aria-label="نسخ الرسالة"
                            title="نسخ"
                            className="p-1 rounded-full text-white/50 hover:text-emerald-300 hover:bg-white/10 cursor-pointer transition-colors"
                          >
                            {copiedMsgId === m.id ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Quoted Reply Preview Card */}
                      {m.replyToText && (
                        <button
                          type="button"
                          onClick={() => m.replyToId && jumpToMessage(m.replyToId)}
                          className="mt-1 mb-0.5 w-full text-right px-2 py-1 rounded-lg bg-black/25 border-r-2 border-[#A78BFA]/75 hover:bg-black/35 cursor-pointer transition-colors block"
                        >
                          <p className="text-[10px] font-semibold text-[#C4B5FD] truncate">
                            {m.replyToSenderName || 'رد'}
                          </p>
                          <p className="text-[11px] text-white/70 truncate">{m.replyToText}</p>
                        </button>
                      )}

                      <p className="text-[12.5px] lg:text-[13px] text-white/95 leading-snug break-words">
                        {splitTextByMentions(m.text).map((seg, i) =>
                          seg.isMention ? (
                            <span
                              key={i}
                              dir="ltr"
                              className={`inline-block font-semibold px-1 rounded ${
                                myHandle && seg.handle === myHandle.toLowerCase()
                                  ? 'bg-[#F59E0B]/25 text-[#FCD34D]'
                                  : 'text-sky-300'
                              }`}
                            >
                              {seg.text}
                            </span>
                          ) : (
                            <span key={i}>{seg.text}</span>
                          ),
                        )}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Floating Jump-to-Latest Pill when user scrolled up */}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => scrollChatToBottom(true)}
              className={`absolute bottom-2 lg:bottom-[72px] left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold shadow-lg cursor-pointer ${theme.hostPillClass}`}
            >
              <ArrowDown className="w-3 h-3" />
              <span>{unreadCount} رسالة جديدة</span>
            </button>
          )}

          {/* Inline Error Alert (dismissible) */}
          {chatError && (
            <div className="mx-3 mb-1 px-3 py-1.5 rounded-xl bg-[#361624] border border-[#F43F5E]/35 flex items-center justify-between gap-2 text-[11px] text-[#FDA4AF] shrink-0">
              <span className="truncate">{chatError}</span>
              <button
                type="button"
                onClick={() => setChatError('')}
                aria-label="إغلاق التنبيه"
                className="text-[#FDA4AF] hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Desktop-Only Reply Bar + @Mention Picker + Emoji Strip + Input Bar */}
          {replyTarget && (
            <div className="hidden lg:flex px-3 py-1.5 border-t border-white/[0.08] bg-black/35 items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 border-r-2 border-[#A78BFA] pr-2">
                <p className="text-[11px] font-semibold text-[#C4B5FD] truncate">
                  الرد على {replyTarget.senderName}
                </p>
                <p className="text-[11px] text-white/65 truncate">{replyTarget.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                aria-label="إلغاء الرد"
                className="p-1 text-white/60 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {mentionOpen && roster.length > 0 && (
            <div className="hidden lg:block px-2.5 py-2 border-t border-white/[0.06] bg-[#141029]/95 max-h-36 overflow-y-auto space-y-1 shrink-0">
              {roster.map((member) => {
                const handle = formatHandle(member.username, member.displayName, member.uid);
                return (
                  <button
                    key={`dm-${member.uid}`}
                    type="button"
                    onClick={() => handleInsertMention(handle)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.1] text-right cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full overflow-hidden bg-white/15 flex items-center justify-center text-[10px] font-bold shrink-0">
                        {member.photoURL ? (
                          <MediaImage src={member.photoURL} alt={member.displayName} className="w-full h-full object-cover" />
                        ) : (
                          member.displayName.slice(0, 1)
                        )}
                      </span>
                      <span className="text-xs text-white truncate">{member.displayName}</span>
                    </span>
                    <span dir="ltr" className="text-[11px] font-mono text-sky-300 shrink-0">
                      {handle}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {chatEmojiOpen && (
            <div className="hidden lg:flex px-3 py-1.5 border-t border-white/[0.06] bg-black/30 items-center justify-around gap-1 shrink-0">
              {ROOM_REACTION_EMOJIS.map((em) => (
                <button
                  key={`ce-${em}`}
                  type="button"
                  onClick={() => setChatInput((prev) => `${prev}${em}`.slice(0, 300))}
                  className="w-8 h-8 rounded-lg hover:bg-white/10 text-base flex items-center justify-center cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={handleSendChat}
            className="hidden lg:flex p-3 border-t border-white/[0.08] items-center gap-2 shrink-0 bg-black/20"
          >
            <div className="flex-1 flex items-center gap-1 rounded-full bg-white/[0.08] border border-white/[0.08] focus-within:border-white/30 pl-1.5 pr-3.5">
              <input
                ref={desktopInputRef}
                type="text"
                maxLength={300}
                value={chatInput}
                onChange={(e) => handleChatInputChange(e.target.value)}
                placeholder={userProfile ? 'قل شيئاً جميلاً أو اكتب @ للمنشن...' : 'سجّل الدخول للمشاركة'}
                className="flex-1 py-2 bg-transparent text-white placeholder:text-white/45 text-sm focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={() => {
                  setMentionOpen((v) => !v);
                  setChatEmojiOpen(false);
                }}
                aria-label="منشن عضو"
                className={`p-1.5 rounded-full cursor-pointer transition-colors shrink-0 ${
                  mentionOpen ? 'text-sky-300 bg-white/15' : 'text-white/60 hover:text-white'
                }`}
              >
                <AtSign className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setChatEmojiOpen((v) => !v);
                  setMentionOpen(false);
                }}
                aria-label="إضافة رمز تعبيري"
                className={`p-1.5 rounded-full cursor-pointer transition-colors shrink-0 ${
                  chatEmojiOpen ? 'text-white bg-white/15' : 'text-white/60 hover:text-white'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>
            </div>
            <button
              type="submit"
              disabled={sendingChat}
              aria-label="إرسال"
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full cursor-pointer shrink-0 disabled:opacity-60 ${theme.hostPillClass}`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      </div>

      {/* Mobile-Only SINGLE Unified Bottom Dock (Clean Reference Layout) */}
      <div className="lg:hidden relative z-30 shrink-0 px-3 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        {/* Mobile Reply Preview Strip */}
        {replyTarget && (
          <div className="mb-1.5 px-3 py-1.5 rounded-2xl bg-[#15112B]/95 backdrop-blur-md border border-white/12 flex items-center justify-between gap-2">
            <div className="min-w-0 border-r-2 border-[#A78BFA] pr-2">
              <p className="text-[11px] font-semibold text-[#C4B5FD] truncate">
                الرد على {replyTarget.senderName}
              </p>
              <p className="text-[11px] text-white/70 truncate">{replyTarget.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              aria-label="إلغاء الرد"
              className="p-1 text-white/65 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Mobile @Mention Autocomplete Picker */}
        {mentionOpen && roster.length > 0 && (
          <div className="mb-1.5 p-2 rounded-2xl bg-[#15112B]/95 backdrop-blur-md border border-white/12 max-h-36 overflow-y-auto space-y-1">
            {roster.map((member) => {
              const handle = formatHandle(member.username, member.displayName, member.uid);
              return (
                <button
                  key={`mm-${member.uid}`}
                  type="button"
                  onClick={() => handleInsertMention(handle)}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/[0.1] text-right cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full overflow-hidden bg-white/15 flex items-center justify-center text-[10px] font-bold shrink-0">
                      {member.photoURL ? (
                        <MediaImage src={member.photoURL} alt={member.displayName} className="w-full h-full object-cover" />
                      ) : (
                        member.displayName.slice(0, 1)
                      )}
                    </span>
                    <span className="text-xs text-white truncate">{member.displayName}</span>
                  </span>
                  <span dir="ltr" className="text-[11px] font-mono text-sky-300 shrink-0">
                    {handle}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {chatEmojiOpen && (
          <div className="mb-2 px-2 py-1.5 rounded-2xl bg-[#151228]/95 backdrop-blur-md border border-white/12 flex items-center justify-around gap-1">
            {ROOM_REACTION_EMOJIS.map((em) => (
              <button
                key={`me-${em}`}
                type="button"
                onClick={() => setChatInput((prev) => `${prev}${em}`.slice(0, 300))}
                className="w-9 h-9 rounded-xl hover:bg-white/10 text-lg flex items-center justify-center cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {/* Inviting Guest Sign-In Callout Banner (shown only to unauthenticated visitors) */}
        {!userProfile && (
          <div className="mb-2 px-3 py-2 rounded-2xl bg-gradient-to-l from-amber-500/20 via-[#191529]/95 to-purple-500/20 border border-amber-400/40 flex items-center justify-between gap-2.5 shadow-lg">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold text-[#FDE68A] truncate">
                أنت تتصفح الغرفة كزائر 👋
              </p>
              <p className="text-[10px] text-slate-200/85 truncate">
                سجّل الدخول للمشاركة بالمايك والدردشة وإرسال الهدايا!
              </p>
            </div>
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-3 py-1.5 rounded-full bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 text-slate-950 text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer shadow-md shadow-amber-500/25"
            >
              سجّل الدخول
            </button>
          </div>
        )}

        {/* HelloTalk-style Quick Greeting Chips above mobile input */}
        {userProfile && showQuickChips && !replyTarget && !mentionOpen && !chatEmojiOpen && (
          <div className="mb-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {['👋 أهلاً بالجميع!', '🌹 عضو جديد هنا', '✨ مساء النور', '🔥 منورين المجلس'].map(
              (chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    if (!userProfile) {
                      onRequireAuth();
                      return;
                    }
                    setChatInput(chip);
                    mobileInputRef.current?.focus();
                  }}
                  className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.08] text-[11px] font-medium text-white/90 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {chip}
                </button>
              ),
            )}
            <button
              type="button"
              onClick={() => setShowQuickChips(false)}
              aria-label="إخفاء الاقتراحات"
              className="w-6 h-6 rounded-full bg-white/[0.06] text-white/60 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          {/* Unified Chat Pill Input */}
          <form
            onSubmit={handleSendChat}
            className="flex-1 min-w-0 flex items-center gap-0.5 rounded-full bg-white/[0.11] backdrop-blur-md border border-white/[0.12] focus-within:border-white/30 pr-3.5 pl-1 h-[42px]"
          >
            <input
              ref={mobileInputRef}
              type="text"
              maxLength={300}
              value={chatInput}
              onChange={(e) => handleChatInputChange(e.target.value)}
              placeholder={userProfile ? 'قل شيئاً...' : 'سجّل الدخول...'}
              className="flex-1 bg-transparent text-white placeholder:text-white/55 text-[13px] focus:outline-none min-w-0"
            />
            {chatInput.trim() ? (
              <button
                type="submit"
                disabled={sendingChat}
                aria-label="إرسال الرسالة"
                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-60 ${theme.hostPillClass}`}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMentionOpen((v) => !v);
                    setChatEmojiOpen(false);
                  }}
                  aria-label="منشن عضو"
                  className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    mentionOpen ? 'text-sky-300 bg-white/15' : 'text-white/70 hover:text-white'
                  }`}
                >
                  <AtSign className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChatEmojiOpen((v) => !v);
                    setMentionOpen(false);
                  }}
                  aria-label="إضافة رمز تعبيري"
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                    chatEmojiOpen ? 'text-white bg-white/15' : 'text-white/75 hover:text-white'
                  }`}
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>
            )}
          </form>

          {/* Circular Raise Hand Button (shown only when host requires Raise Hand mode) */}
          {!mySeat && !allowFreeMic && (
            <button
              type="button"
              onClick={() => void handleToggleRaiseHand()}
              aria-label={hasRaisedHand ? 'إلغاء طلب المايك' : 'رفع اليد لطلب المايك'}
              title={hasRaisedHand ? 'إلغاء طلب المايك' : 'رفع اليد لطلب المايك'}
              className={`w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                hasRaisedHand
                  ? 'bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/35 animate-pulse'
                  : 'bg-white/[0.12] text-amber-200 hover:bg-white/[0.18]'
              }`}
            >
              <Hand className="w-[18px] h-[18px]" />
            </button>
          )}

          {/* Circular Mic / Climb Button */}
          <button
            type="button"
            onClick={() => void handleToggleMyMute()}
            aria-label={
              mySeat
                ? mySeat.muted || isForceMutedByHost
                  ? 'فتح الميكروفون'
                  : 'كتم الميكروفون'
                : 'الصعود للمايك'
            }
            className={`w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              !mySeat
                ? 'bg-white/[0.12] text-white hover:bg-white/[0.18]'
                : mySeat.muted || isForceMutedByHost
                  ? 'bg-[#361624] border border-[#FDA4AF]/40 text-[#FDA4AF]'
                  : theme.hostPillClass
            }`}
          >
            {mySeat && (mySeat.muted || isForceMutedByHost) ? (
              <MicOff className="w-[18px] h-[18px]" />
            ) : (
              <Mic className="w-[18px] h-[18px]" />
            )}
          </button>

          {/* Circular Gift Button */}
          <button
            type="button"
            onClick={() => {
              setGiftOpen(true);
              setControlsOpen(false);
              setChatEmojiOpen(false);
              setMentionOpen(false);
            }}
            aria-label="إرسال هدية"
            className="w-[42px] h-[42px] rounded-full bg-gradient-to-br from-[#FB7185] to-[#E11D48] text-white flex items-center justify-center shrink-0 shadow-md cursor-pointer active:scale-95 transition-transform"
          >
            <Gift className="w-[18px] h-[18px]" />
          </button>

          {/* Circular More / Controls Drawer Button */}
          <button
            type="button"
            onClick={() => {
              setControlsOpen(true);
              setGiftOpen(false);
              setChatEmojiOpen(false);
              setMentionOpen(false);
            }}
            aria-label="المزيد من التحكم"
            className={`w-[42px] h-[42px] rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              controlsOpen
                ? 'bg-white/25 text-white'
                : 'bg-white/[0.12] text-white hover:bg-white/[0.18]'
            }`}
          >
            <MoreHorizontal className="w-[19px] h-[19px]" />
          </button>
        </div>
      </div>

      {/* Unified Controls Sheet (Lock All, Share Room, Mute Audio, Reactions, Quick Greetings, Sound Effects) */}
      {controlsOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-end lg:items-center justify-center p-0 lg:p-4"
          onClick={() => setControlsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full lg:max-w-lg rounded-t-3xl lg:rounded-3xl bg-[#15112B]/98 border border-white/12 p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" style={{ color: theme.accentHex }} />
                <span>التحكم السريع والصوت</span>
              </h3>
              <button
                type="button"
                onClick={() => setControlsOpen(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Stage Actions */}
            <div className="flex flex-wrap gap-2">
              {canModerate && (
                <button
                  type="button"
                  onClick={() => void handleToggleRoomMuteAll()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold cursor-pointer ${
                    roomMutedAll
                      ? 'bg-[#F43F5E] text-white'
                      : 'bg-white/[0.09] hover:bg-white/[0.16] text-white'
                  }`}
                >
                  {roomMutedAll ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  <span>{roomMutedAll ? 'فتح جميع المايكات' : 'قفل جميع المايكات'}</span>
                </button>
              )}
              {mySeat && (
                <button
                  type="button"
                  onClick={() => {
                    void handleLeaveMySeat();
                    setControlsOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#361624] border border-[#FDA4AF]/35 text-[#FDA4AF] text-xs font-semibold cursor-pointer"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  <span>النزول من المقعد</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (speakerVolume > 0) {
                    setPrevSpeakerVol(speakerVolume);
                    setSpeakerVolume(0);
                  } else {
                    setSpeakerVolume(prevSpeakerVol > 0 ? prevSpeakerVol : 85);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium cursor-pointer ${
                  speakerVolume === 0
                    ? 'bg-[#361624] border border-[#FDA4AF]/35 text-[#FDA4AF]'
                    : 'bg-white/[0.09] hover:bg-white/[0.16] text-white'
                }`}
              >
                {speakerVolume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{speakerVolume === 0 ? 'تشغيل صوت الغرفة' : 'كتم صوت الغرفة'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setControlsOpen(false);
                  setShareModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.09] hover:bg-white/[0.16] text-white text-xs font-medium cursor-pointer"
              >
                {roomLinkCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span>{roomLinkCopied ? 'تم نسخ رابط الغرفة' : 'مشاركة الغرفة'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setControlsOpen(false);
                  setMembersOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.09] hover:bg-white/[0.16] text-white text-xs font-medium cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>الأعضاء ({roster.length})</span>
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(liveRoom.title);
                    setAllowFreeMicDraft(liveRoom.allowFreeMic !== false);
                    setControlsOpen(false);
                    setThemeOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.09] hover:bg-white/[0.16] text-white text-xs font-medium cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>خلفية وقفل الغرفة</span>
                </button>
              )}
              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    setControlsOpen(false);
                    setExitPromptOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#361624] border border-[#FDA4AF]/40 text-[#FDA4AF] text-xs font-bold cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>إنهاء الغرفة للجميع</span>
                </button>
              )}
            </div>

            {/* Quick Reactions on Stage */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-white/70">تفاعل فوري على المسرح</span>
              <div className="flex items-center justify-between gap-1 bg-black/25 rounded-2xl p-1.5">
                {ROOM_REACTION_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      void handleSendReaction(em);
                      setControlsOpen(false);
                    }}
                    className="flex-1 h-10 rounded-xl hover:bg-white/10 text-xl flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Chat Greetings */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-white/70">تحيات سريعة للدردشة</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHAT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      void sendChatText(chip);
                      setControlsOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-xs text-white/90 cursor-pointer transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Audio Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl bg-black/25 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" style={{ color: theme.accentHex }} />
                    الميكروفون
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: theme.accentHex }}>
                    {micLevel}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-black/40 overflow-hidden">
                  <div
                    className={`h-full bg-gradient-to-l ${theme.waveBarClass} transition-all duration-75`}
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
                {devices.length > 0 && (
                  <select
                    aria-label="اختيار الميكروفون"
                    value={selectedDeviceId}
                    onChange={(e) => void handleDeviceChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-100"
                  >
                    <option value="">الميكروفون الافتراضي</option>
                    {devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `ميكروفون ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}
                {!mySeat && (
                  <button
                    type="button"
                    onClick={() => void activateMic()}
                    className="w-full py-1.5 rounded-lg border border-white/15 text-[11px] text-slate-100 hover:bg-white/5 cursor-pointer"
                  >
                    {micEnabled ? 'اختبار المايك يعمل الآن' : 'اختبار الميكروفون'}
                  </button>
                )}
              </div>

              <div className="rounded-2xl bg-black/25 p-3 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-sky-300" />
                      السماعة
                    </span>
                    <span className="font-mono tabular-nums text-sky-200">{speakerVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={speakerVolume}
                    onChange={(e) => setSpeakerVolume(Number(e.target.value))}
                    aria-label="مستوى السماعة"
                    className="w-full accent-[#9D6BFF]"
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-200">
                    <Sparkles className="w-3.5 h-3.5" style={{ color: theme.accentHex }} />
                    مؤثرات صوتية
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => playRoomEffect('cheer', speakerVolume / 100)}
                      className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs text-white cursor-pointer"
                    >
                      تصفيق
                    </button>
                    <button
                      type="button"
                      onClick={() => playRoomEffect('drum', speakerVolume / 100)}
                      className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs text-white cursor-pointer"
                    >
                      طبول
                    </button>
                    <button
                      type="button"
                      onClick={() => playRoomEffect('welcome', speakerVolume / 100)}
                      className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-xs text-white cursor-pointer"
                    >
                      ترحيب
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgraded Gift Drawer with Recipient Selector & Quantity Picker */}
      {giftOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-end lg:items-center justify-center p-0 lg:p-4"
          onClick={() => setGiftOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full lg:max-w-lg rounded-t-3xl lg:rounded-3xl bg-[#141029]/98 border border-white/15 p-4 sm:p-5 space-y-4 max-h-[86vh] flex flex-col overflow-hidden"
          >
            {/* Header + Wallet Balance */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5">
                <Gift className="w-5 h-5 text-[#FB7185]" />
                <h3 className="text-sm sm:text-base font-bold text-white">إرسال هدية</h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/35 border border-white/10 text-[11px] font-medium text-[#FCD34D] tabular-nums">
                  <Coins className="w-3.5 h-3.5" />
                  <span>{userProfile ? userProfile.coins.toLocaleString('en-US') : '—'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setGiftOpen(false)}
                  aria-label="إغلاق"
                  className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Recipient Picker: Choose exact speaker(s) on mic or Host */}
            <div className="space-y-1.5 shrink-0">
              <span className="text-xs text-white/70 block">إرسال إلى:</span>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {giftRecipientCandidates.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => setSelectedRecipientKey('all')}
                    className={`flex flex-col items-center gap-1 px-2.5 py-1.5 rounded-2xl border shrink-0 cursor-pointer transition-colors ${
                      selectedRecipientKey === 'all'
                        ? 'bg-[#F59E0B]/18 border-[#F59E0B] text-[#FCD34D]'
                        : 'bg-white/[0.05] border-white/10 text-white/80 hover:border-white/25'
                    }`}
                  >
                    <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
                      <Users className="w-4 h-4" />
                    </span>
                    <span className="text-[11px] font-semibold whitespace-nowrap">
                      الكل ({giftRecipientCandidates.length})
                    </span>
                  </button>
                )}

                {giftRecipientCandidates.map((cand) => {
                  const isSelected = selectedRecipientKey === cand.uid;
                  return (
                    <button
                      key={cand.uid}
                      type="button"
                      onClick={() => setSelectedRecipientKey(cand.uid)}
                      className={`relative flex flex-col items-center gap-1 px-2 py-1.5 rounded-2xl border shrink-0 cursor-pointer transition-colors min-w-[64px] ${
                        isSelected
                          ? 'bg-white/[0.14] border-[#A78BFA] text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/75 hover:border-white/25'
                      }`}
                    >
                      <div className="relative">
                        <div className="w-9 h-9 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-xs font-bold text-white">
                          {cand.avatar ? (
                            <MediaImage
                              src={cand.avatar}
                              alt={cand.name}
                              fallbackTitle={cand.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span>{cand.name.slice(0, 1)}</span>
                          )}
                        </div>
                        {cand.isHost && (
                          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#F59E0B] text-slate-950 flex items-center justify-center">
                            <Crown className="w-2.5 h-2.5" />
                          </span>
                        )}
                        {isSelected && (
                          <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-full bg-[#8B5CF6] text-white flex items-center justify-center ring-2 ring-[#141029]">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-medium truncate max-w-[60px]">
                        {cand.name.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Behance-style Gift Category Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto shrink-0 pb-0.5 border-b border-white/[0.08]">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'luxury', label: 'ملكية' },
                  { id: 'flags', label: 'الأعلام' },
                  { id: 'classic', label: 'كلاسيكية' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGiftCategoryTab(tab.id)}
                  className={`px-3 py-1.5 rounded-t-xl text-xs font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    giftCategoryTab === tab.id
                      ? 'border-[#F59E0B] text-[#FDE68A] bg-amber-500/10'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Selectable Gift Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 overflow-y-auto min-h-0 py-0.5">
              {activeGifts
                .filter((g) => {
                  if (giftCategoryTab === 'all') return true;
                  const isFlag = g.iconKey.startsWith('flag_');
                  const isLuxury = ['plane', 'car', 'castle', 'lion', 'falcon', 'crown'].includes(g.iconKey);
                  if (giftCategoryTab === 'flags') return isFlag;
                  if (giftCategoryTab === 'luxury') return isLuxury;
                  return !isFlag && !isLuxury;
                })
                .map((gift) => {
                const active = selectedGift?.id === gift.id;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => setSelectedGiftId(gift.id)}
                    className={`flex flex-col items-center gap-1 p-2.5 rounded-2xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-white/[0.13] border-[#F59E0B] shadow-[0_0_0_1px_rgba(245,158,11,0.35)]'
                        : 'bg-black/30 border-white/[0.08] hover:border-white/25'
                    }`}
                  >
                    <GiftIcon iconKey={gift.iconKey} gifUrl={gift.gifUrl} className="w-8 h-8" color={gift.accent} animated />
                    <span className="text-xs font-medium text-white whitespace-nowrap">
                      {gift.name}
                    </span>
                    <span
                      className="text-[11px] font-mono tabular-nums"
                      style={{ color: active ? '#FCD34D' : theme.accentHex }}
                    >
                      {gift.coins.toLocaleString('en-US')}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Quantity Chips + Confirm Send Button */}
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0 flex-wrap sm:flex-nowrap">
              <div className="flex items-center gap-1.5">
                {([1, 5, 10] as const).map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setGiftQuantity(qty)}
                    className={`px-3 py-2 rounded-full text-xs font-bold font-mono tabular-nums cursor-pointer transition-colors ${
                      giftQuantity === qty
                        ? 'bg-white text-slate-950'
                        : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.14]'
                    }`}
                  >
                    ×{qty}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={sendingGift || !selectedGift || (Boolean(userProfile) && !canAffordGift)}
                onClick={() => void handleGift()}
                className="flex-1 min-w-[170px] inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-full bg-gradient-to-l from-[#FB7185] to-[#E11D48] text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                <Gift className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {sendingGift
                    ? 'جاري الإرسال...'
                    : userProfile && !canAffordGift
                      ? `الرصيد غير كافٍ (${totalGiftCoins.toLocaleString('en-US')})`
                      : `إرسال · ${totalGiftCoins.toLocaleString('en-US')} عملة`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Members & Banned Moderation Roster Drawer */}
      {membersOpen && (
        <div className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-3xl bg-[#131026] border border-white/15 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMembersTab('active')}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                    membersTab === 'active' ? theme.hostPillClass : 'text-slate-300 hover:text-white'
                  }`}
                >
                  الأعضاء ({roster.length})
                </button>
                {canModerate && (!allowFreeMic || handRequests.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setMembersTab('hands')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer inline-flex items-center gap-1 ${
                      membersTab === 'hands'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-amber-200 hover:text-white'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span>الطلبات ({handRequests.length})</span>
                  </button>
                )}
                {canModerate && (
                  <button
                    type="button"
                    onClick={() => setMembersTab('banned')}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      membersTab === 'banned' ? 'bg-[#F43F5E] text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    المحظورون ({bannedUids.length})
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMembersOpen(false)}
                aria-label="إغلاق"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {membersTab === 'active' && guestCount > 0 && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/30 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#FDE68A] font-bold">
                    <span>👀 زائرون يتصفحون الغرفة (غير مسجلين)</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/25 font-mono font-extrabold text-[#FDE047] tabular-nums">
                    {guestCount}
                  </span>
                </div>
              )}
              {membersTab === 'active' && isHost && (
                <div className="px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-400/25 flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-sky-200 font-semibold">
                    <Shield className="w-3.5 h-3.5" />
                    عدد المشرفين
                  </span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {moderators.length} / {MAX_MODERATORS}
                  </span>
                </div>
              )}
              {membersTab === 'active' ? (
                roster.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    لا يوجد أعضاء متصلون ظاهرياً حالياً.
                  </p>
                ) : (
                  roster.map((m) => (
                    <div
                      key={m.uid}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setMembersOpen(false);
                          setSelectedProfile(m);
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-right cursor-pointer"
                      >
                        <FramedAvatar
                          src={m.photoURL}
                          name={m.displayName}
                          frame={m.avatarFrame || 'none'}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{m.displayName}</p>
                          <p className="text-[11px] text-slate-400">
                            {m.isHost
                              ? 'مضيف الغرفة'
                              : m.isModerator
                                ? 'مشرف'
                                : m.isSeated
                                  ? `على مقعد ${Number(m.seatIndex || 0) + 1}`
                                  : 'مستمع'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isHost && !m.isHost && m.uid !== userProfile?.uid && (
                          <button
                            type="button"
                            onClick={() => void handleToggleModerator(m.uid, !m.isModerator)}
                            className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                              m.isModerator
                                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200 hover:bg-sky-500/30'
                                : 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-amber-500/20 hover:border-amber-400/40 hover:text-amber-200'
                            }`}
                          >
                            <Shield className="w-3 h-3" />
                            <span>{m.isModerator ? 'إزالة مشرف' : 'تعيين مشرف'}</span>
                          </button>
                        )}
                        {canModerateTarget(m.uid) && m.uid !== userProfile?.uid && (
                          <button
                            type="button"
                            onClick={() => void handleKickBan(m.uid, m.displayName)}
                            aria-label={`طرد ${m.displayName}`}
                            className="p-2 rounded-full bg-[#361624] text-[#FDA4AF] hover:bg-[#4B1B2E] cursor-pointer"
                          >
                            <UserX className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )
              ) : membersTab === 'hands' ? (
                handRequests.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 py-8">
                    لا توجد طلبات مايك حالياً.
                  </p>
                ) : (
                  handRequests.map((req) => (
                    <div
                      key={req.uid}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/25"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <FramedAvatar
                          src={req.photoURL}
                          name={req.displayName}
                          frame={req.avatarFrame || 'none'}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{req.displayName}</p>
                          <p className="text-[10px] text-amber-200">يطلب الصعود للمايك</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleApproveHandRequest(req)}
                          className="px-3 py-1.5 rounded-full bg-emerald-500 hover:brightness-110 text-slate-950 text-[11px] font-bold cursor-pointer"
                        >
                          موافقة
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRejectHandRequest(req.uid)}
                          className="px-2.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-rose-500/25 text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          رفض
                        </button>
                      </div>
                    </div>
                  ))
                )
              ) : bannedUids.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-8">قائمة الحظر فارغة.</p>
              ) : (
                bannedUids.map((uid) => (
                  <div
                    key={uid}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]"
                  >
                    <span className="text-xs font-mono text-slate-300 truncate">{uid}</span>
                    <button
                      type="button"
                      onClick={() => void handleUnban(uid)}
                      className="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-semibold cursor-pointer"
                    >
                      فك الحظر
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Room Info, Wallpaper, Theme, Lock/VIP & Mic Mode Drawer (Room Owner ONLY) */}
      {themeOpen && isHost && (
        <div className="fixed inset-0 z-[65] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSaveNotice}
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#131026] border border-white/15 p-5 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold font-display text-white">إعدادات الغرفة ومعلوماتها (للمالك فقط)</h2>
              <button
                type="button"
                onClick={() => setThemeOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="room-title-edit" className="text-xs font-semibold text-slate-300 block">
                اسم / عنوان الغرفة
              </label>
              <input
                id="room-title-edit"
                type="text"
                maxLength={80}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                placeholder="عنوان الغرفة الصوتية"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/10 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            {/* Free Mic vs Raise Hand — Clear 2-Button Selector */}
            <div className="p-3 rounded-2xl bg-black/30 border border-white/10 space-y-2">
              <span className="text-xs font-bold text-white block">نظام الصعود إلى المايك</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07090F] border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setAllowFreeMicDraft(true)}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                    allowFreeMicDraft
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/45'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>صعود مباشر</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAllowFreeMicDraft(false)}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                    !allowFreeMicDraft
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>برفع اليد</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                {allowFreeMicDraft
                  ? 'أي مستمع يصعد مباشرة لأي مقعد مفتوح بدون انتظار.'
                  : 'يجب على المستمع رفع يده، وستظهر لك أيقونة يد ذهبية على جانب الشاشة للموافقة.'}
              </p>
            </div>

            {/* Guest Access Setting (Allow / Block unauthenticated visitors) */}
            <div className="space-y-2 p-3.5 rounded-2xl bg-black/30 border border-white/10">
              <label className="text-xs font-semibold text-white block">دخول الزوار غير المسجلين</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10">
                <button
                  type="button"
                  onClick={() => setAllowGuestsDraft(true)}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                    allowGuestsDraft
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/45'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>السماح للزوار</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAllowGuestsDraft(false)}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors ${
                    !allowGuestsDraft
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-400/45'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>منع الزوار</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                {allowGuestsDraft
                  ? 'يستطيع الزوار دخول الغرفة والاستماع فقط دون مايك أو دردشة حتى يسجلوا الدخول.'
                  : 'تُغلق الغرفة أمام الزوار غير المسجلين ويُطلب منهم تسجيل الدخول قبل الدخول أو الاستماع.'}
              </p>
            </div>

            {/* Wallpaper Image Controls (Host & Room Admins) */}
            <div className="space-y-2.5 p-3.5 rounded-2xl bg-black/30 border border-white/10">
              <label className="text-xs font-semibold text-white block">صورة خلفية الغرفة (متاحة للمضيف والمشرفين)</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={wallpaperBusy}
                  onClick={() => void handleApplyHostWallpaper()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F59E0B]/18 border border-[#F59E0B]/40 text-[#FCD34D] text-xs font-semibold hover:bg-[#F59E0B]/25 cursor-pointer disabled:opacity-50"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>نفس خلفية صاحب الغرفة</span>
                </button>
                <button
                  type="button"
                  disabled={wallpaperBusy}
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] border border-white/15 text-white text-xs font-semibold hover:bg-white/[0.14] cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{wallpaperBusy ? 'جاري التحديث...' : 'رفع صورة خلفية'}</span>
                </button>
                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => void handleUploadWallpaper(e.target.files?.[0])}
                />
              </div>
              {wallpaperMsg && (
                <p className="text-[11px] text-emerald-300">{wallpaperMsg}</p>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 block">لون وثيم الغرفة</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {ROOM_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void handleSelectTheme(t.id)}
                    className={`p-2.5 rounded-2xl border text-right cursor-pointer transition-all ${
                      (liveRoom.themeId || 'royal_violet') === t.id
                        ? 'border-white/70 bg-white/[0.08]'
                        : 'border-white/10 bg-black/30 hover:border-white/25'
                    }`}
                  >
                    <div className={`h-8 rounded-xl bg-gradient-to-l ${t.swatchClass} mb-1.5`} />
                    <p className="text-xs font-bold text-white truncate">{t.name}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Room Privacy: PIN Lock & VIP-Only */}
            <div className="space-y-3 p-3.5 rounded-2xl bg-black/30 border border-white/10">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
                  <KeyRound className="w-4 h-4 text-[#FCD34D]" />
                  <span>قفل الغرفة برمز سري</span>
                </span>
                <input
                  type="checkbox"
                  checked={lockDraft}
                  onChange={(e) => setLockDraft(e.target.checked)}
                  className="w-4 h-4 accent-[#F59E0B]"
                />
              </label>
              {lockDraft && (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="أدخل رمز من 4 إلى 6 أرقام"
                  className="w-full px-3.5 py-2 rounded-xl bg-black/45 border border-white/15 text-sm font-mono tracking-widest text-white placeholder:text-slate-500"
                />
              )}

              <div className="space-y-1.5 pt-1">
                <label htmlFor="room-vip-gate" className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  <span>صلاحية الدخول حسب اشتراك VIP</span>
                </label>
                <select
                  id="room-vip-gate"
                  value={vipDraft}
                  onChange={(e) => setVipDraft(e.target.value as VipTier)}
                  className="w-full px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-xs text-white"
                >
                  <option value="none">عامة للجميع</option>
                  <option value="knight">خاصة بمشتركي الفارس فأعلى</option>
                  <option value="prince">خاصة بمشتركي الأمير فأعلى</option>
                  <option value="king">خاصة بمشتركي الملك فأعلى</option>
                  <option value="emperor">خاصة بمشتركي الإمبراطور فقط</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="room-notice" className="text-xs font-semibold text-slate-300 block">
                إعلان الغرفة المثبت
              </label>
              <input
                id="room-notice"
                type="text"
                maxLength={200}
                value={noticeDraft}
                onChange={(e) => setNoticeDraft(e.target.value)}
                placeholder="مثال: أهلاً بالجميع — يرجى الالتزام بالآداب العامة."
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/10 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setThemeOpen(false)}
                className="px-4 py-2 text-sm text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className={`px-5 py-2 rounded-full text-sm font-bold cursor-pointer ${theme.hostPillClass}`}
              >
                حفظ الإعدادات
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Host Exit / Close Room Confirmation Modal */}
      {exitPromptOpen && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#131026] border border-white/15 p-5 space-y-4 text-center">
            <Power className="w-8 h-8 text-[#FB7185] mx-auto" />
            <div className="space-y-1">
              <h3 className="text-base font-bold font-display text-white">مغادرة الغرفة</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                هل تريد مغادرة الغرفة مؤقتاً أم إغلاقها وإنهاء البث للجميع؟
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleCloseRoomForAll()}
                className="w-full py-2.5 rounded-full bg-gradient-to-l from-[#FB7185] to-[#E11D48] text-white text-sm font-bold cursor-pointer"
              >
                إغلاق الغرفة للجميع
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitPromptOpen(false);
                  void handleLeaveRoom();
                }}
                className="w-full py-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.16] text-white text-sm font-medium cursor-pointer"
              >
                مغادرة مؤقتة
              </button>
              <button
                type="button"
                onClick={() => setExitPromptOpen(false)}
                className="w-full py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal with preset reasons + custom details */}
      {reportOpen && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleReportSubmit}
            className="w-full sm:max-w-md bg-[#0F121B] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-[#F43F5E]" />
                <h2 className="text-base font-bold font-display text-white">إبلاغ عن الغرفة</h2>
              </div>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-400">اختر سبباً سريعاً:</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'محتوى مسيء أو تحرّش',
                  'سب وقذف',
                  'انتحال شخصية',
                  'إزعاج أو سبام',
                  'روابط مشبوهة',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setReportReason((prev) =>
                        prev.includes(preset) ? prev : prev ? `${preset} — ${prev}` : preset,
                      )
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                      reportReason.includes(preset)
                        ? 'bg-[#F43F5E]/25 border-[#F43F5E] text-[#FDA4AF]'
                        : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={3}
              maxLength={240}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="اكتب تفاصيل البلاغ ليصل مباشرة للإدارة..."
              className="w-full px-3 py-2.5 rounded-xl bg-black/35 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F43F5E]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-4 py-2 text-sm text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={!reportReason.trim()}
                className="px-5 py-2 rounded-full bg-[#F43F5E] hover:brightness-110 disabled:opacity-50 text-white text-sm font-bold cursor-pointer"
              >
                إرسال البلاغ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* In-Room Supporters Ranking Podium Modal */}
      {supportersOpen && (
        <div
          className="fixed inset-0 z-[125] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSupportersOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-3xl bg-[#11131B] border border-amber-400/25 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-white/[0.08] flex items-center justify-between bg-gradient-to-l from-amber-500/15 to-transparent">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#FCD34D]" />
                <div>
                  <h2 className="text-base font-bold font-display text-white">ترتيب داعمي الغرفة</h2>
                  <p className="text-[11px] text-amber-200/85 tabular-nums">
                    {supportersList.length} داعم · إجمالي الجلسة {formatCompactK(totalRoomSupport)} عملة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportersOpen(false)}
                aria-label="إغلاق"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {supportersList.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-10">
                  لم تُرسل هدايا بعد في هذه الجلسة. كن أول داعم!
                </p>
              ) : (
                <>
                  {/* Top 3 Podium */}
                  <div className="grid grid-cols-3 gap-2 items-end pt-2">
                    {[1, 0, 2].map((pos) => {
                      const s = supportersList[pos];
                      if (!s) return <div key={pos} />;
                      const isFirst = s.rank === 1;
                      const ringColor =
                        s.rank === 1
                          ? 'from-amber-400/25 to-yellow-300/10 border-amber-300/60'
                          : s.rank === 2
                            ? 'from-slate-300/20 to-slate-500/10 border-slate-300/45'
                            : 'from-orange-500/20 to-amber-800/10 border-orange-400/45';
                      return (
                        <button
                          key={s.uid}
                          type="button"
                          onClick={() => {
                            setSupportersOpen(false);
                            setSelectedProfile({
                              uid: s.uid,
                              displayName: s.name,
                              photoURL: s.avatar,
                              isHost: s.uid === liveRoom.hostId,
                              isSeated: normalizedSeats.some((st) => st.occupiedByUid === s.uid),
                            });
                          }}
                          className={`p-2.5 rounded-2xl border bg-gradient-to-b flex flex-col items-center text-center gap-1.5 cursor-pointer hover:brightness-110 ${ringColor} ${
                            isFirst ? 'pb-4' : ''
                          }`}
                        >
                          <span className="text-[10px] font-extrabold text-[#FDE68A]">
                            #{s.rank}
                          </span>
                          <FramedAvatar
                            src={s.avatar}
                            name={s.name}
                            frame={s.frame || 'none'}
                            size={isFirst ? 'md' : 'sm'}
                            showCrown={isFirst}
                          />
                          <p className="text-[11px] font-bold text-white truncate w-full">
                            {s.name}
                          </p>
                          <p className="text-[10px] font-mono font-bold text-[#FCD34D] tabular-nums">
                            {formatCompactK(s.coins)}
                          </p>
                          <span className="text-[9px] text-slate-300 tabular-nums">{s.pct}%</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Ranks #4+ */}
                  {supportersList.length > 3 && (
                    <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                      {supportersList.slice(3).map((s) => (
                        <button
                          key={s.uid}
                          type="button"
                          onClick={() => {
                            setSupportersOpen(false);
                            setSelectedProfile({
                              uid: s.uid,
                              displayName: s.name,
                              photoURL: s.avatar,
                              isHost: s.uid === liveRoom.hostId,
                              isSeated: normalizedSeats.some((st) => st.occupiedByUid === s.uid),
                            });
                          }}
                          className="w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-right cursor-pointer"
                        >
                          <span className="w-6 text-center text-xs font-bold text-slate-400 tabular-nums">
                            #{s.rank}
                          </span>
                          <FramedAvatar
                            src={s.avatar}
                            name={s.name}
                            frame={s.frame || 'none'}
                            size="xs"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate">{s.name}</p>
                            <div className="mt-1 h-1 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-l from-[#F59E0B] to-[#F43F5E]"
                                style={{ width: `${s.pct}%` }}
                              />
                            </div>
                          </div>
                          <div className="text-left shrink-0 tabular-nums">
                            <p className="text-xs font-mono font-bold text-[#FCD34D]">
                              {formatCompactK(s.coins)}
                            </p>
                            <p className="text-[10px] text-slate-400">{s.pct}%</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <RoomShareModal
        room={liveRoom}
        open={shareModalOpen}
        onClose={() => {
          setShareModalOpen(false);
          setRoomLinkCopied(false);
        }}
        friends={shareFriends}
        onShareToFriend={
          onShareRoomToFriend ? (f) => onShareRoomToFriend(liveRoom, f) : undefined
        }
        onShareToMoments={
          onShareRoomToMoments ? () => onShareRoomToMoments(liveRoom) : undefined
        }
      />

      {/* Trend Boost Confirmation Modal (shows live Admin price & duration before deducting) */}
      {trendConfirm && (() => {
        const myCoins = Number(userProfile?.coins ?? 0);
        const canAfford = myCoins >= trendConfirm.priceCoins;
        return (
          <div className="fixed inset-0 z-[140] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              dir="rtl"
              className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#1E1410] via-[#12131C] to-[#0B0D14] border border-orange-400/50 p-5 space-y-4 shadow-[0_24px_70px_rgba(249,115,22,0.28)]"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-400 flex items-center justify-center shadow-lg shadow-orange-500/35 shrink-0">
                  <Flame className="w-6 h-6 text-slate-950" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-white">تأكيد رفع الغرفة ترند</h3>
                  <p className="text-xs text-slate-300 truncate">{liveRoom.title}</p>
                </div>
              </div>

              <div className="rounded-2xl bg-black/40 border border-white/10 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">مدة التثبيت في الصدارة</span>
                  <span className="font-extrabold text-[#FDE68A] tabular-nums">
                    {trendConfirm.durationMinutes} دقيقة
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">السعر</span>
                  <span className="font-extrabold text-orange-300 tabular-nums">
                    {trendConfirm.priceCoins.toLocaleString('en-US')} عملة
                  </span>
                </div>
                <div className="h-px bg-white/10" />
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">رصيدك الحالي</span>
                  <span
                    className={`font-extrabold tabular-nums ${
                      canAfford ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {myCoins.toLocaleString('en-US')} عملة
                  </span>
                </div>
              </div>

              {!canAfford && (
                <p className="text-[11px] font-bold text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-xl px-3 py-2 text-center">
                  رصيدك غير كافٍ. اشحن العملات أولاً لرفع الغرفة ترند.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={boostingTrend || !canAfford}
                  onClick={async () => {
                    setBoostingTrend(true);
                    try {
                      const { data } = await supabase.auth.getSession();
                      const token = data.session?.access_token;
                      if (!token) return;
                      const res = await fetch('/api/boost-room', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                        body: JSON.stringify({ mode: 'buy', roomId: room.id }),
                      });
                      const json = (await res.json()) as {
                        boosted?: boolean;
                        durationMinutes?: number;
                        error?: string;
                      };
                      if (!res.ok || !json.boosted) {
                        setMicHint(json.error || 'تعذر رفع الغرفة ترند.');
                      } else {
                        setMicHint(
                          `🔥 تم رفع غرفتك ترند لمدة ${json.durationMinutes || trendConfirm.durationMinutes} دقيقة!`,
                        );
                      }
                      setTrendConfirm(null);
                    } catch {
                      setMicHint('تعذر الاتصال بالخادم.');
                    } finally {
                      setBoostingTrend(false);
                    }
                  }}
                  className="py-2.5 rounded-xl bg-gradient-to-l from-orange-500 to-amber-400 hover:brightness-110 disabled:opacity-50 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  {boostingTrend ? 'جاري الرفع...' : 'موافق، ارفع ترند'}
                </button>
                <button
                  type="button"
                  disabled={boostingTrend}
                  onClick={() => setTrendConfirm(null)}
                  className="py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Guest Blocked Gate (when host disables allowGuests) */}
      {!userProfile && liveRoom.allowGuests === false && (
        <div className="fixed inset-0 z-[150] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#1B1325] via-[#10121C] to-[#0B0D14] border border-rose-400/45 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-white">الغرفة للأعضاء المسجلين فقط</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                منع مضيف الغرفة دخول الزوار غير المسجلين. سجّل الدخول الآن للدخول والاستماع والمشاركة!
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onRequireAuth}
                className="py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                سجّل الدخول
              </button>
              <button
                type="button"
                onClick={() => onClose()}
                className="py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white text-xs font-bold cursor-pointer"
              >
                خروج
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Member Public Profile + Full Host/Mod Controls Modal */}
      {selectedProfile && (
        <PublicProfileModal
          target={selectedProfile}
          myUid={userProfile?.uid}
          giftCatalog={giftCatalog}
          isFollowing={followedUids.has(selectedProfile.uid)}
          onClose={() => setSelectedProfile(null)}
          onToggleFollow={onToggleFollow}
          onDirectCall={onDirectCall}
          onReportUser={(uid, name) => {
            setSelectedProfile(null);
            void onSubmitReport('user', uid, name, 'إبلاغ من داخل الغرفة الصوتية');
          }}
          roomMod={{
            canModerate: canModerateTarget(selectedProfile.uid),
            canAssignModerator: isHost,
            isPeerMutedLocally: Boolean(mutedPeers[selectedProfile.uid]),
            onToggleLocalMute:
              selectedProfile.isSeated && !room.isDemo
                ? () => togglePeerLocalMute(selectedProfile.uid)
                : undefined,
            onForceMute: (uid, next) => void handleForceMuteUser(uid, next),
            onRemoveFromSeat: (uid) => void handleRemoveFromSeat(uid),
            onToggleModerator: (uid, next) => void handleToggleModerator(uid, next),
            onKickBan: (uid, name) => void handleKickBan(uid, name),
            onSendQuickGift: () => setGiftOpen(true),
          }}
        />
      )}
    </div>
  );
}
