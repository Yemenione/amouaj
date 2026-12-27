import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Clock,
  Copy,
  Crown,
  ImagePlus,
  Lock,
  MessageCircle,
  Phone,
  Reply,
  Search,
  Send,
  Shield,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  db,
  doc,
  getDoc,
  getDocs,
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
import { VIP_LABELS } from '../data/catalog';
import { copyToClipboard, formatHandle, getNumericId, pairThreadId } from '../lib/chatUtils';
import { compressImageFile } from '../lib/imageUpload';
import {
  DmMessage,
  DmPrivacy,
  DmThread,
  FriendRequest,
  OperationType,
  PresenceEntry,
  PresenceStatus,
  PublicProfile,
  UserProfile,
  VoiceCallDoc,
} from '../types';
import { CallsView } from './CallsView';
import { MediaImage } from './MediaImage';

export type FriendsSubTab = 'chats' | 'friends' | 'search' | 'calls';

interface FriendsChatViewProps {
  userProfile: UserProfile | null;
  allProfiles: PublicProfile[];
  friendRequests: FriendRequest[];
  dmThreads: DmThread[];
  onlineUsers: PresenceEntry[];
  callHistory: VoiceCallDoc[];
  myStatus: PresenceStatus;
  activeCallBusy: boolean;
  initialSubTab?: FriendsSubTab;
  initialDmPeer?: PublicProfile | null;
  onClearInitialDmPeer?: () => void;
  onRequireAuth: () => void;
  onUpdateDmPrivacy: (privacy: DmPrivacy) => Promise<void>;
  onSendFriendRequest: (target: PublicProfile) => Promise<void>;
  onRespondFriendRequest: (req: FriendRequest, accept: boolean) => Promise<void>;
  onRemoveFriend: (friendUid: string) => Promise<void>;
  onToggleAvailability: () => void;
  onStartCall: (peer: PresenceEntry) => void;
  onRefreshHistory: () => void;
}

