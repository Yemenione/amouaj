import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  AtSign,
  Check,
  Coins,
  Copy,
  Crown,
  Diamond,
  Eye,
  Flag,
  Gift,
  Heart,
  ImagePlus,
  MessageCircle,
  Mic,
  MicOff,
  Power,
  Reply,
  RotateCcw,
  Send,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { GIFT_EARNING_RATE, VIP_LABELS, VIP_TIERS } from '../data/catalog';
import {
  MicMeterHandle,
  playGiftChime,
  playRoomEffect,
  startMicLevelMonitor,
} from '../lib/audioEngine';
import {
  calcGiftEarning,
  copyToClipboard,
  deriveUsername,
  extractMentions,
  formatHandle,
  splitTextByMentions,
} from '../lib/chatUtils';
import { db, handleFirestoreError, safeId } from '../lib/firebase';
import { compressImageFile } from '../lib/imageUpload';
import { useVisualViewportLock } from '../lib/useVisualViewport';
import {
  GiftRecipient,
  GiftSendOptions,
  LiveRoom,
  OperationType,
  RoomMessage,
  UserProfile,
  VirtualGift,
} from '../types';
import { GiftIcon } from './GiftIcon';
import { MediaImage } from './MediaImage';
import { FramedAvatar } from './FramedAvatar';
import { ProfileModalTarget, PublicProfileModal } from './PublicProfileModal';

interface LiveRoomStageProps {
  room: LiveRoom;
  giftCatalog: VirtualGift[];
  userProfile: UserProfile | null;
  followedUids: Set<string>;
  onToggleFollow: (targetUid: string) => void;
  onDirectCall?: (target: ProfileModalTarget) => void;
  onClose: () => void;
  onRequireAuth: () => void;
  onSendGift: (
    room: LiveRoom,
    gift: VirtualGift,
    pkTarget: 'host' | 'opponent',
    options?: GiftSendOptions,
  ) => Promise<boolean>;
  onLikeRoom: (room: LiveRoom) => Promise<void>;
  onSubmitReport: (targetType: 'room' | 'moment' | 'user', targetId: string, targetTitle: string, reason: string) => Promise<void>;
}

interface FloatingGift {
  id: string;
  gift: VirtualGift;
  senderName: string;
  recipientLabel: string;
  quantity: number;
}

export function LiveRoomStage({
  room,
  giftCatalog,
  userProfile,
  followedUids,
  onToggleFollow,
  onDirectCall,
  onClose,
  onRequireAuth,
  onSendGift,
  onLikeRoom,
  onSubmitReport,
}: LiveRoomStageProps) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [pendingMessages, setPendingMessages] = useState<RoomMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(!room.isDemo);
  const [chatError, setChatError] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState('');
  const [giftQuantity, setGiftQuantity] = useState<1 | 5 | 10>(1);
  const [pkTarget, setPkTarget] = useState<'host' | 'opponent'>('host');
  const [floatingGifts, setFloatingGifts] = useState<FloatingGift[]>([]);
  const [entranceBanner, setEntranceBanner] = useState<string | null>(null);
  const [pkSecondsLeft, setPkSecondsLeft] = useState(180);
  const [pkEnded, setPkEnded] = useState(false);
  const [coverUrl, setCoverUrl] = useState(room.coverUrl);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const [sendingGift, setSendingGift] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<ProfileModalTarget | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [closingRoom, setClosingRoom] = useState(false);
  const [roomClosedNotice, setRoomClosedNotice] = useState(false);
  const [replyTarget, setReplyTarget] = useState<RoomMessage | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const micHandleRef = useRef<MicMeterHandle | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  const initialChatScrolledRef = useRef(false);
  const viewport = useVisualViewportLock();
  const following = followedUids.has(room.hostId);
  const myHandle = useMemo(
    () =>
      userProfile
        ? formatHandle(userProfile.username, userProfile.displayName, userProfile.uid)
        : '',
    [userProfile],
  );
  const myHandleBare = myHandle ? myHandle.slice(1).toLowerCase() : '';

  useEffect(() => {
    if (userProfile && userProfile.vipTier !== 'none') {
      const tier = VIP_TIERS.find((t) => t.id === userProfile.vipTier);
      if (tier) {
        setEntranceBanner(`${userProfile.displayName} وصل عبر ${tier.vehicleName}`);
        const timer = window.setTimeout(() => setEntranceBanner(null), 4000);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [room.id, userProfile]);

  useEffect(() => {
    setCoverUrl(room.coverUrl);
  }, [room.coverUrl]);

  useEffect(() => {
    if (room.isDemo) return undefined;
    const unsub = onSnapshot(doc(db, 'liveRooms', room.id), (snap) => {
      if (!snap.exists()) {
        setRoomClosedNotice(true);
        return;
      }
      const data = snap.data() as LiveRoom;
      if (data.coverUrl) setCoverUrl(data.coverUrl);
      if (data.isLive === false) {
        setRoomClosedNotice(true);
      }
    });
    return unsub;
  }, [room.id, room.isDemo]);

  const isHost = Boolean(userProfile && userProfile.uid === room.hostId);
  const isModerator = Boolean(userProfile && (room.moderatorUids || []).includes(userProfile.uid));
  const canManageCover = isHost || isModerator;

  useEffect(() => {
    if (!room.isPk || pkEnded) return undefined;
    const interval = window.setInterval(() => {
      setPkSecondsLeft((prev) => {
        if (prev <= 1) {
          setPkEnded(true);
          playRoomEffect('pkWin', 0.65);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [room.isPk, pkEnded]);

  useEffect(() => {
    initialChatScrolledRef.current = false;
    prevMsgCountRef.current = 0;
    setPendingMessages([]);
    setUnreadCount(0);
    setChatError('');

    if (room.isDemo) {
      setChatLoading(false);
      setMessages([
        {
          id: 'seed-1',
          roomId: room.id,
          senderId: 'demo-a',
          senderName: 'أحمد العلي',
          senderVip: 'prince',
          type: 'chat',
          text: 'أهلاً بالجميع! بث رائع والصوت صافي جداً.',
        },
        {
          id: 'seed-2',
          roomId: room.id,
          senderId: 'demo-b',
          senderName: 'نورة الحربي',
          senderVip: 'king',
          type: 'gift',
          text: 'أرسلت تاج ملكي لدعم المضيف',
          giftName: 'تاج ملكي',
          giftCoins: 1000,
        },
      ]);
      return undefined;
    }

    setChatLoading(true);
    const msgPath = `liveRooms/${room.id}/messages`;
    const q = query(collection(db, msgPath), orderBy('createdAt', 'desc'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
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
        setMessages(list);
        setChatLoading(false);
        setChatError('');
        const serverIds = new Set(list.map((d) => d.id));
        setPendingMessages((prev) =>
          prev.some((p) => serverIds.has(p.id))
            ? prev.filter((p) => !serverIds.has(p.id))
            : prev,
        );
      },
      (error) => {
        setChatLoading(false);
        setChatError('تعذر مزامنة الدردشة مؤقتاً.');
        handleFirestoreError(error, OperationType.LIST, msgPath);
      },
    );
    return unsubscribe;
  }, [room.id, room.isDemo]);

  const displayedMessages = useMemo(() => {
    if (pendingMessages.length === 0) return messages;
    const serverIds = new Set(messages.map((m) => m.id));
    return [...messages, ...pendingMessages.filter((p) => !serverIds.has(p.id))];
  }, [messages, pendingMessages]);

  const scrollChatToBottom = (force = false) => {
    const el = chatScrollRef.current;
    if (!el) return;
    if (!force && !isNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setUnreadCount(0);
  };

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    isNearBottomRef.current = nearBottom;
    if (nearBottom && unreadCount > 0) setUnreadCount(0);
  };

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
      window.requestAnimationFrame(() => scrollChatToBottom(sentByMe));
    } else {
      setUnreadCount((prev) => prev + added);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedMessages.length]);

  useEffect(() => {
    if (viewport.height && isNearBottomRef.current) {
      window.requestAnimationFrame(() => scrollChatToBottom(true));
    }
  }, [viewport.height]);

  const mentionCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: { uid: string; name: string; username: string }[] = [];
    const pushCandidate = (uid: string, name: string, username?: string) => {
      if (!uid || uid === userProfile?.uid || seen.has(uid)) return;
      seen.add(uid);
      list.push({
        uid,
        name: name || 'عضو',
        username: username || deriveUsername(name, uid),
      });
    };
    pushCandidate(room.hostId, room.hostName);
    if (room.isPk && room.pkOpponentName) {
      pushCandidate(`pk-opponent-${room.id}`, room.pkOpponentName);
    }
    for (let i = displayedMessages.length - 1; i >= 0; i -= 1) {
      const m = displayedMessages[i];
      if (m.type === 'chat' || m.type === 'gift') {
        pushCandidate(m.senderId, m.senderName, m.senderUsername);
      }
      if (list.length >= 12) break;
    }
    return list;
  }, [displayedMessages, room.hostId, room.hostName, room.id, room.isPk, room.pkOpponentName, userProfile?.uid]);

  const insertMention = (username: string) => {
    const clean = username.replace(/^@+/, '');
    if (!clean) return;
    setChatInput((prev) => {
      const replaced = prev.replace(/@[a-zA-Z0-9_\u0600-\u06FF]*$/, `@${clean} `);
      if (replaced !== prev) return replaced;
      const spacer = prev && !prev.endsWith(' ') ? ' ' : '';
      return `${prev}${spacer}@${clean} `.slice(0, 300);
    });
    setMentionOpen(false);
    window.requestAnimationFrame(() => {
      chatInputRef.current?.focus({ preventScroll: true });
    });
  };

  const handleCopyMessage = async (msg: RoomMessage) => {
    const ok = await copyToClipboard(msg.text || '');
    if (!ok) return;
    setCopiedMsgId(msg.id);
    window.setTimeout(() => {
      setCopiedMsgId((prev) => (prev === msg.id ? null : prev));
    }, 1800);
  };

  const handleStartReply = (msg: RoomMessage) => {
    setReplyTarget(msg);
    setMentionOpen(false);
    window.requestAnimationFrame(() => {
      chatInputRef.current?.focus({ preventScroll: true });
    });
  };

  const jumpToMessage = (messageId: string) => {
    const container = chatScrollRef.current;
    if (!container) return;
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(messageId)
        : messageId;
    const node = container.querySelector<HTMLElement>(`[data-msg-id="${escaped}"]`);
    if (!node) return;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === messageId ? null : prev));
    }, 1600);
  };

  useEffect(() => {
    return () => {
      micHandleRef.current?.stop();
    };
  }, []);

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canManageCover) return;
    setUploadingCover(true);
    setMediaError('');
    try {
      const dataUrl = await compressImageFile(file, { maxSide: 1200, maxBytes: 240_000 });
      setCoverUrl(dataUrl);
      if (!room.isDemo) {
        await updateDoc(doc(db, 'liveRooms', room.id), { coverUrl: dataUrl });
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'تعذر رفع صورة الخلفية.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCloseRoomForAll = async () => {
    if (!isHost || closingRoom) return;
    setClosingRoom(true);
    try {
      if (!room.isDemo) {
        await updateDoc(doc(db, 'liveRooms', room.id), {
          isLive: false,
          activeMembers: [],
        });
      }
      onClose();
    } catch {
      setMediaError('تعذر إغلاق الغرفة الآن، حاول مجدداً.');
    } finally {
      setClosingRoom(false);
    }
  };

  const toggleMic = async () => {
    if (micActive) {
      micHandleRef.current?.stop();
      micHandleRef.current = null;
      setMicActive(false);
      setMicLevel(0);
      return;
    }
    try {
      const handle = await startMicLevelMonitor((lvl) => setMicLevel(lvl));
      micHandleRef.current = handle;
      setMicActive(true);
      setMediaError('');
    } catch {
      setMediaError('تعذر الوصول إلى الميكروفون، يرجى التأكد من منح الإذن في المتصفح.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sendingChat) return;
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    const currentReply = replyTarget;
    const mentions = extractMentions(text);
    const senderUsername = userProfile.username || deriveUsername(userProfile.displayName, userProfile.uid);

    setSendingChat(true);
    setChatError('');
    setChatInput('');
    setReplyTarget(null);
    setMentionOpen(false);

    const msgId = safeId('msg');
    const newMessage: RoomMessage = {
      id: msgId,
      roomId: room.id,
      senderId: userProfile.uid,
      senderName: userProfile.displayName,
      senderUsername,
      senderVip: userProfile.vipTier,
      senderFrame: userProfile.avatarFrame || 'none',
      type: 'chat',
      text: text.slice(0, 300),
      ...(currentReply
        ? {
            replyToId: currentReply.id,
            replyToSenderName: currentReply.senderName,
            replyToText: (currentReply.text || '').slice(0, 120),
          }
        : {}),
      ...(mentions.length > 0 ? { mentions } : {}),
    };

    if (room.isDemo) {
      setMessages((prev) => [...prev, newMessage]);
      setSendingChat(false);
      return;
    }

    setPendingMessages((prev) => [...prev, newMessage]);
    const msgPath = `liveRooms/${room.id}/messages`;
    try {
      await setDoc(doc(db, msgPath, msgId), {
        ...newMessage,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      setPendingMessages((prev) => prev.filter((p) => p.id !== msgId));
      setChatInput(text);
      if (currentReply) setReplyTarget(currentReply);
      setChatError('تعذر إرسال الرسالة، حاول مجدداً.');
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    } finally {
      setSendingChat(false);
    }
  };

  const activeGifts = useMemo(
    () => giftCatalog.filter((g) => g.active !== false),
    [giftCatalog],
  );

  useEffect(() => {
    if (!selectedGiftId && activeGifts.length > 0) {
      setSelectedGiftId(activeGifts[0].id);
    }
  }, [activeGifts, selectedGiftId]);

  const selectedGift = useMemo(
    () => activeGifts.find((g) => g.id === selectedGiftId) || activeGifts[0] || null,
    [activeGifts, selectedGiftId],
  );

  const selectedRecipient: GiftRecipient = useMemo(
    () =>
      room.isPk && pkTarget === 'opponent'
        ? { uid: `pk-opponent-${room.id}`, name: room.pkOpponentName || 'المنافس' }
        : { uid: room.hostId, name: room.hostName || 'المضيف' },
    [room.isPk, pkTarget, room.id, room.pkOpponentName, room.hostId, room.hostName],
  );

  const totalGiftCoins = selectedGift ? selectedGift.coins * giftQuantity : 0;
  const canAffordGift = !userProfile || userProfile.coins >= totalGiftCoins;

  const handleGiftClick = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (!selectedGift || sendingGift || !canAffordGift) return;
    const qty = giftQuantity;
    const targetLabel = selectedRecipient.name;
    const totalCoins = selectedGift.coins * qty;

    setSendingGift(true);
    try {
      const ok = await onSendGift(room, selectedGift, pkTarget, {
        quantity: qty,
        recipients: [selectedRecipient],
      });
      if (ok) {
        playGiftChime(totalCoins, 0.7);
        const animId = safeId('fg');
        setFloatingGifts((prev) => [
          ...prev.slice(-3),
          {
            id: animId,
            gift: selectedGift,
            senderName: userProfile.displayName,
            recipientLabel: targetLabel,
            quantity: qty,
          },
        ]);
        window.setTimeout(() => {
          setFloatingGifts((prev) => prev.filter((item) => item.id !== animId));
        }, 3000);

        const qtyText = qty > 1 ? `×${qty} ` : '';
        const msgId = safeId('giftmsg');
        const giftMessage: RoomMessage = {
          id: msgId,
          roomId: room.id,
          senderId: userProfile.uid,
          senderName: userProfile.displayName,
          senderVip: userProfile.vipTier,
          type: 'gift',
          text: `أرسل ${qtyText}${selectedGift.name} إلى ${targetLabel}`,
          giftName: selectedGift.name,
          giftCoins: totalCoins,
        };
        if (room.isDemo) {
          setMessages((prev) => [...prev, giftMessage]);
        } else {
          const msgPath = `liveRooms/${room.id}/messages`;
          await setDoc(doc(db, msgPath, msgId), {
            ...giftMessage,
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
    await onSubmitReport('room', room.id, room.title, reportReason.trim());
    setReportReason('');
    setReportOpen(false);
  };

  const totalPk = Math.max(1, room.pkHostScore + room.pkOpponentScore);
  const hostPct = Math.round((room.pkHostScore / totalPk) * 100);
  const opponentPct = 100 - hostPct;
  const mins = Math.floor(pkSecondsLeft / 60);
  const secs = pkSecondsLeft % 60;
  const pkWinner =
    room.pkHostScore >= room.pkOpponentScore ? room.hostName : room.pkOpponentName || 'المنافس';

  return (
    <div
      style={
        viewport.height
          ? { height: `${viewport.height}px`, top: `${viewport.offsetTop}px`, bottom: 'auto' }
          : undefined
      }
      className="fixed inset-0 h-[100dvh] z-50 bg-[#08090E] flex flex-col overflow-hidden overscroll-none"
    >
      {/* Top stage bar (Royal Obsidian & Gold) */}
      <div className="h-14 md:h-16 px-3 md:px-6 border-b border-[#F59E0B]/20 flex items-center justify-between gap-4 bg-[#0B0D14]/95 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="العودة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer shrink-0"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setSelectedProfile({
                uid: room.hostId,
                displayName: room.hostName,
                photoURL: room.hostAvatar || room.coverUrl,
                isHost: true,
              })
            }
            className="flex items-center gap-2.5 min-w-0 text-right cursor-pointer"
          >
            <FramedAvatar
              src={room.hostAvatar || room.coverUrl}
              name={room.hostName}
              frame="gold"
              size="sm"
            />
            <div className="min-w-0">
              <h1 className="text-sm md:text-base font-bold font-display text-white truncate">
                {room.title}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="truncate">{room.hostName}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Eye className="w-3.5 h-3.5" />
                  {room.viewerCount.toLocaleString('en-US')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#FCD34D] tabular-nums">
                  <Diamond className="w-3.5 h-3.5" />
                  {room.diamondsEarned.toLocaleString('en-US')}
                </span>
              </div>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {userProfile?.uid !== room.hostId && (
            <button
              type="button"
              onClick={() => onToggleFollow(room.hostId)}
              className={`hidden sm:inline-flex items-center px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                following
                  ? 'bg-white/10 text-slate-200'
                  : 'bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D] hover:bg-[#F59E0B]/25'
              }`}
            >
              {following ? 'متابَع' : 'متابعة'}
            </button>
          )}
          <button
            type="button"
            onClick={toggleMic}
            aria-label={micActive ? 'كتم المايك' : 'تشغيل المايك'}
            className={`min-h-[38px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
              micActive
                ? 'border-[#F59E0B]/60 text-[#F59E0B] bg-[#F59E0B]/10'
                : 'border-white/10 text-slate-300 hover:bg-white/5'
            }`}
          >
            {micActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            {micActive && <span className="font-mono tabular-nums hidden md:inline">{micLevel}%</span>}
          </button>
          {canManageCover && (
            <>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleUploadCover}
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                aria-label="تغيير صورة الخلفية"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-white/10 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <ImagePlus className="w-4 h-4 text-[#FCD34D]" />
                <span>{uploadingCover ? 'جاري الرفع...' : 'تغيير الصورة'}</span>
              </button>
            </>
          )}
          {isHost && (
            <button
              type="button"
              disabled={closingRoom}
              onClick={() => void handleCloseRoomForAll()}
              aria-label="إغلاق الغرفة للجميع"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/15 text-xs font-semibold text-[#FDA4AF] hover:bg-[#F43F5E]/25 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Power className="w-4 h-4" />
              <span>إغلاق الغرفة</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            aria-label="إبلاغ"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <Flag className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onLikeRoom(room)}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-white/5 hover:bg-[#F43F5E]/20 text-xs font-medium text-white transition-colors cursor-pointer tabular-nums"
          >
            <Heart className="w-4 h-4 text-[#F43F5E]" />
            <span>{room.likesCount.toLocaleString('en-US')}</span>
          </button>
        </div>
      </div>

      {/* Main fixed split layout */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="relative bg-black flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {entranceBanner && (
            <div className="absolute top-16 right-4 z-30 animate-entrance-banner bg-gradient-to-l from-[#F59E0B]/95 to-[#D97706]/90 text-slate-950 px-4 py-2 rounded-xl flex items-center gap-2 shadow-lg">
              <Crown className="w-4 h-4 shrink-0" />
              <span className="text-xs md:text-sm font-bold whitespace-nowrap">{entranceBanner}</span>
            </div>
          )}

          {/* PK End Winner & Penalty Overlay */}
          {pkEnded && room.isPk && (
            <div className="absolute inset-0 z-30 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6">
              <div className="max-w-sm w-full rounded-2xl bg-[#11131B] border border-[#F59E0B]/50 p-6 text-center space-y-4">
                <Trophy className="w-10 h-10 text-[#F59E0B] mx-auto" />
                <div className="space-y-1">
                  <p className="text-xs text-[#F59E0B]">انتهت جولة PK</p>
                  <h2 className="text-xl font-bold font-display text-white">
                    الفائز: {pkWinner}
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed pt-1">
                    العقوبة المقترحة للطرف الآخر: أداء مقطع غنائي أو تحدٍ من اختيار الجمهور.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPkEnded(false);
                    setPkSecondsLeft(180);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>إعادة الجولة</span>
                </button>
              </div>
            </div>
          )}

          {/* Floating gift animations */}
          <div className="pointer-events-none absolute bottom-24 right-4 z-30 space-y-2">
            {floatingGifts.map((fg) => (
              <div
                key={fg.id}
                className="animate-float-gift inline-flex items-center gap-2.5 pl-4 pr-2.5 py-2 rounded-full bg-[#11131B]/90 border border-[#F59E0B]/40 backdrop-blur-md shadow-xl"
              >
                <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                  <GiftIcon iconKey={fg.gift.iconKey} className="w-5 h-5" color={fg.gift.accent} />
                </span>
                <div className="text-xs leading-tight">
                  <p className="font-bold text-white">
                    {fg.senderName}{' '}
                    <span className="font-normal text-white/70">إلى</span>{' '}
                    <span className="text-[#FCD34D]">{fg.recipientLabel}</span>
                  </p>
                  <p className="text-[11px] text-white/85">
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

          {room.isPk ? (
            <div className="flex-1 grid grid-cols-2 relative">
              <div className="relative overflow-hidden border-l border-white/10">
                <MediaImage
                  src={coverUrl}
                  alt={room.hostName}
                  fallbackTitle={room.hostName}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
                <div className="absolute bottom-4 right-4 text-right">
                  <p className="text-sm font-bold text-white">{room.hostName}</p>
                  <p className="text-xs text-[#FDA4AF] tabular-nums">
                    {room.pkHostScore.toLocaleString('en-US')} نقطة
                  </p>
                </div>
              </div>

              <div className="relative overflow-hidden">
                <MediaImage
                  src={room.pkOpponentAvatar || coverUrl}
                  alt={room.pkOpponentName || 'منافس'}
                  fallbackTitle={room.pkOpponentName || 'المنافس'}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
                <div className="absolute bottom-4 left-4 text-left">
                  <p className="text-sm font-bold text-white">{room.pkOpponentName || 'المنافس'}</p>
                  <p className="text-xs text-sky-300 tabular-nums">
                    {room.pkOpponentScore.toLocaleString('en-US')} نقطة
                  </p>
                </div>
              </div>

              <div className="absolute top-4 inset-x-4 z-20 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-white">
                  <span className="inline-flex items-center gap-1 bg-black/70 px-2.5 py-1 rounded-md tabular-nums">
                    <Swords className="w-3.5 h-3.5 text-[#F43F5E]" />
                    تحدي PK · {mins}:{secs.toString().padStart(2, '0')}
                  </span>
                  <span className="bg-black/70 px-2.5 py-1 rounded-md tabular-nums">
                    {hostPct}% مقابل {opponentPct}%
                  </span>
                </div>
                <div className="h-3 rounded-full overflow-hidden bg-sky-600/80 flex border border-white/20">
                  <div
                    className="h-full bg-[#F43F5E] transition-all duration-300"
                    style={{ width: `${hostPct}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 relative overflow-hidden">
              <MediaImage
                src={coverUrl}
                alt={room.title}
                fallbackTitle={room.hostName}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/25" />
            </div>
          )}

          {mediaError && (
            <div className="absolute top-16 inset-x-4 z-20 bg-[#11131B]/95 border border-white/10 rounded-lg px-4 py-2 text-xs text-slate-200">
              {mediaError}
            </div>
          )}

          <div className="px-4 py-3 bg-[#0D0F16] border-t border-white/[0.08] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
              <Coins className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span className="tabular-nums truncate">
                رصيدك: {userProfile ? userProfile.coins.toLocaleString('en-US') : '—'} عملة
              </span>
            </div>
            <button
              type="button"
              onClick={() => setGiftDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Gift className="w-4 h-4" />
              <span>إرسال هدية</span>
            </button>
          </div>

          {giftDrawerOpen && (
            <div
              className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-[2px] flex items-end lg:items-center justify-center p-0 lg:p-4"
              onClick={() => setGiftDrawerOpen(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full lg:max-w-lg rounded-t-3xl lg:rounded-3xl bg-[#11131B]/98 border border-white/15 p-4 sm:p-5 space-y-4 max-h-[85vh] flex flex-col overflow-hidden"
              >
                {/* Header + Wallet Balance */}
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <Gift className="w-5 h-5 text-[#FB7185]" />
                    <h2 className="text-sm sm:text-base font-bold text-white">إرسال هدية</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/40 border border-white/10 text-[11px] font-medium text-[#FCD34D] tabular-nums">
                      <Coins className="w-3.5 h-3.5" />
                      <span>{userProfile ? userProfile.coins.toLocaleString('en-US') : '—'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setGiftDrawerOpen(false)}
                      aria-label="إغلاق متجر الهدايا"
                      className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Recipient Picker */}
                <div className="space-y-1.5 shrink-0">
                  <span className="text-xs text-white/70 block">إرسال إلى:</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPkTarget('host')}
                      className={`relative flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                        !room.isPk || pkTarget === 'host'
                          ? 'bg-[#F43F5E]/20 border-[#F43F5E] text-white'
                          : 'bg-white/[0.05] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-[10px] font-bold shrink-0">
                        {room.hostAvatar || room.coverUrl ? (
                          <MediaImage
                            src={room.hostAvatar || room.coverUrl}
                            alt={room.hostName}
                            fallbackTitle={room.hostName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          room.hostName.slice(0, 1)
                        )}
                      </span>
                      <span className="truncate max-w-[120px]">{room.hostName}</span>
                      <Crown className="w-3 h-3 text-[#F59E0B] shrink-0" />
                      {(!room.isPk || pkTarget === 'host') && (
                        <Check className="w-3.5 h-3.5 text-[#FDA4AF] shrink-0" />
                      )}
                    </button>

                    {room.isPk && (
                      <button
                        type="button"
                        onClick={() => setPkTarget('opponent')}
                        className={`relative flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                          pkTarget === 'opponent'
                            ? 'bg-sky-500/20 border-sky-400 text-white'
                            : 'bg-white/[0.05] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-[10px] font-bold shrink-0">
                          {room.pkOpponentAvatar ? (
                            <MediaImage
                              src={room.pkOpponentAvatar}
                              alt={room.pkOpponentName || 'المنافس'}
                              fallbackTitle={room.pkOpponentName || 'المنافس'}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            (room.pkOpponentName || 'م').slice(0, 1)
                          )}
                        </span>
                        <span className="truncate max-w-[120px]">{room.pkOpponentName || 'المنافس'}</span>
                        <Swords className="w-3 h-3 text-sky-300 shrink-0" />
                        {pkTarget === 'opponent' && (
                          <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Selectable Gift Grid */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 overflow-y-auto min-h-0 py-0.5">
                  {activeGifts.map((gift) => {
                    const active = selectedGift?.id === gift.id;
                    return (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => setSelectedGiftId(gift.id)}
                        className={`flex flex-col items-center gap-1 p-2.5 rounded-2xl border transition-all cursor-pointer ${
                          active
                            ? 'bg-white/[0.12] border-[#F59E0B] shadow-[0_0_0_1px_rgba(245,158,11,0.35)]'
                            : 'bg-[#090A0F] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        <GiftIcon iconKey={gift.iconKey} className="w-7 h-7" color={gift.accent} />
                        <span className="text-xs font-medium text-white whitespace-nowrap">
                          {gift.name}
                        </span>
                        <span className="text-[11px] text-[#F59E0B] tabular-nums font-mono">
                          {gift.coins.toLocaleString('en-US')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 20% Earnings notice */}
                {selectedGift && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 flex items-center justify-between text-[11px] shrink-0">
                    <span className="text-emerald-200">
                      يربح المستلم 20% من قيمة الهدية فوراً
                    </span>
                    <span className="font-mono font-bold text-emerald-300 tabular-nums">
                      +{calcGiftEarning(totalGiftCoins, GIFT_EARNING_RATE).toLocaleString('en-US')} ماسة
                    </span>
                  </div>
                )}

                {/* Quantity Chips + Confirm Send */}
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
                    onClick={() => void handleGiftClick()}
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
        </div>

        {/* Permanently Fixed Live Chat Sidebar */}
        <aside className="relative flex flex-col bg-[#0F1118] border-t lg:border-t-0 lg:border-r border-white/[0.1] h-[260px] sm:h-[285px] shrink-0 lg:h-full lg:w-[390px] lg:shrink-0 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between shrink-0 bg-black/25">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#F59E0B]" />
              <h2 className="text-sm font-bold text-white">الدردشة المباشرة</h2>
            </div>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {displayedMessages.length} رسالة
            </span>
          </div>

          <div
            ref={chatScrollRef}
            onScroll={handleChatScroll}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-2.5"
          >
            {chatLoading ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 py-6">
                جاري تحميل رسائل البث...
              </div>
            ) : displayedMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 py-6 text-slate-400">
                <MessageCircle className="w-6 h-6 text-[#F59E0B]/60" />
                <p className="text-xs">كن أول من يعلق في هذا البث</p>
              </div>
            ) : (
              displayedMessages.map((msg) => {
                const isPending = pendingMessages.some((p) => p.id === msg.id);
                const isMsgHost = msg.senderId === room.hostId;
                const isHighlighted = highlightedMsgId === msg.id;
                const msgHandle = formatHandle(msg.senderUsername, msg.senderName, msg.senderId);
                const mentionsMe =
                  Boolean(myHandleBare) &&
                  (msg.mentions?.includes(myHandleBare) ||
                    msg.text.toLowerCase().includes(`@${myHandleBare}`));
                const segments = splitTextByMentions(msg.text || '');

                return (
                  <div
                    key={msg.id}
                    data-msg-id={msg.id}
                    className={`group flex items-start gap-2.5 px-3 py-2 rounded-2xl transition-all ${
                      isHighlighted
                        ? 'bg-[#F59E0B]/25 ring-1 ring-[#F59E0B]'
                        : msg.type === 'gift'
                          ? 'bg-[#F59E0B]/12 border border-[#F59E0B]/25'
                          : mentionsMe
                            ? 'bg-[#F59E0B]/14 border border-[#F59E0B]/40'
                            : 'bg-white/[0.05]'
                    } ${isPending ? 'opacity-70' : 'opacity-100'}`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProfile({
                          uid: msg.senderId,
                          displayName: msg.senderName,
                          username: msg.senderUsername,
                          vipTier: msg.senderVip,
                          avatarFrame: msg.senderFrame || 'none',
                          isHost: isMsgHost,
                        })
                      }
                      className="w-7 h-7 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-[11px] font-bold text-white shrink-0 cursor-pointer mt-0.5"
                    >
                      {msg.senderId === userProfile?.uid && userProfile.photoURL ? (
                        <MediaImage
                          src={userProfile.photoURL}
                          alt={msg.senderName}
                          fallbackTitle={msg.senderName}
                          className="w-full h-full object-cover"
                        />
                      ) : isMsgHost && room.hostAvatar ? (
                        <MediaImage
                          src={room.hostAvatar}
                          alt={msg.senderName}
                          fallbackTitle={msg.senderName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{(msg.senderName || 'ع').slice(0, 1)}</span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProfile({
                              uid: msg.senderId,
                              displayName: msg.senderName,
                              username: msg.senderUsername,
                              vipTier: msg.senderVip,
                              avatarFrame: msg.senderFrame || 'none',
                              isHost: isMsgHost,
                            })
                          }
                          className={`inline-flex items-center gap-1 font-semibold text-xs hover:underline cursor-pointer min-w-0 ${
                            msg.senderVip !== 'none' || isMsgHost ? 'text-[#FCD34D]' : 'text-slate-300'
                          }`}
                        >
                          {isMsgHost && <Crown className="w-3 h-3 shrink-0" />}
                          <span className="truncate">{msg.senderName}</span>
                          <span
                            dir="ltr"
                            className="text-[10px] font-normal text-white/40 truncate hidden sm:inline"
                          >
                            {msgHandle}
                          </span>
                          {msg.senderVip !== 'none' && (
                            <span className="text-[10px] text-white/55 shrink-0">
                              · {VIP_LABELS[msg.senderVip]}
                            </span>
                          )}
                        </button>

                        {isPending ? (
                          <span className="text-[10px] text-slate-400 shrink-0">جاري الإرسال...</span>
                        ) : (
                          <div className="flex items-center gap-0.5 shrink-0 opacity-75 sm:opacity-60 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => handleStartReply(msg)}
                              aria-label="رد على الرسالة"
                              title="رد"
                              className="p-1 rounded-md text-white/60 hover:text-[#FCD34D] hover:bg-white/10 cursor-pointer"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertMention(msgHandle.slice(1))}
                              aria-label="منشن المرسل"
                              title="منشن"
                              className="p-1 rounded-md text-white/60 hover:text-[#FCD34D] hover:bg-white/10 cursor-pointer"
                            >
                              <AtSign className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg)}
                              aria-label="نسخ الرسالة"
                              title={copiedMsgId === msg.id ? 'تم النسخ' : 'نسخ'}
                              className="p-1 rounded-md text-white/60 hover:text-emerald-300 hover:bg-white/10 cursor-pointer"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {msg.replyToId && (
                        <button
                          type="button"
                          onClick={() => jumpToMessage(msg.replyToId!)}
                          className="mt-1 mb-0.5 w-full text-right rounded-lg bg-black/30 border-r-2 border-[#F59E0B]/70 px-2 py-1 hover:bg-black/45 transition-colors cursor-pointer"
                        >
                          <p className="text-[10px] font-semibold text-[#FCD34D] truncate">
                            {msg.replyToSenderName || 'رسالة'}
                          </p>
                          <p className="text-[11px] text-white/65 truncate">
                            {msg.replyToText || ''}
                          </p>
                        </button>
                      )}

                      <p className="text-slate-100 text-[13px] leading-snug break-words mt-0.5">
                        {segments.map((seg, idx) =>
                          seg.isMention ? (
                            <span
                              key={`${msg.id}-seg-${idx}`}
                              dir="ltr"
                              className={`inline-block font-semibold px-1 rounded ${
                                seg.handle === myHandleBare
                                  ? 'bg-[#F59E0B]/25 text-[#FCD34D]'
                                  : 'text-sky-300'
                              }`}
                            >
                              {seg.text}
                            </span>
                          ) : (
                            <span key={`${msg.id}-seg-${idx}`}>{seg.text}</span>
                          ),
                        )}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => scrollChatToBottom(true)}
              className="absolute bottom-[74px] left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F59E0B] text-slate-950 text-[11px] font-bold shadow-lg cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
              <span>{unreadCount} رسالة جديدة</span>
            </button>
          )}

          {chatError && (
            <div className="px-3 py-1.5 bg-[#361624] border-t border-[#F43F5E]/35 flex items-center justify-between gap-2 text-[11px] text-[#FDA4AF] shrink-0">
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

          {replyTarget && (
            <div className="px-3 py-1.5 bg-white/[0.06] border-t border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 flex items-center gap-2">
                <Reply className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold text-[#FCD34D] truncate">
                    رد على {replyTarget.senderName}
                  </p>
                  <p className="text-[11px] text-white/70 truncate">{replyTarget.text}</p>
                </div>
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

          {mentionOpen && mentionCandidates.length > 0 && (
            <div className="px-2.5 py-2 bg-[#161924] border-t border-white/[0.08] flex items-center gap-1.5 overflow-x-auto shrink-0">
              {mentionCandidates.map((cand) => (
                <button
                  key={cand.uid}
                  type="button"
                  onClick={() => insertMention(cand.username)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-[#F59E0B]/20 border border-white/10 hover:border-[#F59E0B]/50 text-xs text-white whitespace-nowrap cursor-pointer shrink-0"
                >
                  <span className="font-medium">{cand.name}</span>
                  <span dir="ltr" className="text-[10px] text-[#FCD34D]">
                    @{cand.username}
                  </span>
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSendChat} className="p-2.5 border-t border-white/[0.08] flex items-center gap-2 shrink-0 bg-black/25">
            <div className="flex-1 flex items-center gap-1 rounded-full bg-[#090A0F] border border-white/10 focus-within:border-[#F43F5E] pr-3 pl-1.5 py-1">
              <input
                ref={chatInputRef}
                type="text"
                maxLength={300}
                value={chatInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setChatInput(val);
                  if (/(?:^|\s)@[a-zA-Z0-9_\u0600-\u06FF]*$/.test(val)) {
                    setMentionOpen(true);
                  } else if (mentionOpen && !val.includes('@')) {
                    setMentionOpen(false);
                  }
                }}
                placeholder={userProfile ? 'اكتب تعليقك في البث...' : 'سجّل الدخول للمشاركة في الدردشة'}
                className="flex-1 min-w-0 bg-transparent text-white placeholder:text-slate-500 text-sm py-1.5 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setMentionOpen((v) => !v)}
                aria-label="إدراج منشن"
                className={`p-1.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  mentionOpen
                    ? 'bg-[#F59E0B]/20 text-[#FCD34D]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <AtSign className="w-4 h-4" />
              </button>
            </div>
            <button
              type="submit"
              disabled={sendingChat}
              aria-label="إرسال"
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-white transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      </div>

      {/* Report Modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleReportSubmit}
            className="w-full max-w-md bg-[#11131B] border border-white/10 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold font-display text-white">إبلاغ عن البث</h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              rows={3}
              maxLength={240}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="وضح سبب البلاغ ليتم مراجعته في بوابة الإدارة..."
              className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/10 text-sm text-white placeholder:text-slate-500"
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
                className="px-4 py-2 rounded-lg bg-[#F43F5E] text-white text-sm font-semibold cursor-pointer"
              >
                إرسال البلاغ
              </button>
            </div>
          </form>
        </div>
      )}

      {roomClosedNotice && (
        <div className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl bg-[#11131B] border border-[#F43F5E]/40 p-6 text-center space-y-4">
            <Power className="w-9 h-9 text-[#FB7185] mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold font-display text-white">تم إغلاق الغرفة</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                أغلق المضيف هذه الغرفة أو غادر جميع الأعضاء، يمكنك العودة لاستكشاف الغرف النشطة الآن.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold cursor-pointer"
            >
              العودة إلى الرئيسية
            </button>
          </div>
        </div>
      )}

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
            void onSubmitReport('user', uid, name, 'إبلاغ من داخل غرفة البث');
          }}
        />
      )}
    </div>
  );
}