export function FriendsChatView({
  userProfile,
  allProfiles,
  friendRequests,
  dmThreads,
  onlineUsers,
  callHistory,
  myStatus,
  activeCallBusy,
  initialSubTab = 'chats',
  initialDmPeer = null,
  onClearInitialDmPeer,
  onRequireAuth,
  onUpdateDmPrivacy,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  onToggleAvailability,
  onStartCall,
  onRefreshHistory,
}: FriendsChatViewProps) {
  const [subTab, setSubTab] = useState<FriendsSubTab>(initialSubTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPeer, setSelectedPeer] = useState<PublicProfile | null>(null);
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [msgInput, setMsgInput] = useState('');
  const [replyTarget, setReplyTarget] = useState<DmMessage | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [chatError, setChatError] = useState('');
  const [threadSearch, setThreadSearch] = useState('');
  const [peerLiveProfile, setPeerLiveProfile] = useState<PublicProfile | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialDmPeer) {
      setSelectedPeer(initialDmPeer);
      setSubTab('chats');
      onClearInitialDmPeer?.();
    }
  }, [initialDmPeer, onClearInitialDmPeer]);

  const myUid = userProfile?.uid || '';
  const myDmPrivacy: DmPrivacy = userProfile?.dmPrivacy || 'friends';

  const profilesByUid = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    allProfiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [allProfiles]);

  // Friend relationships derived from friendRequests
  const acceptedFriendUids = useMemo(() => {
    const set = new Set<string>();
    if (!myUid) return set;
    friendRequests.forEach((r) => {
      if (r.status === 'accepted') {
        if (r.fromUid === myUid) set.add(r.toUid);
        if (r.toUid === myUid) set.add(r.fromUid);
      }
    });
    return set;
  }, [friendRequests, myUid]);

  const incomingRequests = useMemo(
    () => friendRequests.filter((r) => r.toUid === myUid && r.status === 'pending'),
    [friendRequests, myUid],
  );

  const outgoingRequests = useMemo(
    () => friendRequests.filter((r) => r.fromUid === myUid && r.status === 'pending'),
    [friendRequests, myUid],
  );

  const pendingByUid = useMemo(() => {
    const map = new Map<string, { req: FriendRequest; dir: 'in' | 'out' }>();
    incomingRequests.forEach((r) => map.set(r.fromUid, { req: r, dir: 'in' }));
    outgoingRequests.forEach((r) => map.set(r.toUid, { req: r, dir: 'out' }));
    return map;
  }, [incomingRequests, outgoingRequests]);

  const acceptedFriends = useMemo(() => {
    const list: PublicProfile[] = [];
    acceptedFriendUids.forEach((uid) => {
      const fromCatalog = profilesByUid.get(uid);
      if (fromCatalog) {
        list.push(fromCatalog);
      } else {
        const req = friendRequests.find(
          (r) => r.status === 'accepted' && (r.fromUid === uid || r.toUid === uid),
        );
        if (req) {
          const isSender = req.fromUid === uid;
          list.push({
            uid,
            displayName: isSender ? req.fromName : req.toName,
            photoURL: (isSender ? req.fromAvatar : req.toAvatar) || '',
            vipTier: 'none',
            dmPrivacy: 'friends',
          });
        }
      }
    });
    return list;
  }, [acceptedFriendUids, profilesByUid, friendRequests]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '');
    return allProfiles
      .filter((p) => p.uid !== myUid)
      .filter((p) => {
        if (!q) return true;
        const name = (p.displayName || '').toLowerCase();
        const uname = (p.username || '').toLowerCase();
        return name.includes(q) || uname.includes(q);
      })
      .slice(0, 40);
  }, [allProfiles, myUid, searchQuery]);

  // Load selected peer's live public profile to check up-to-date dmPrivacy
  useEffect(() => {
    if (!selectedPeer?.uid) {
      setPeerLiveProfile(null);
      return undefined;
    }
    let active = true;
    void getDoc(doc(db, 'publicProfiles', selectedPeer.uid))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          setPeerLiveProfile(snap.data() as PublicProfile);
        } else {
          setPeerLiveProfile(selectedPeer);
        }
      })
      .catch(() => {
        if (active) setPeerLiveProfile(selectedPeer);
      });
    return () => {
      active = false;
    };
  }, [selectedPeer]);

  const activeThreadId = useMemo(
    () => (myUid && selectedPeer ? pairThreadId(myUid, selectedPeer.uid) : ''),
    [myUid, selectedPeer],
  );

  // Subscribe to DM thread messages
  useEffect(() => {
    if (!activeThreadId || !myUid) {
      setMessages([]);
      return undefined;
    }
    const path = `dmThreads/${activeThreadId}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DmMessage);
        setMessages(list);
        window.requestAnimationFrame(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
          }
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [activeThreadId, myUid]);

  const isSelectedFriend = Boolean(selectedPeer && acceptedFriendUids.has(selectedPeer.uid));
  const peerPrivacy: DmPrivacy = peerLiveProfile?.dmPrivacy || selectedPeer?.dmPrivacy || 'friends';
  const isOfficialThread = Boolean(
    selectedPeer?.uid === 'official_mawj' || activeThreadId?.startsWith('official_mawj__'),
  );
  const canMessageSelected = Boolean(
    userProfile && selectedPeer && !isOfficialThread && (isSelectedFriend || peerPrivacy === 'everyone'),
  );

  const ensureThreadAndSend = async (payload: { text?: string; imageUrl?: string }) => {
    if (!userProfile || !selectedPeer || !activeThreadId || !canMessageSelected) return;
    setSending(true);
    setChatError('');
    try {
      const threadRef = doc(db, 'dmThreads', activeThreadId);
      const threadSnap = await getDocs(
        query(collection(db, `dmThreads/${activeThreadId}/messages`), limit(1)),
      ).catch(() => null);
      const existingThread = dmThreads.find((t) => t.id === activeThreadId);
      const preview = payload.imageUrl ? '📷 صورة' : (payload.text || '').slice(0, 120);
      const participantUids = [userProfile.uid, selectedPeer.uid].sort();
      const participantMap = {
        [userProfile.uid]: {
          displayName: userProfile.displayName,
          photoURL: userProfile.photoURL || '',
          username: userProfile.username || '',
        },
        [selectedPeer.uid]: {
          displayName: peerLiveProfile?.displayName || selectedPeer.displayName,
          photoURL: peerLiveProfile?.photoURL || selectedPeer.photoURL || '',
          username: peerLiveProfile?.username || selectedPeer.username || '',
        },
      };

      if (!existingThread && (!threadSnap || threadSnap.empty)) {
        await setDoc(threadRef, {
          id: activeThreadId,
          participantUids,
          participantMap,
          lastMessage: preview,
          lastSenderId: userProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(threadRef, {
          participantMap,
          lastMessage: preview,
          lastSenderId: userProfile.uid,
          updatedAt: serverTimestamp(),
        }).catch(async () => {
          await setDoc(threadRef, {
            id: activeThreadId,
            participantUids,
            participantMap,
            lastMessage: preview,
            lastSenderId: userProfile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }

      const msgId = safeId('dm');
      const msgData: Record<string, unknown> = {
        id: msgId,
        threadId: activeThreadId,
        senderId: userProfile.uid,
        senderName: userProfile.displayName,
        text: (payload.text || '').slice(0, 500),
        ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
        ...(replyTarget
          ? {
              replyToId: replyTarget.id,
              replyToText: (replyTarget.text || (replyTarget.imageUrl ? 'صورة' : '')).slice(0, 120),
            }
          : {}),
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, `dmThreads/${activeThreadId}/messages`, msgId), msgData);
      setReplyTarget(null);
    } catch (err) {
      setChatError('تعذر إرسال الرسالة، تأكد من إعدادات خصوصية المستلم.');
      handleFirestoreError(err, OperationType.CREATE, `dmThreads/${activeThreadId}/messages`);
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = msgInput.trim();
    if (!text || sending) return;
    setMsgInput('');
    await ensureThreadAndSend({ text });
  };

  const handleSendPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canMessageSelected) return;
    setUploadingPhoto(true);
    setChatError('');
    try {
      const dataUrl = await compressImageFile(file, { maxSide: 960, maxBytes: 200_000 });
      await ensureThreadAndSend({ text: '', imageUrl: dataUrl });
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'تعذر إرسال الصورة.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCallPeer = (peer: PublicProfile) => {
    const online = onlineUsers.find((u) => u.uid === peer.uid);
    onStartCall(
      online || {
        uid: peer.uid,
        displayName: peer.displayName,
        photoURL: peer.photoURL || '',
        vipTier: peer.vipTier || 'none',
        status: 'online',
      },
    );
  };

  const handleOpenDmWith = (peer: PublicProfile) => {
    setSelectedPeer(peer);
    setSubTab('chats');
  };

  if (!userProfile) {
    return (
      <section className="max-w-xl mx-auto py-16 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#11131B] border border-[#F59E0B]/30 flex items-center justify-center text-[#F59E0B]">
          <Users className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold font-display text-white">الأصدقاء والدردشة الخاصة</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            سجّل الدخول للبحث عن الأعضاء، إضافة الأصدقاء، بدء دردشة خاصة آمنة (للأصدقاء فقط أو للجميع)، وإجراء مكالمات صوتية.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-6 py-3 min-h-[44px] rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold cursor-pointer"
        >
          تسجيل الدخول الآن
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Header + DM Privacy Switch */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl md:text-3xl font-bold font-display text-white">
            الأصدقاء والدردشة والمكالمات
          </h1>
          <p className="text-sm text-slate-400">
            ابحث عن الأشخاص، أضف أصدقاء، وتحدث برسائل خاصة وصور محمية بإعدادات الخصوصية.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span className="text-xs text-slate-400 inline-flex items-center gap-1">
            <Shield className="w-3.5 h-3.5 text-[#F59E0B]" />
            خصوصية رسائلي:
          </span>
          <div className="inline-flex p-1 rounded-xl bg-[#11131B] border border-white/10">
            <button
              type="button"
              onClick={() => void onUpdateDmPrivacy('friends')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                myDmPrivacy === 'friends'
                  ? 'bg-[#F59E0B] text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              الأصدقاء فقط
            </button>
            <button
              type="button"
              onClick={() => void onUpdateDmPrivacy('everyone')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                myDmPrivacy === 'everyone'
                  ? 'bg-[#F59E0B] text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              الجميع
            </button>
          </div>
        </div>
      </div>

      {/* Sub-navigation tabs (mobile-friendly full-width grid) */}
      <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 bg-[#11131B] rounded-2xl border border-white/[0.08] w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setSubTab('chats')}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
            subTab === 'chats'
              ? 'bg-gradient-to-l from-[#F43F5E] to-[#E11D48] text-white shadow-md shadow-[#F43F5E]/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>الدردشة</span>
          {dmThreads.length > 0 && (
            <span className="hidden sm:inline tabular-nums opacity-85">({dmThreads.length})</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('friends')}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
            subTab === 'friends'
              ? 'bg-gradient-to-l from-[#F43F5E] to-[#E11D48] text-white shadow-md shadow-[#F43F5E]/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span>الأصدقاء</span>
          {incomingRequests.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#F59E0B] text-slate-950 text-[10px] font-bold tabular-nums leading-none">
              {incomingRequests.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('search')}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
            subTab === 'search'
              ? 'bg-gradient-to-l from-[#F43F5E] to-[#E11D48] text-white shadow-md shadow-[#F43F5E]/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span>بحث</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('calls')}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-2.5 min-h-[42px] rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
            subTab === 'calls'
              ? 'bg-gradient-to-l from-[#F43F5E] to-[#E11D48] text-white shadow-md shadow-[#F43F5E]/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Phone className="w-3.5 h-3.5 shrink-0" />
          <span>المكالمات</span>
        </button>
      </div>

      {/* TAB 1: PRIVATE DM CHATS (single-pane mobile navigation) */}
      {subTab === 'chats' && (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4">
          {/* Threads list */}
          <aside
            className={`rounded-2xl bg-[#11131B] border border-white/[0.08] overflow-hidden flex-col h-[calc(100dvh-260px)] min-h-[420px] max-h-[620px] ${
              selectedPeer ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="p-3.5 border-b border-white/[0.08] space-y-2.5 bg-black/20">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">المحادثات</h2>
                <button
                  type="button"
                  onClick={() => setSubTab('search')}
                  className="text-xs font-semibold text-[#FCD34D] hover:underline cursor-pointer"
                >
                  + محادثة جديدة
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder="ابحث في محادثاتك..."
                  className="w-full pr-8 pl-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F59E0B]/60"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
              {dmThreads.length === 0 ? (
                <div className="p-8 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#F59E0B]/10 text-[#F59E0B] flex items-center justify-center mx-auto">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-white">لا توجد محادثات بعد</p>
                  <p className="text-xs text-slate-400">
                    ابحث عن صديق واضغط مراسلة لبدء أول محادثة.
                  </p>
                </div>
              ) : (
                dmThreads
                  .filter((thread) => {
                    const q = threadSearch.trim().toLowerCase();
                    if (!q) return true;
                    const otherUid = thread.participantUids.find((id) => id !== myUid) || '';
                    const info = thread.participantMap?.[otherUid];
                    const profile = profilesByUid.get(otherUid);
                    const name = (profile?.displayName || info?.displayName || '').toLowerCase();
                    return name.includes(q) || (thread.lastMessage || '').toLowerCase().includes(q);
                  })
                  .map((thread) => {
                    const otherUid = thread.participantUids.find((id) => id !== myUid) || '';
                    const info = thread.participantMap?.[otherUid];
                    const profile = profilesByUid.get(otherUid);
                    const name = profile?.displayName || info?.displayName || 'عضو';
                    const avatar = profile?.photoURL || info?.photoURL || '';
                    const isActive = selectedPeer?.uid === otherUid;
                    const isOnline = onlineUsers.some((u) => u.uid === otherUid);
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() =>
                          setSelectedPeer(
                            profile || {
                              uid: otherUid,
                              displayName: name,
                              photoURL: avatar,
                              username: info?.username,
                              vipTier: 'none',
                              dmPrivacy: 'friends',
                            },
                          )
                        }
                        className={`w-full flex items-center gap-3 px-4 py-3 text-right transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-gradient-to-l from-[#F59E0B]/18 to-transparent border-r-2 border-[#F59E0B]'
                            : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div className="w-11 h-11 rounded-full overflow-hidden bg-white/10 flex items-center justify-center border border-white/10">
                            {avatar ? (
                              <MediaImage src={avatar} alt={name} className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-sm font-bold text-white">{name.slice(0, 1)}</span>
                            )}
                          </div>
                          {isOnline && (
                            <span
                              aria-label="متصل الآن"
                              className="w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#11131B] absolute bottom-0 left-0"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-white truncate inline-flex items-center gap-1 max-w-full">
                            <span className="truncate">{name}</span>
                            {profile?.isVerified && (
                              <BadgeCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-label="حساب موثق" />
                            )}
                            {profile?.vipTier && profile.vipTier !== 'none' && (
                              <Crown className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                            )}
                          </p>
                          <p className="text-xs text-slate-400 truncate mt-0.5">
                            {thread.lastMessage || 'ابدأ المحادثة...'}
                          </p>
                        </div>
                      </button>
                    );
                  })
              )}
            </div>
          </aside>

          {/* Active Conversation */}
          <div
            className={`rounded-2xl bg-[#11131B] border border-white/[0.08] overflow-hidden flex-col h-[calc(100dvh-260px)] min-h-[420px] max-h-[620px] ${
              selectedPeer ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!selectedPeer ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
                <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#F59E0B]/20 to-[#F43F5E]/20 border border-white/10 flex items-center justify-center">
                  <MessageCircle className="w-8 h-8 text-[#F59E0B]" />
                </div>
                <p className="text-base font-bold text-white">اختر محادثة أو ابحث عن عضو</p>
                <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                  يمكنك مراسلة أصدقائك بحرية مع الصور والردود، أو إجراء مكالمة صوتية مباشرة بضغطة زر.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('search')}
                  className="mt-1 px-5 py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-xs font-bold cursor-pointer"
                >
                  البحث عن أشخاص الآن
                </button>
              </div>
            ) : (
              <>
                <div className="px-3.5 sm:px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2.5 bg-gradient-to-l from-black/40 to-black/20">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedPeer(null)}
                      aria-label="العودة للمحادثات"
                      className="lg:hidden w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-white/10 flex items-center justify-center border border-white/10">
                        {peerLiveProfile?.photoURL || selectedPeer.photoURL ? (
                          <MediaImage
                            src={peerLiveProfile?.photoURL || selectedPeer.photoURL || ''}
                            alt={selectedPeer.displayName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-sm font-bold text-white">
                            {selectedPeer.displayName.slice(0, 1)}
                          </span>
                        )}
                      </div>
                      {onlineUsers.some((u) => u.uid === selectedPeer.uid) && (
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#11131B] absolute bottom-0 left-0" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate inline-flex items-center gap-1 max-w-full">
                        <span className="truncate">
                          {peerLiveProfile?.displayName || selectedPeer.displayName}
                        </span>
                        {(peerLiveProfile?.isVerified || selectedPeer.isVerified) && (
                          <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" aria-label="حساب موثق" />
                        )}
                      </p>
                      <p className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
                        {isSelectedFriend ? (
                          <span className="text-emerald-300">صديق مقبول</span>
                        ) : peerPrivacy === 'everyone' ? (
                          <span className="text-sky-300">يستقبل الرسائل من الجميع</span>
                        ) : (
                          <span className="text-[#FCD34D] inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            للأصدقاء فقط
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedPeer.uid !== 'official_mawj' && (
                      <button
                        type="button"
                        onClick={() => handleCallPeer(peerLiveProfile || selectedPeer)}
                        aria-label="مكالمة صوتية"
                        className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
                  {isOfficialThread && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3.5 py-2 text-center text-[11px] font-bold text-[#FDE68A]">
                      رسائل وإشعارات رسمية موثقة من إدارة موج لايف
                    </div>
                  )}
                  {!canMessageSelected && !isOfficialThread && (
                    <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 p-4 text-center space-y-2.5">
                      <Lock className="w-5 h-5 text-[#FCD34D] mx-auto" />
                      <p className="text-xs text-slate-200 leading-relaxed">
                        هذا العضو يقتصر استقبال الرسائل على الأصدقاء فقط. أرسل طلب صداقة أولاً لتتمكن من الدردشة معه.
                      </p>
                      {(() => {
                        const pending = pendingByUid.get(selectedPeer.uid);
                        if (pending?.dir === 'in') {
                          return (
                            <button
                              type="button"
                              onClick={() => void onRespondFriendRequest(pending.req, true)}
                              className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                            >
                              قبول طلب الصداقة الآن
                            </button>
                          );
                        }
                        if (pending?.dir === 'out') {
                          return (
                            <span className="inline-flex items-center gap-1 text-xs text-[#FCD34D]">
                              <Clock className="w-3.5 h-3.5" />
                              تم إرسال طلب الصداقة — بانتظار القبول
                            </span>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={() => void onSendFriendRequest(peerLiveProfile || selectedPeer)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F59E0B] text-slate-950 text-xs font-bold cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>إرسال طلب صداقة</span>
                          </button>
                        );
                      })()}
                    </div>
                  )}

                  {messages.length === 0 && canMessageSelected && (
                    <p className="text-xs text-slate-500 text-center py-8">
                      ابدأ أول رسالة خاصة بينكما الآن.
                    </p>
                  )}

                  {messages.map((m) => {
                    const mine = m.senderId === myUid;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${mine ? 'items-start' : 'items-end'}`}
                      >
                        <div
                          className={`group max-w-[82%] rounded-2xl px-3.5 py-2 space-y-1.5 ${
                            mine
                              ? 'bg-[#F43F5E]/20 border border-[#F43F5E]/35 text-white'
                              : 'bg-white/[0.07] border border-white/10 text-slate-100'
                          }`}
                        >
                          {m.replyToText && (
                            <p className="text-[11px] text-white/60 border-r-2 border-[#F59E0B] pr-2 truncate">
                              {m.replyToText}
                            </p>
                          )}
                          {m.imageUrl && (
                            <MediaImage
                              src={m.imageUrl}
                              alt="صورة مرسلة"
                              className="rounded-xl max-h-60 object-cover border border-white/10"
                            />
                          )}
                          {m.text && (
                            <p className="text-sm leading-relaxed break-words">{m.text}</p>
                          )}
                          <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => setReplyTarget(m)}
                              className="p-0.5 hover:text-[#FCD34D] cursor-pointer"
                              title="رد"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                            {m.text && (
                              <button
                                type="button"
                                onClick={() =>
                                  void copyToClipboard(m.text).then((ok) => {
                                    if (!ok) return;
                                    setCopiedId(m.id);
                                    window.setTimeout(() => setCopiedId(null), 1500);
                                  })
                                }
                                className="p-0.5 hover:text-emerald-300 cursor-pointer"
                                title="نسخ"
                              >
                                {copiedId === m.id ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {chatError && (
                  <div className="px-3 py-1.5 bg-[#361624] text-[#FDA4AF] text-[11px]">{chatError}</div>
                )}

                {replyTarget && (
                  <div className="px-3 py-1.5 bg-white/[0.05] border-t border-white/[0.08] flex items-center justify-between text-xs">
                    <span className="text-[#FCD34D] truncate">
                      رد على: {replyTarget.text || 'صورة'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleSendText}
                  className="p-3 border-t border-white/[0.08] flex items-center gap-2 bg-black/25"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={handleSendPhoto}
                  />
                  <button
                    type="button"
                    disabled={!canMessageSelected || uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="إرسال صورة"
                    className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/15 text-[#FCD34D] flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    <ImagePlus className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    maxLength={600}
                    disabled={!canMessageSelected}
                    value={msgInput}
                    onChange={(e) => setMsgInput(e.target.value)}
                    placeholder={
                      canMessageSelected
                        ? 'اكتب رسالتك الخاصة...'
                        : 'أرسل طلب صداقة أولاً لفتح الدردشة'
                    }
                    className="flex-1 px-4 py-2 rounded-full bg-[#090A0F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F43F5E] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!canMessageSelected || sending || !msgInput.trim()}
                    aria-label="إرسال"
                    className="w-10 h-10 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-white flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FRIENDS & REQUESTS */}
      {subTab === 'friends' && (
        <div className="space-y-6">
          {incomingRequests.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#F59E0B]" />
                طلبات صداقة واردة ({incomingRequests.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl bg-[#11131B] border border-[#F59E0B]/30 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                        {req.fromAvatar ? (
                          <MediaImage src={req.fromAvatar} alt={req.fromName} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-sm font-bold text-white">{req.fromName.slice(0, 1)}</span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-white truncate">{req.fromName}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onRespondFriendRequest(req, true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        قبول
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRespondFriendRequest(req, false)}
                        className="px-3 py-1.5 rounded-lg bg-white/10 text-slate-300 text-xs cursor-pointer"
                      >
                        رفض
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-400" />
              أصدقائي ({acceptedFriends.length})
            </h2>
            {acceptedFriends.length === 0 ? (
              <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-8 text-center space-y-2">
                <Users className="w-7 h-7 text-slate-500 mx-auto" />
                <p className="text-sm font-semibold text-white">قائمة أصدقائك فارغة حالياً</p>
                <p className="text-xs text-slate-400">
                  انتقل إلى تبويب «البحث عن أشخاص» لإرسال طلبات صداقة والتواصل مع الأعضاء.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {acceptedFriends.map((friend) => (
                  <div
                    key={friend.uid}
                    className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                        {friend.photoURL ? (
                          <MediaImage src={friend.photoURL} alt={friend.displayName} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-sm font-bold text-white">
                            {friend.displayName.slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{friend.displayName}</p>
                        <p dir="ltr" className="text-[11px] font-mono text-[#FDE68A] truncate tabular-nums text-right">
                          ID:{getNumericId(friend.uid, friend.numericId)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenDmWith(friend)}
                        aria-label="دردشة خاصة"
                        className="w-9 h-9 rounded-xl bg-[#F43F5E]/20 text-[#FDA4AF] hover:bg-[#F43F5E]/30 flex items-center justify-center cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCallPeer(friend)}
                        aria-label="مكالمة"
                        className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 flex items-center justify-center cursor-pointer"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRemoveFriend(friend.uid)}
                        aria-label="إزالة صديق"
                        className="w-9 h-9 rounded-xl bg-white/[0.06] text-slate-400 hover:text-[#FDA4AF] flex items-center justify-center cursor-pointer"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SEARCH USERS */}
      {subTab === 'search' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم أو رقم الـ ID..."
              className="w-full pr-10 pl-4 py-2.5 rounded-xl bg-[#11131B] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F59E0B]"
            />
          </div>

          {searchResults.length === 0 ? (
            <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-10 text-center text-sm text-slate-400">
              لا توجد نتائج مطابقة لبحثك.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {searchResults.map((p) => {
                const isFriend = acceptedFriendUids.has(p.uid);
                const pending = pendingByUid.get(p.uid);
                const dmOpen = isFriend || p.dmPrivacy === 'everyone';
                return (
                  <div
                    key={p.uid}
                    className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-4 space-y-3 hover:border-white/20 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-full overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                        {p.photoURL ? (
                          <MediaImage src={p.photoURL} alt={p.displayName} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-base font-bold text-white">
                            {p.displayName.slice(0, 1)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-white truncate">{p.displayName}</p>
                        <p dir="ltr" className="text-[11px] font-mono text-[#FDE68A] truncate tabular-nums text-right">
                          ID:{getNumericId(p.uid, p.numericId)}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {p.vipTier !== 'none' ? VIP_LABELS[p.vipTier] : 'عضو'} ·{' '}
                          {p.dmPrivacy === 'everyone' ? 'دردشة مفتوحة' : 'دردشة للأصدقاء فقط'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isFriend ? (
                        <span className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-semibold">
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>صديق</span>
                        </span>
                      ) : pending?.dir === 'in' ? (
                        <button
                          type="button"
                          onClick={() => void onRespondFriendRequest(pending.req, true)}
                          className="flex-1 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          قبول الطلب
                        </button>
                      ) : pending?.dir === 'out' ? (
                        <span className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#F59E0B]/15 text-[#FCD34D] text-xs font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>قيد الانتظار</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onSendFriendRequest(p)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#FCD34D] hover:bg-[#F59E0B]/25 text-xs font-semibold cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>إضافة صديق</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleOpenDmWith(p)}
                        className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                          dmOpen
                            ? 'bg-[#F43F5E] text-white hover:bg-[#E11D48]'
                            : 'bg-white/[0.06] text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>رسالة</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: VOICE CALLS */}
      {subTab === 'calls' && (
        <CallsView
          userProfile={userProfile}
          onlineUsers={onlineUsers}
          callHistory={callHistory}
          myStatus={myStatus}
          onToggleAvailability={onToggleAvailability}
          onStartCall={onStartCall}
          onRequireAuth={onRequireAuth}
          onRefreshHistory={onRefreshHistory}
          activeCallBusy={activeCallBusy}
        />
      )}
    </section>
  );
}
