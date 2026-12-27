import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  auth,
  onAuthStateChanged,
  signOutAccount,
  supabase,
  type AppAuthUser as User,
} from './lib/supabase';
import {
  collection,
  db,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  handleFirestoreError,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  safeId,
  serverTimestamp,
  setDoc,
  testConnection,
  updateDoc,
  where,
  writeBatch,
} from './lib/db';
import {
  BadgeCheck,
  Coins,
  Crown,
  Diamond,
  Flame,
  Lock,
  LogOut,
  Maximize2,
  Megaphone,
  Mic,
  Search,
  Swords,
  Trophy,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  GIFT_CATALOG,
  GIFT_EARNING_RATE,
  INITIAL_LIVE_ROOMS,
  INITIAL_MOMENTS,
  VIP_LABELS,
} from './data/catalog';
import { calcWealthLevel, playCallEndTone, startRingtone } from './lib/audioEngine';
import {
  calcGiftEarning,
  calcRoomHeat,
  deriveUsername,
  formatHeatScore,
  getNumericId,
  getTrendingRemainingMinutes,
  meetsVipTier,
  normalizeUsername,
  pairThreadId,
} from './lib/chatUtils';
import { PROFILE_COVER_PRESETS, VIP_STYLES } from './lib/royalThemes';
import { DirectCallController } from './lib/webrtc';
import {
  AnnouncementBanner,
  AvatarFrameId,
  CallConnectionState,
  CoinPackage,
  DmPrivacy,
  DmThread,
  FriendRequest,
  GiftSendOptions,
  LiveRoom,
  MomentItem,
  NavTab,
  OperationType,
  PayoutRequest,
  PresenceEntry,
  PresenceStatus,
  PublicProfile,
  RoomCategory,
  RoomType,
  UserProfile,
  VipTier,
  VipTierConfig,
  VirtualGift,
  VoiceCallDoc,
  VoiceSeat,
  WalletTransaction,
} from './types';
import { CallOverlay } from './components/CallOverlay';
import { DraggableMiniRoom } from './components/DraggableMiniRoom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FramedAvatar } from './components/FramedAvatar';
import { FriendsChatView, FriendsSubTab } from './components/FriendsChatView';
import { GoLiveModal } from './components/GoLiveModal';
import { LegalModal } from './components/LegalModal';
import { MediaImage } from './components/MediaImage';
import { MomentsView } from './components/MomentsView';
import { ProfileView } from './components/ProfileView';
import { ProfileModalTarget } from './components/PublicProfileModal';
import { TopNav } from './components/TopNav';
import { AuthModal } from './components/AuthModal';
import { VoiceRoomStage } from './components/VoiceRoomStage';

const LudoGameView = lazy(() =>
  import('./components/LudoGameView').then((m) => ({ default: m.LudoGameView })),
);
const RankingsView = lazy(() =>
  import('./components/RankingsView').then((m) => ({ default: m.RankingsView })),
);
const WalletVipView = lazy(() =>
  import('./components/WalletVipView').then((m) => ({ default: m.WalletVipView })),
);

function MawjLiveApp() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return 'voice';
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'ludo') return 'ludo';
    return 'voice';
  });
  const [initialLudoRoomId, setInitialLudoRoomId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search);
    return p.get('tab') === 'ludo' ? p.get('room') : null;
  });
  const [ludoVisited, setLudoVisited] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('tab') === 'ludo';
  });
  const [ludoBgState, setLudoBgState] = useState<{ active: boolean; title: string; isMyTurn: boolean }>({
    active: false,
    title: 'لودو موج لايف',
    isMyTurn: false,
  });
  useEffect(() => {
    if (activeTab === 'ludo' || initialLudoRoomId) {
      setLudoVisited(true);
    }
  }, [activeTab, initialLudoRoomId]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [roomSearch, setRoomSearch] = useState('');
  const [appNotifs, setAppNotifs] = useState<
    Array<{ id: string; target_uid: string | null; sender_label: string; title: string; body: string; kind: string }>
  >([]);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    let active = true;
    const loadNotifs = async () => {
      try {
        const { data } = await supabase
          .from('app_notifications')
          .select('id,target_uid,sender_label,title,body,kind')
          .order('created_at', { ascending: false })
          .limit(15);
        if (active && Array.isArray(data)) {
          setAppNotifs(data as typeof appNotifs);
        }
      } catch {
        // silent
      }
    };
    void loadNotifs();
    const timer = window.setInterval(() => void loadNotifs(), 45_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [userProfile?.uid]);

  const [persistedRooms, setPersistedRooms] = useState<LiveRoom[]>([]);
  const [persistedMoments, setPersistedMoments] = useState<MomentItem[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [giftCatalog, setGiftCatalog] = useState<VirtualGift[]>(
    GIFT_CATALOG.map((g) => ({ ...g, active: true })),
  );
  const [announcement, setAnnouncement] = useState<AnnouncementBanner | null>(null);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search);
    if (p.get('tab') === 'ludo') return null;
    return p.get('room');
  });
  const [roomMinimized, setRoomMinimized] = useState(false);
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'terms' | 'privacy' | null>(null);
  const [legalLang, setLegalLang] = useState<'ar' | 'en'>('ar');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [momentCreateTick, setMomentCreateTick] = useState(0);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [followedUids, setFollowedUids] = useState<Set<string>>(() => new Set());
  const [ownedInventoryKeys, setOwnedInventoryKeys] = useState<Set<string>>(() => new Set());

  // Friends, DM Chat, Public Profiles Directory
  const [allProfiles, setAllProfiles] = useState<PublicProfile[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [friendsSubTab, setFriendsSubTab] = useState<FriendsSubTab>('chats');
  const [initialDmPeer, setInitialDmPeer] = useState<PublicProfile | null>(null);

  // Room Gate Modals (PIN lock & VIP-only)
  const [pinGateRoom, setPinGateRoom] = useState<LiveRoom | null>(null);
  const [pinGateInput, setPinGateInput] = useState('');
  const [pinGateError, setPinGateError] = useState('');
  const [vipGateRoom, setVipGateRoom] = useState<LiveRoom | null>(null);

  // Presence & real WebRTC 1-on-1 direct calling state
  const [onlineUsers, setOnlineUsers] = useState<PresenceEntry[]>([]);
  const [manualBusy, setManualBusy] = useState(false);
  const [callHistory, setCallHistory] = useState<VoiceCallDoc[]>([]);
  const [activeCall, setActiveCall] = useState<VoiceCallDoc | null>(null);
  const [callDirection, setCallDirection] = useState<'incoming' | 'outgoing'>('outgoing');
  const [callState, setCallState] = useState<CallConnectionState>('idle');
  const [callDurationSec, setCallDurationSec] = useState(0);
  const [callLocalLevel, setCallLocalLevel] = useState(0);
  const [callRemoteLevel, setCallRemoteLevel] = useState(0);
  const [callMuted, setCallMuted] = useState(false);
  const [callSpeakerVol, setCallSpeakerVol] = useState(85);
  const [callDeviceId, setCallDeviceId] = useState('');
  const [callError, setCallError] = useState('');
  const callControllerRef = useRef<DirectCallController | null>(null);
  const stopRingtoneRef = useRef<(() => void) | null>(null);
  const callDurationRef = useRef(0);
  const activeCallRef = useRef<VoiceCallDoc | null>(null);
  activeCallRef.current = activeCall;
  callDurationRef.current = callDurationSec;

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }, []);

  const syncPublicProfile = useCallback(async (profile: UserProfile) => {
    try {
      const payload: Record<string, unknown> = {
        uid: profile.uid,
        username:
          normalizeUsername(profile.username || '') ||
          deriveUsername(profile.displayName, profile.uid),
        displayName: (profile.displayName || 'مستخدم موج لايف').slice(0, 80),
        vipTier: profile.vipTier || 'none',
        spentCoins: Math.max(0, Math.floor(profile.spentCoins || 0)),
        diamonds: Math.max(0, Math.floor(profile.diamonds || 0)),
        followersCount: Math.max(0, Math.floor(profile.followersCount || 0)),
        followingCount: Math.max(0, Math.floor(profile.followingCount || 0)),
        likesReceived: Math.max(0, Math.floor(profile.likesReceived || 0)),
        updatedAt: serverTimestamp(),
      };
      if (profile.photoURL && profile.photoURL.length <= 350_000) payload.photoURL = profile.photoURL;
      if (profile.coverUrl && profile.coverUrl.length <= 350_000) payload.coverUrl = profile.coverUrl;
      if (profile.bio !== undefined) payload.bio = profile.bio.slice(0, 200);
      if (profile.country) payload.country = profile.country.slice(0, 60);
      if (profile.avatarFrame) payload.avatarFrame = profile.avatarFrame;
      if (profile.receivedGifts) payload.receivedGifts = profile.receivedGifts;
      payload.dmPrivacy = profile.dmPrivacy || 'friends';
      await setDoc(doc(db, 'publicProfiles', profile.uid), payload, { merge: true });
    } catch {
      // non-fatal public profile sync failure
    }
  }, []);

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        setUserProfile(null);
        setTransactions([]);
        setFollowedUids(new Set());
        setAuthReady(true);
        return;
      }

      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        let activeProfile: UserProfile;
        if (snap.exists()) {
          activeProfile = snap.data() as UserProfile;
          setUserProfile(activeProfile);
        } else {
          activeProfile = {
            uid: user.uid,
            username: deriveUsername(user.displayName || '', user.uid),
            displayName: (user.displayName || 'مستخدم موج لايف').slice(0, 80),
            email: user.email || '',
            photoURL: user.photoURL || '',
            coverUrl: PROFILE_COVER_PRESETS[0]?.url || 'preset:royal_gold',
            bio: '',
            country: 'السعودية',
            avatarFrame: 'gold',
            coins: 2500,
            spentCoins: 0,
            diamonds: 0,
            vipTier: 'none',
            followersCount: 0,
            followingCount: 0,
            likesReceived: 0,
            receivedGifts: {},
          };
          await setDoc(userRef, {
            ...activeProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setUserProfile(activeProfile);
          showToast('مرحباً بك! تم منحك 2,500 عملة ترحيبية.');
        }

        void syncPublicProfile(activeProfile);

        try {
          const { data: invRows } = await supabase
            .from('user_inventory')
            .select('item_type,item_id')
            .eq('uid', user.uid);
          if (invRows) {
            setOwnedInventoryKeys(
              new Set(invRows.map((r: { item_type: string; item_id: string }) => `${r.item_type}:${r.item_id}`)),
            );
          }
        } catch {
          // non-fatal inventory load
        }

        try {
          const fSnap = await getDocs(
            query(collection(db, 'follows'), where('followerUid', '==', user.uid), limit(100)),
          );
          const nextFollowed = new Set<string>();
          fSnap.docs.forEach((d) => {
            const target = d.data()?.targetUid;
            if (typeof target === 'string' && target) nextFollowed.add(target);
          });
          setFollowedUids(nextFollowed);
        } catch {
          // non-fatal follow list load error
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [showToast, syncPublicProfile]);

  // Realtime sync for the logged-in user's own wallet & VIP state (live diamonds on received gifts)
  useEffect(() => {
    if (!authReady || !authUser) return;
    const unsubMe = onSnapshot(
      doc(db, 'users', authUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      },
      () => {},
    );
    return () => unsubMe();
  }, [authReady, authUser]);

  // Verify Stripe Checkout return session & credit coins atomically
  useEffect(() => {
    if (!authReady || !authUser || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('stripe_session_id');
    const canceled = params.get('stripe_canceled');
    if (canceled) {
      showToast('تم إلغاء عملية الدفع في Stripe.', 'error');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }
    if (!sessionId) return;

    window.history.replaceState({}, '', window.location.pathname);
    void (async () => {
      try {
        const res = await fetch('/api/stripe-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        const data = (await res.json()) as {
          paid?: boolean;
          uid?: string;
          totalCoins?: number;
          priceUsd?: number;
          creditedServerSide?: boolean;
          alreadyCredited?: boolean;
          coins?: number;
        };
        if (res.ok && data.paid && data.totalCoins && data.totalCoins > 0) {
          if (data.creditedServerSide) {
            if (typeof data.coins === 'number') {
              setUserProfile((prev) => (prev ? { ...prev, coins: data.coins! } : prev));
            }
            setActiveTab('wallet');
            if (data.alreadyCredited) {
              showToast('تمت إضافة رصيد هذه العملية مسبقاً إلى محفظتك.');
            } else {
              showToast(`تم تأكيد الدفع وإضافة ${data.totalCoins.toLocaleString('en-US')} عملة إلى محفظتك!`);
            }
          } else {
            showToast('تعذر إضافة الرصيد تلقائياً من السيرفر. تواصل مع الدعم برقم الجلسة.', 'error');
          }
        } else {
          showToast('تعذر التحقق من عملية الدفع في Stripe.', 'error');
        }
      } catch {
        showToast('تعذر التحقق من عملية الدفع في Stripe.', 'error');
      }
    })();
  }, [authReady, authUser, showToast]);

  const loadPublicData = useCallback(async () => {
    try {
      const momentsSnap = await getDocs(
        query(collection(db, 'moments'), orderBy('createdAt', 'desc'), limit(24)),
      );
      setPersistedMoments(
        momentsSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as MomentItem),
      );
    } catch {
      // fallback remains visible
    }

    try {
      const giftSnap = await getDocs(query(collection(db, 'giftCatalog'), limit(30)));
      if (!giftSnap.empty) {
        const remoteGifts = giftSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as VirtualGift);
        setGiftCatalog((prev) => {
          const map = new Map(prev.map((g) => [g.id, g]));
          remoteGifts.forEach((rg) => map.set(rg.id, rg));
          return Array.from(map.values());
        });
      }
    } catch {
      // keep default
    }

    try {
      const annSnap = await getDoc(doc(db, 'announcements', 'global'));
      if (annSnap.exists()) {
        setAnnouncement(annSnap.data() as AnnouncementBanner);
      }
    } catch {
      // optional
    }
  }, []);

  // Real-time liveRooms subscription so closed rooms vanish immediately
  useEffect(() => {
    const q = query(collection(db, 'liveRooms'), orderBy('createdAt', 'desc'), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPersistedRooms(
          snap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as LiveRoom),
        );
      },
      () => {
        // non-fatal fallback
      },
    );
    return unsub;
  }, []);

  // Real-time sync of earned 20% diamonds from publicProfiles/{uid} back into private users/{uid}
  useEffect(() => {
    if (!authUser) return undefined;
    const pubRef = doc(db, 'publicProfiles', authUser.uid);
    const unsub = onSnapshot(pubRef, (snap) => {
      if (!snap.exists()) return;
      const pub = snap.data() as PublicProfile;
      setUserProfile((prev) => {
        if (!prev || prev.uid !== authUser.uid) return prev;
        const pubDiamonds = Number(pub.diamonds || 0);
        const needDiamondSync = pubDiamonds > Number(prev.diamonds || 0);
        const needGiftSync = Boolean(pub.receivedGifts);
        if (!needDiamondSync && !needGiftSync) return prev;
        const nextDiamonds = Math.max(prev.diamonds || 0, pubDiamonds);
        const nextGifts = pub.receivedGifts || prev.receivedGifts;
        if (needDiamondSync) {
          void updateDoc(doc(db, 'users', authUser.uid), {
            diamonds: nextDiamonds,
            ...(needGiftSync ? { receivedGifts: nextGifts } : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return {
          ...prev,
          diamonds: nextDiamonds,
          receivedGifts: nextGifts,
        };
      });
    });
    return unsub;
  }, [authUser]);

  // Load public profiles directory & subscribe to friends/DM threads when signed in
  useEffect(() => {
    if (!authReady || !authUser) {
      setAllProfiles([]);
      setFriendRequests([]);
      setDmThreads([]);
      return undefined;
    }

    void getDocs(query(collection(db, 'publicProfiles'), limit(80)))
      .then((snap) => {
        setAllProfiles(snap.docs.map((d) => d.data() as PublicProfile));
      })
      .catch(() => {});

    let fromList: FriendRequest[] = [];
    let toList: FriendRequest[] = [];
    const mergeReqs = () => {
      const map = new Map<string, FriendRequest>();
      [...fromList, ...toList].forEach((r) => map.set(r.id, r));
      setFriendRequests(Array.from(map.values()));
    };

    const unsubFrom = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', authUser.uid), limit(80)),
      (snap) => {
        fromList = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FriendRequest);
        mergeReqs();
      },
      () => {},
    );
    const unsubTo = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', authUser.uid), limit(80)),
      (snap) => {
        toList = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FriendRequest);
        mergeReqs();
      },
      () => {},
    );

    const unsubThreads = onSnapshot(
      query(
        collection(db, 'dmThreads'),
        where('participantUids', 'array-contains', authUser.uid),
        limit(40),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as DmThread)
          .sort((a, b) => {
            const ta = (a.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
            const tb = (b.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() || 0;
            return tb - ta;
          });
        setDmThreads(list);
      },
      () => {},
    );

    return () => {
      unsubFrom();
      unsubTo();
      unsubThreads();
    };
  }, [authReady, authUser]);

  const _unusedLoadPublicDataMarker = useCallback(async () => {
    try {
      const roomsSnap = await getDocs(
        query(collection(db, 'liveRooms'), orderBy('createdAt', 'desc'), limit(24)),
      );
      setPersistedRooms(roomsSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as LiveRoom));
    } catch {
      // fallback remains visible
    }

    try {
      const momentsSnap = await getDocs(
        query(collection(db, 'moments'), orderBy('createdAt', 'desc'), limit(20)),
      );
      setPersistedMoments(
        momentsSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as MomentItem),
      );
    } catch {
      // fallback remains visible
    }

    try {
      const giftSnap = await getDocs(query(collection(db, 'giftCatalog'), limit(30)));
      if (!giftSnap.empty) {
        const remoteGifts = giftSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as VirtualGift);
        setGiftCatalog((prev) => {
          const map = new Map(prev.map((g) => [g.id, g]));
          remoteGifts.forEach((rg) => map.set(rg.id, rg));
          return Array.from(map.values());
        });
      }
    } catch {
      // keep default
    }

    try {
      const annSnap = await getDoc(doc(db, 'announcements', 'global'));
      if (annSnap.exists()) {
        setAnnouncement(annSnap.data() as AnnouncementBanner);
      }
    } catch {
      // optional
    }
  }, []);
  void _unusedLoadPublicDataMarker;

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    if (!authReady || !authUser) return;
    const loadTx = async () => {
      try {
        const txSnap = await getDocs(
          query(collection(db, 'transactions'), where('ownerId', '==', authUser.uid), limit(30)),
        );
        setTransactions(txSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as WalletTransaction));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'transactions');
      }
    };
    void loadTx();
  }, [authReady, authUser]);

  const effectivePresenceStatus: PresenceStatus = useMemo(() => {
    if (activeCall && callState !== 'ended') return 'in_call';
    if (activeRoomId) return 'in_room';
    if (manualBusy) return 'busy';
    return 'online';
  }, [activeCall, callState, activeRoomId, manualBusy]);

  // Publish & maintain own public presence (no PII)
  useEffect(() => {
    if (!authUser || !userProfile) return undefined;
    const presRef = doc(db, 'presence', authUser.uid);

    const writePresence = async () => {
      try {
        const payload: Record<string, unknown> = {
          uid: authUser.uid,
          displayName: userProfile.displayName.slice(0, 80),
          vipTier: userProfile.vipTier,
          status: effectivePresenceStatus,
          lastSeen: serverTimestamp(),
        };
        if (userProfile.photoURL && userProfile.photoURL.length <= 500) {
          payload.photoURL = userProfile.photoURL;
        }
        if (activeRoomId) payload.activeRoomId = activeRoomId;
        await setDoc(presRef, payload);
      } catch {
        // non-fatal heartbeat failure
      }
    };

    void writePresence();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void writePresence();
      }
    }, 45000);

    const onBeforeUnload = () => {
      void deleteDoc(presRef).catch(() => {});
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [authUser, userProfile, effectivePresenceStatus, activeRoomId]);

  // Subscribe to online users from /presence
  useEffect(() => {
    if (!authReady || !authUser) {
      setOnlineUsers([]);
      return undefined;
    }
    const q = query(collection(db, 'presence'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setOnlineUsers(snap.docs.map((d) => d.data() as PresenceEntry));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'presence');
      },
    );
    return unsub;
  }, [authReady, authUser]);

  const loadCallHistory = useCallback(async () => {
    if (!authUser) {
      setCallHistory([]);
      return;
    }
    try {
      const [outSnap, inSnap] = await Promise.all([
        getDocs(query(collection(db, 'calls'), where('callerId', '==', authUser.uid), limit(20))),
        getDocs(query(collection(db, 'calls'), where('calleeId', '==', authUser.uid), limit(20))),
      ]);
      const merged = new Map<string, VoiceCallDoc>();
      outSnap.docs.forEach((d) => merged.set(d.id, { id: d.id, ...d.data() } as VoiceCallDoc));
      inSnap.docs.forEach((d) => merged.set(d.id, { id: d.id, ...d.data() } as VoiceCallDoc));
      const list = Array.from(merged.values()).sort((a, b) => {
        const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
        const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
        return bt - at;
      });
      setCallHistory(list.slice(0, 30));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'calls');
    }
  }, [authUser]);

  useEffect(() => {
    if (!authReady || !authUser) return;
    void loadCallHistory();
  }, [authReady, authUser, loadCallHistory]);

  // Listen globally for incoming ringing calls
  useEffect(() => {
    if (!authReady || !authUser) return undefined;
    const q = query(
      collection(db, 'calls'),
      where('calleeId', '==', authUser.uid),
      where('status', '==', 'ringing'),
      limit(5),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (activeCallRef.current) return;
        const first = snap.docs[0];
        if (first) {
          const incoming = { id: first.id, ...first.data() } as VoiceCallDoc;
          setActiveCall(incoming);
          setCallDirection('incoming');
          setCallState('ringing');
          setCallDurationSec(0);
          setCallError('');
          setCallMuted(false);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'calls');
      },
    );
    return unsub;
  }, [authReady, authUser]);

  // Cancel incoming ringing overlay automatically if caller hangs up before answer
  useEffect(() => {
    if (!activeCall || callDirection !== 'incoming' || callState !== 'ringing') return undefined;
    const unsub = onSnapshot(
      doc(db, 'calls', activeCall.id),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as VoiceCallDoc;
        if (data.status === 'ended' || data.status === 'rejected') {
          stopRingtoneRef.current?.();
          stopRingtoneRef.current = null;
          setActiveCall(null);
          setCallState('idle');
          void loadCallHistory();
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `calls/${activeCall.id}`);
      },
    );
    return unsub;
  }, [activeCall, callDirection, callState, loadCallHistory]);

  // Synthesized ringtone / ringback tone while ringing
  useEffect(() => {
    stopRingtoneRef.current?.();
    stopRingtoneRef.current = null;
    if (activeCall && callState === 'ringing') {
      stopRingtoneRef.current = startRingtone(callDirection, callSpeakerVol / 100);
    }
    return () => {
      stopRingtoneRef.current?.();
      stopRingtoneRef.current = null;
    };
  }, [activeCall, callState, callDirection, callSpeakerVol]);

  // Live duration timer while connected
  useEffect(() => {
    if (callState !== 'connected') return undefined;
    const timer = window.setInterval(() => {
      setCallDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [callState]);

  // Teardown call controller on unmount
  useEffect(() => {
    return () => {
      stopRingtoneRef.current?.();
      callControllerRef.current?.dispose();
    };
  }, []);

  const resetCallOverlay = useCallback(
    (toastMsg?: string) => {
      stopRingtoneRef.current?.();
      stopRingtoneRef.current = null;
      playCallEndTone(callSpeakerVol / 100);
      setActiveCall(null);
      setCallState('idle');
      setCallDurationSec(0);
      setCallLocalLevel(0);
      setCallRemoteLevel(0);
      setCallError('');
      setCallMuted(false);
      callControllerRef.current = null;
      if (toastMsg) showToast(toastMsg);
      void loadCallHistory();
    },
    [callSpeakerVol, showToast, loadCallHistory],
  );

  const createCallController = useCallback(() => {
    callControllerRef.current?.dispose();
    const ctrl = new DirectCallController({
      onStateChange: (next) => {
        setCallState(next);
        if (next === 'connected') {
          stopRingtoneRef.current?.();
          stopRingtoneRef.current = null;
        }
      },
      onLocalLevel: setCallLocalLevel,
      onRemoteLevel: setCallRemoteLevel,
      onError: (msg) => setCallError(msg),
      onRemoteEnded: (status) => {
        resetCallOverlay(status === 'rejected' ? 'تم رفض المكالمة.' : 'انتهت المكالمة.');
      },
    });
    ctrl.setSpeakerVolume(callSpeakerVol);
    callControllerRef.current = ctrl;
    return ctrl;
  }, [callSpeakerVol, resetCallOverlay]);

  const handleStartCall = async (peer: PresenceEntry) => {
    if (!userProfile || activeCall) return;
    const callId = safeId('call');
    const draftCall: VoiceCallDoc = {
      id: callId,
      callerId: userProfile.uid,
      callerName: userProfile.displayName,
      callerAvatar: userProfile.photoURL || '',
      calleeId: peer.uid,
      calleeName: peer.displayName,
      calleeAvatar: peer.photoURL || '',
      status: 'ringing',
      durationSec: 0,
    };
    setActiveCall(draftCall);
    setCallDirection('outgoing');
    setCallState('ringing');
    setCallDurationSec(0);
    setCallError('');
    setCallMuted(false);

    const ctrl = createCallController();
    try {
      await ctrl.startOutgoingCall({
        callId,
        callerUid: userProfile.uid,
        callerName: userProfile.displayName,
        callerAvatar: userProfile.photoURL,
        calleeUid: peer.uid,
        calleeName: peer.displayName,
        calleeAvatar: peer.photoURL,
        deviceId: callDeviceId || undefined,
      });
    } catch {
      showToast('تعذر بدء المكالمة. تأكد من صلاحية الميكروفون.', 'error');
    }
  };

  const handleAcceptIncomingCall = async () => {
    if (!activeCall || !userProfile) return;
    stopRingtoneRef.current?.();
    stopRingtoneRef.current = null;
    setCallError('');
    const ctrl = createCallController();
    try {
      await ctrl.answerIncomingCall({
        call: activeCall,
        calleeUid: userProfile.uid,
        deviceId: callDeviceId || undefined,
      });
    } catch {
      showToast('تعذر الرد على المكالمة.', 'error');
    }
  };

  const handleRejectIncomingCall = async () => {
    if (!activeCall) return;
    const id = activeCall.id;
    if (callControllerRef.current) {
      await callControllerRef.current.rejectCall(id);
    } else {
      try {
        await updateDoc(doc(db, 'calls', id), {
          status: 'rejected',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    }
    resetCallOverlay('تم رفض المكالمة.');
  };

  const handleHangUpCall = async () => {
    const dur = callDurationRef.current;
    if (callControllerRef.current) {
      await callControllerRef.current.hangUp(dur);
    } else if (activeCall) {
      try {
        await updateDoc(doc(db, 'calls', activeCall.id), {
          status: 'ended',
          durationSec: dur,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    }
    resetCallOverlay('تم إنهاء المكالمة.');
  };

  const handleToggleCallMute = () => {
    const next = !callMuted;
    setCallMuted(next);
    callControllerRef.current?.setMuted(next);
  };

  const handleCallVolumeChange = (val: number) => {
    setCallSpeakerVol(val);
    callControllerRef.current?.setSpeakerVolume(val);
  };

  const handleCallDeviceChange = async (deviceId: string) => {
    setCallDeviceId(deviceId);
    try {
      await callControllerRef.current?.switchMicDevice(deviceId);
    } catch {
      showToast('تعذر تبديل الميكروفون.', 'error');
    }
  };

  const allRooms = useMemo(() => {
    const now = Date.now();
    return persistedRooms
      .filter((r) => {
        if (!r.isLive) return false;
        const memberCount = (r.activeMembers || []).length;
        const seatCount = (r.seats || []).filter((s) => Boolean(s.occupiedByUid)).length;
        if (memberCount > 0 || seatCount > 0) return true;
        // Hide stale empty ghost rooms older than 90s automatically
        const updatedMs = (r.updatedAt as { toMillis?: () => number } | null | undefined)?.toMillis?.();
        if (typeof updatedMs === 'number' && now - updatedMs > 90_000) return false;
        return true;
      })
      .sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
  }, [persistedRooms]);

  const voiceRooms = useMemo(() => {
    const rawQ = roomSearch.trim().toLowerCase();
    const cleanedQ = rawQ.replace(/^(id:|id\s+|#|@)/i, '').trim();
    return allRooms
      .filter((r) => {
        const catOk =
          categoryFilter === 'all'
            ? true
            : categoryFilter === 'pk'
              ? r.isPk || r.category === 'pk'
              : r.category === categoryFilter;
        if (!catOk) return false;
        if (!cleanedQ) return true;
        const hostProfile = allProfiles.find((p) => p.uid === r.hostId);
        const numericId = getNumericId(r.hostId, hostProfile?.numericId);
        return (
          r.title.toLowerCase().includes(cleanedQ) ||
          r.hostName.toLowerCase().includes(cleanedQ) ||
          numericId.includes(cleanedQ) ||
          r.id.toLowerCase().includes(cleanedQ) ||
          r.hostId.toLowerCase().includes(cleanedQ) ||
          Boolean(hostProfile?.username && hostProfile.username.toLowerCase().includes(cleanedQ))
        );
      })
      .sort((a, b) => {
        const nowMs = Date.now();
        const SUPPORT_BOOST_WINDOW_MS = 20 * 60_000;
        const aTrend = getTrendingRemainingMinutes(a.trendingUntil);
        const bTrend = getTrendingRemainingMinutes(b.trendingUntil);
        // 1. Active paid/admin Trending rooms always appear first
        if ((bTrend > 0 ? 1 : 0) !== (aTrend > 0 ? 1 : 0)) {
          return (bTrend > 0 ? 1 : 0) - (aTrend > 0 ? 1 : 0);
        }
        // 2. Temporary automatic marketing boost for rooms recently supported (expires after 20 min)
        const aUpdated = (a.updatedAt as { toMillis?: () => number } | null | undefined)?.toMillis?.() || 0;
        const bUpdated = (b.updatedAt as { toMillis?: () => number } | null | undefined)?.toMillis?.() || 0;
        const aHotSupport = (a.diamondsEarned || 0) > 0 && nowMs - aUpdated < SUPPORT_BOOST_WINDOW_MS ? a.diamondsEarned || 0 : 0;
        const bHotSupport = (b.diamondsEarned || 0) > 0 && nowMs - bUpdated < SUPPORT_BOOST_WINDOW_MS ? b.diamondsEarned || 0 : 0;
        if (bHotSupport !== aHotSupport) {
          return bHotSupport - aHotSupport;
        }
        // 3. Normal ranking strictly by live users inside
        return (b.viewerCount || 0) - (a.viewerCount || 0);
      });
  }, [allRooms, allProfiles, categoryFilter, roomSearch]);

  const matchedSearchUsers = useMemo(() => {
    const cleanedQ = roomSearch.trim().toLowerCase().replace(/^(id:|id\s+|#|@)/i, '').trim();
    if (!cleanedQ) return [];
    return allProfiles
      .filter((p) => {
        const nid = getNumericId(p.uid, p.numericId);
        return (
          p.displayName.toLowerCase().includes(cleanedQ) ||
          nid.includes(cleanedQ) ||
          Boolean(p.username && p.username.toLowerCase().includes(cleanedQ)) ||
          p.uid.toLowerCase().includes(cleanedQ)
        );
      })
      .slice(0, 6);
  }, [allProfiles, roomSearch]);

  const allMoments = useMemo(() => persistedMoments, [persistedMoments]);
  const activeRoom = useMemo(
    () => (activeRoomId ? allRooms.find((r) => r.id === activeRoomId) || null : null),
    [activeRoomId, allRooms],
  );

  const handleSignIn = async () => {
    setAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    if (authUser) {
      void deleteDoc(doc(db, 'presence', authUser.uid)).catch(() => {});
    }
    callControllerRef.current?.dispose();
    setActiveCall(null);
    setCallState('idle');
    await signOutAccount();
    showToast('تم تسجيل الخروج بنجاح.');
  };

  const handleEnterRoom = useCallback(
    (room: LiveRoom) => {
      setRoomMinimized(false);
      // Global Admin ban from entering live rooms (temporary or permanent)
      if (userProfile?.bannedUntil) {
        const banMs = Date.parse(String(userProfile.bannedUntil));
        if (Number.isFinite(banMs) && banMs > Date.now()) {
          const isPerm = banMs > Date.parse('2090-01-01');
          const reasonSuffix = userProfile.banReason ? ` (${userProfile.banReason})` : '';
          showToast(
            isPerm
              ? `حسابك محظور نهائياً من دخول الغرف الصوتية${reasonSuffix}.`
              : `حسابك ممنوع مؤقتاً من دخول الغرف حتى ${new Date(banMs).toLocaleString('ar-EG')}${reasonSuffix}.`,
            'error',
          );
          return;
        }
      }
      const isHost = Boolean(userProfile && room.hostId === userProfile.uid);
      const isMod = Boolean(userProfile && (room.moderatorUids || []).includes(userProfile.uid));

      if (!userProfile && room.allowGuests === false) {
        showToast('هذه الغرفة للأعضاء المسجلين فقط — سجّل الدخول أولاً.', 'error');
        setAuthModalOpen(true);
        return;
      }

      if (userProfile && room.bannedUids?.includes(userProfile.uid) && !isHost) {
        showToast('تم حظرك من دخول هذه الغرفة بواسطة الإدارة.', 'error');
        return;
      }

      if (!isHost && !isMod && room.minVipTier && room.minVipTier !== 'none') {
        if (!meetsVipTier(userProfile?.vipTier, room.minVipTier)) {
          setVipGateRoom(room);
          return;
        }
      }

      if (!isHost && !isMod && room.isLocked && room.roomPin) {
        setPinGateRoom(room);
        setPinGateInput('');
        setPinGateError('');
        return;
      }

      setActiveRoomId(room.id);
    },
    [userProfile, showToast],
  );

  const handlePrimaryAction = () => {
    if (!userProfile) {
      void handleSignIn();
    } else {
      setGoLiveOpen(true);
    }
  };

  const handleCreateRoom = async (payload: {
    title: string;
    category: RoomCategory;
    roomType: RoomType;
    isPk: boolean;
    pkOpponentName?: string;
    coverUrl: string;
    notice?: string;
    isLocked: boolean;
    roomPin?: string;
    minVipTier: VipTier;
    allowFreeMic?: boolean;
  }) => {
    if (!userProfile) return;

    // Enforce strictly ONE live room per host:
    // - If an existing room still has other users inside -> enter it instead of opening a second room.
    // - If an existing room is empty -> close it automatically before creating the new room.
    try {
      const existingHosted = persistedRooms.filter(
        (r) => r.hostId === userProfile.uid && r.isLive && !r.isDemo,
      );
      for (const oldRoom of existingHosted) {
        const hasOtherSeated = (oldRoom.seats || []).some(
          (s) => s.occupiedByUid && s.occupiedByUid !== userProfile.uid,
        );
        const hasOtherMembers =
          (oldRoom.activeMembers || []).some((m) => m.uid && m.uid !== userProfile.uid) ||
          Number(oldRoom.viewerCount || 0) > 1;
        if (hasOtherSeated || hasOtherMembers) {
          setActiveRoomId(oldRoom.id);
          setRoomMinimized(false);
          showToast('لديك غرفة نشطة بالفعل وبها متواجدون — تم نقلك إليها!');
          return;
        }
        // Empty leftover room -> close it automatically
        await updateDoc(doc(db, 'liveRooms', oldRoom.id), {
          isLive: false,
          viewerCount: 0,
          updatedAt: serverTimestamp(),
        });
      }
      if (existingHosted.length > 0) {
        setPersistedRooms((prev) =>
          prev.map((r) =>
            r.hostId === userProfile.uid && r.isLive && !r.isDemo
              ? { ...r, isLive: false, viewerCount: 0 }
              : r,
          ),
        );
      }
    } catch {
      // non-fatal cleanup; continue to create the room
    }

    const roomId = safeId(payload.roomType === 'voice' ? 'voice' : 'live');
    const initialSeats: VoiceSeat[] =
      payload.roomType === 'voice'
        ? Array.from({ length: 9 }, (_, idx) =>
            idx === 0
              ? {
                  seatIndex: 0,
                  occupiedByUid: userProfile.uid,
                  occupiedByName: userProfile.displayName,
                  occupiedByAvatar: userProfile.photoURL || '',
                  occupiedByFrame: userProfile.avatarFrame || 'none',
                  muted: true,
                  locked: false,
                  hostMuted: false,
                  isSpeaking: false,
                }
              : {
                  seatIndex: idx,
                  occupiedByUid: '',
                  occupiedByName: '',
                  occupiedByAvatar: '',
                  muted: true,
                  locked: false,
                  hostMuted: false,
                },
          )
        : [];

    const newRoom: LiveRoom = {
      id: roomId,
      title: payload.title,
      hostId: userProfile.uid,
      hostName: userProfile.displayName,
      hostAvatar: userProfile.photoURL || payload.coverUrl,
      coverUrl: payload.coverUrl,
      category: payload.category,
      roomType: payload.roomType,
      themeId: 'royal_gold',
      notice: payload.notice || '',
      isLive: true,
      isPk: payload.isPk,
      isFeatured: false,
      viewerCount: 1,
      likesCount: 0,
      diamondsEarned: 0,
      pkOpponentName: payload.pkOpponentName || '',
      pkOpponentAvatar: payload.isPk ? payload.coverUrl : '',
      pkHostScore: 0,
      pkOpponentScore: 0,
      seats: initialSeats,
      moderatorUids: [],
      bannedUids: [],
      roomMutedAll: false,
      activeMembers: [],
      isLocked: payload.isLocked,
      roomPin: payload.isLocked ? payload.roomPin || '' : '',
      minVipTier: payload.minVipTier || 'none',
      allowFreeMic: payload.allowFreeMic !== false,
    };

    try {
      await setDoc(doc(db, 'liveRooms', roomId), {
        ...newRoom,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPersistedRooms((prev) => [{ ...newRoom, isDemo: false }, ...prev]);
      setActiveRoomId(roomId);
      // Notify followers automatically when you open a new live room (best-effort, non-blocking)
      void (async () => {
        try {
          const { data: followers } = await supabase
            .from('follows')
            .select('follower_uid')
            .eq('target_uid', userProfile.uid)
            .limit(40);
          if (Array.isArray(followers) && followers.length > 0) {
            const rows = followers
              .map((f) => String(f.follower_uid || ''))
              .filter((uid) => uid && uid !== userProfile.uid)
              .map((uid) => ({
                id: `rm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                target_uid: uid,
                sender_label: userProfile.displayName,
                title: `🎙️ ${userProfile.displayName} فتح غرفة صوتية الآن!`,
                body: `«${newRoom.title}» — انضم الآن للاستماع والدردشة.`,
                kind: 'room_live',
              }));
            if (rows.length > 0) {
              await supabase.from('app_notifications').insert(rows);
            }
          }
        } catch {
          // non-fatal follower alert
        }
      })();
      showToast(
        payload.isLocked
          ? 'تم إطلاق الغرفة المقفلة برمز سري بنجاح.'
          : payload.minVipTier !== 'none'
            ? 'تم إطلاق الغرفة الخاصة بمشتركي VIP بنجاح.'
            : 'تم إطلاق الغرفة بنجاح.',
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `liveRooms/${roomId}`);
    }
  };

  const handleSendGift = async (
    room: LiveRoom,
    gift: VirtualGift,
    pkTarget: 'host' | 'opponent' = 'host',
    options?: GiftSendOptions,
  ): Promise<boolean> => {
    if (!userProfile) {
      void handleSignIn();
      return false;
    }
    const qty = Math.max(1, Math.min(99, Math.floor(options?.quantity || 1)));
    const targets =
      options?.recipients && options.recipients.length > 0
        ? options.recipients
        : [
            {
              uid: room.hostId,
              name:
                room.isPk && pkTarget === 'opponent'
                  ? room.pkOpponentName || 'المنافس'
                  : room.hostName,
            },
          ];
    const totalCoins = gift.coins * qty * targets.length;
    const recipientLabel =
      targets.length > 1
        ? `جميع المتحدثين (${targets.length})`
        : targets[0].name;

    if (userProfile.coins < totalCoins) {
      showToast(
        `رصيد العملات غير كافٍ — المطلوب ${totalCoins.toLocaleString('en-US')} عملة، يمكنك الشحن من المحفظة.`,
        'error',
      );
      return false;
    }

    try {
      const targetUids = Array.from(new Set(targets.map((t) => t.uid).filter(Boolean)));
      const { data: rpcData, error: rpcError } = await supabase.rpc('send_gift_tx', {
        p_room_id: room.id,
        p_gift_id: gift.id,
        p_quantity: qty,
        p_recipient_uids: targetUids,
        p_pk_target: pkTarget,
      });
      if (rpcError) throw rpcError;

      const result = (rpcData || {}) as {
        coins?: number;
        spentCoins?: number;
        earnedTotal?: number;
        txId?: string;
      };
      const nextCoins = typeof result.coins === 'number' ? result.coins : userProfile.coins - totalCoins;
      const nextSpent = typeof result.spentCoins === 'number' ? result.spentCoins : (userProfile.spentCoins || 0) + totalCoins;
      const earnedTotal = typeof result.earnedTotal === 'number' ? result.earnedTotal : calcGiftEarning(totalCoins, GIFT_EARNING_RATE);

      const newTx: WalletTransaction = {
        id: result.txId || safeId('tx'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'gift',
        amountCoins: -totalCoins,
        amountUsd: Number((totalCoins * 0.01).toFixed(2)),
        description: `إرسال ×${qty} ${gift.name} إلى ${recipientLabel}`.slice(0, 200),
        targetRoomId: room.id,
        targetName: recipientLabel.slice(0, 100),
        status: 'completed',
      };

      const nextProfile: UserProfile = { ...userProfile, coins: nextCoins, spentCoins: nextSpent };
      setUserProfile(nextProfile);
      setTransactions((prev) => [newTx, ...prev]);

      const patchRoom = (r: LiveRoom): LiveRoom =>
        r.id !== room.id
          ? r
          : {
              ...r,
              diamondsEarned: r.diamondsEarned + earnedTotal,
              pkHostScore: r.isPk && pkTarget === 'host' ? r.pkHostScore + totalCoins : r.pkHostScore,
              pkOpponentScore:
                r.isPk && pkTarget === 'opponent' ? r.pkOpponentScore + totalCoins : r.pkOpponentScore,
            };

      setPersistedRooms((prev) => prev.map(patchRoom));

      showToast(
        qty > 1
          ? `تم إرسال ×${qty} ${gift.name} إلى ${recipientLabel} ✨`
          : `تم إرسال ${gift.name} إلى ${recipientLabel} ✨`,
      );
      return true;
    } catch (error) {
      showToast('تعذر إرسال الهدية. تحقق من رصيدك واتصالك.', 'error');
      handleFirestoreError(error, OperationType.WRITE, 'transactions');
      return false;
    }
  };

  const handleUpdateSeats = async (room: LiveRoom, seats: VoiceSeat[]) => {
    const patch = (r: LiveRoom) => (r.id === room.id ? { ...r, seats } : r);
    setPersistedRooms((prev) => prev.map(patch));
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        seats,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `liveRooms/${room.id}`);
    }
  };

  const handleLikeMoment = async (moment: MomentItem) => {
    if (!userProfile) {
      void handleSignIn();
      return;
    }
    const existing = Array.isArray(moment.likedByUids) ? moment.likedByUids : [];
    const alreadyLiked = existing.includes(userProfile.uid);
    const nextLikedBy = alreadyLiked
      ? existing.filter((u) => u !== userProfile.uid)
      : [...existing, userProfile.uid];
    const nextCount = Math.max(0, alreadyLiked ? moment.likesCount - 1 : moment.likesCount + 1);

    const patch = (m: MomentItem) =>
      m.id === moment.id ? { ...m, likesCount: nextCount, likedByUids: nextLikedBy } : m;
    setPersistedMoments((prev) => prev.map(patch));
    try {
      await updateDoc(doc(db, 'moments', moment.id), {
        likesCount: nextCount,
        likedByUids: nextLikedBy,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `moments/${moment.id}`);
    }
  };

  const handleGiftMoment = async (moment: MomentItem) => {
    if (!userProfile) {
      void handleSignIn();
      return;
    }
    if (userProfile.coins < 20) {
      showToast('رصيد العملات غير كافٍ لإرسال هدية.', 'error');
      return;
    }
    const nextCoins = userProfile.coins - 20;
    const nextSpent = (userProfile.spentCoins || 0) + 20;
    const txId = safeId('txm');
    const newTx: WalletTransaction = {
      id: txId,
      ownerId: userProfile.uid,
      ownerName: userProfile.displayName,
      type: 'gift',
      amountCoins: -20,
      amountUsd: 0.2,
      description: `هدية وردة حمراء لمقطع ${moment.authorName}`,
      targetName: moment.authorName,
      status: 'completed',
    };
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', userProfile.uid), {
        coins: nextCoins,
        spentCoins: nextSpent,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', txId), { ...newTx, createdAt: serverTimestamp() });
      if (!moment.isDemo) {
        batch.update(doc(db, 'moments', moment.id), {
          giftsCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setUserProfile((prev) => (prev ? { ...prev, coins: nextCoins, spentCoins: nextSpent } : prev));
      setTransactions((prev) => [newTx, ...prev]);
      const earnedDiamonds = calcGiftEarning(20, GIFT_EARNING_RATE);
      if (!moment.isDemo && moment.authorId && moment.authorId !== userProfile.uid) {
        void updateDoc(doc(db, 'publicProfiles', moment.authorId), {
          diamonds: increment(earnedDiamonds),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      const patch = (m: MomentItem) => (m.id === moment.id ? { ...m, giftsCount: m.giftsCount + 1 } : m);
      setPersistedMoments((prev) => prev.map(patch));
      showToast(`تم إرسال وردة حمراء إلى ${moment.authorName} 🌹`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'moments');
    }
  };

  const handleCreateMoment = async (payload: { caption: string; category: string; mediaUrl: string }) => {
    if (!userProfile) return;
    const momentId = safeId('mom');
    const newMoment: MomentItem = {
      id: momentId,
      authorId: userProfile.uid,
      authorName: userProfile.displayName,
      authorAvatar: userProfile.photoURL || payload.mediaUrl,
      caption: payload.caption,
      category: payload.category,
      mediaUrl: payload.mediaUrl,
      likesCount: 0,
      commentsCount: 0,
      giftsCount: 0,
    };
    try {
      await setDoc(doc(db, 'moments', momentId), {
        ...newMoment,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPersistedMoments((prev) => [{ ...newMoment, isDemo: false }, ...prev]);
      showToast('تم نشر الصورة بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `moments/${momentId}`);
    }
  };

  const handleDeleteMoment = async (moment: MomentItem) => {
    if (!userProfile || moment.authorId !== userProfile.uid || moment.isDemo) return;
    try {
      await deleteDoc(doc(db, 'moments', moment.id));
      setPersistedMoments((prev) => prev.filter((m) => m.id !== moment.id));
      showToast('تم حذف الصورة.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `moments/${moment.id}`);
    }
  };

  const handleUpdateProfile = async (payload: { displayName: string }) => {
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'users', userProfile.uid), {
        displayName: payload.displayName,
        updatedAt: serverTimestamp(),
      });
      const nextProfile: UserProfile = { ...userProfile, ...payload };
      setUserProfile(nextProfile);
      void syncPublicProfile(nextProfile);
      showToast('تم حفظ بيانات الملف الشخصي.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userProfile.uid}`);
    }
  };

  const handleUpdateFullProfile = async (payload: {
    displayName: string;
    username: string;
    bio: string;
    country: string;
    avatarFrame: AvatarFrameId;
    coverUrl: string;
    photoURL?: string;
    dmPrivacy?: DmPrivacy;
  }) => {
    if (!userProfile) return;
    const cleanUsername =
      normalizeUsername(payload.username) ||
      deriveUsername(payload.displayName || userProfile.displayName, userProfile.uid);
    const cleanPayload: Record<string, unknown> = {
      displayName: payload.displayName.trim().slice(0, 80) || userProfile.displayName,
      username: cleanUsername.slice(0, 32),
      bio: payload.bio.trim().slice(0, 200),
      country: payload.country.trim().slice(0, 60) || 'السعودية',
      avatarFrame: payload.avatarFrame,
      coverUrl: payload.coverUrl.slice(0, 350_000),
      dmPrivacy: payload.dmPrivacy || userProfile.dmPrivacy || 'friends',
    };
    if (payload.photoURL !== undefined && payload.photoURL.length <= 350_000) {
      cleanPayload.photoURL = payload.photoURL;
    }
    try {
      await updateDoc(doc(db, 'users', userProfile.uid), {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      });
      const nextProfile: UserProfile = {
        ...userProfile,
        displayName: cleanPayload.displayName as string,
        username: cleanPayload.username as string,
        bio: cleanPayload.bio as string,
        country: cleanPayload.country as string,
        avatarFrame: cleanPayload.avatarFrame as AvatarFrameId,
        coverUrl: cleanPayload.coverUrl as string,
        dmPrivacy: cleanPayload.dmPrivacy as DmPrivacy,
        ...(cleanPayload.photoURL !== undefined ? { photoURL: cleanPayload.photoURL as string } : {}),
      };
      setUserProfile(nextProfile);
      void syncPublicProfile(nextProfile);
      try {
        const presPayload: Record<string, unknown> = {
          uid: userProfile.uid,
          displayName: nextProfile.displayName,
          vipTier: userProfile.vipTier,
          status: effectivePresenceStatus,
          lastSeen: serverTimestamp(),
        };
        if (nextProfile.photoURL && nextProfile.photoURL.length <= 500) {
          presPayload.photoURL = nextProfile.photoURL;
        }
        if (activeRoomId) presPayload.activeRoomId = activeRoomId;
        await setDoc(doc(db, 'presence', userProfile.uid), presPayload);
      } catch {
        // non-fatal presence refresh
      }
      showToast('تم تحديث ملفك الشخصي وصورك وإعدادات الخصوصية.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userProfile.uid}`);
    }
  };

  const handleUpdateDmPrivacy = async (dmPrivacy: DmPrivacy) => {
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'users', userProfile.uid), {
        dmPrivacy,
        updatedAt: serverTimestamp(),
      });
      const nextProfile: UserProfile = { ...userProfile, dmPrivacy };
      setUserProfile(nextProfile);
      void syncPublicProfile(nextProfile);
      showToast(
        dmPrivacy === 'friends'
          ? 'الدردشة الخاصة الآن للأصدقاء فقط.'
          : 'الدردشة الخاصة مفتوحة الآن للجميع.',
      );
    } catch {
      showToast('تعذر تحديث إعداد الخصوصية.', 'error');
    }
  };

  const handleSendFriendRequest = async (target: PublicProfile) => {
    if (!userProfile || !target.uid || target.uid === userProfile.uid) return;
    const reqId = pairThreadId(userProfile.uid, target.uid);
    try {
      await setDoc(doc(db, 'friendRequests', reqId), {
        id: reqId,
        fromUid: userProfile.uid,
        fromName: userProfile.displayName,
        fromAvatar: (userProfile.photoURL || '').slice(0, 350_000),
        toUid: target.uid,
        toName: target.displayName,
        toAvatar: (target.photoURL || '').slice(0, 350_000),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`تم إرسال طلب صداقة إلى ${target.displayName}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `friendRequests/${reqId}`);
    }
  };

  const handleRespondFriendRequest = async (req: FriendRequest, accept: boolean) => {
    if (!userProfile) return;
    try {
      if (accept) {
        await updateDoc(doc(db, 'friendRequests', req.id), {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        showToast(`أصبحتما الآن صديقين مع ${req.fromName}!`);
      } else {
        await deleteDoc(doc(db, 'friendRequests', req.id));
        showToast('تم رفض طلب الصداقة.');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `friendRequests/${req.id}`);
    }
  };

  const handleRemoveFriend = async (friendUid: string) => {
    if (!userProfile) return;
    const reqId = pairThreadId(userProfile.uid, friendUid);
    try {
      await deleteDoc(doc(db, 'friendRequests', reqId));
      showToast('تمت إزالة الصديق.');
    } catch {
      showToast('تعذر إزالة الصديق حالياً.', 'error');
    }
  };

  const handleToggleFollow = async (targetUid: string) => {
    if (!userProfile) {
      void handleSignIn();
      return;
    }
    if (!targetUid || targetUid === userProfile.uid) return;

    const isFollowing = followedUids.has(targetUid);
    const followId = `${userProfile.uid}_${targetUid}`;
    const followRef = doc(db, 'follows', followId);
    const delta = isFollowing ? -1 : 1;
    const nextFollowingCount = Math.max(0, (userProfile.followingCount || 0) + delta);

    try {
      if (isFollowing) {
        await deleteDoc(followRef);
      } else {
        await setDoc(followRef, {
          id: followId,
          followerUid: userProfile.uid,
          targetUid,
          createdAt: serverTimestamp(),
        });
      }

      setFollowedUids((prev) => {
        const next = new Set(prev);
        if (isFollowing) next.delete(targetUid);
        else next.add(targetUid);
        return next;
      });

      const nextProfile: UserProfile = { ...userProfile, followingCount: nextFollowingCount };
      setUserProfile(nextProfile);
      await updateDoc(doc(db, 'users', userProfile.uid), {
        followingCount: nextFollowingCount,
        updatedAt: serverTimestamp(),
      });
      void syncPublicProfile(nextProfile);

      try {
        const targetPubRef = doc(db, 'publicProfiles', targetUid);
        const targetSnap = await getDoc(targetPubRef);
        if (targetSnap.exists()) {
          const currFollowers = Number(targetSnap.data()?.followersCount || 0);
          await updateDoc(targetPubRef, {
            followersCount: Math.max(0, currFollowers + delta),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // best-effort target follower counter update
      }

      // Mutual follow = instant friendship + live follow notification!
      if (!isFollowing) {
        try {
          const reverseSnap = await getDoc(doc(db, 'follows', `${targetUid}_${userProfile.uid}`));
          const isMutual = reverseSnap.exists();
          if (isMutual) {
            const reqId = pairThreadId(userProfile.uid, targetUid);
            const targetProf = allProfiles.find((p) => p.uid === targetUid);
            await setDoc(
              doc(db, 'friendRequests', reqId),
              {
                id: reqId,
                fromUid: targetUid,
                fromName: targetProf?.displayName || 'عضو',
                fromPhoto: targetProf?.photoURL || '',
                toUid: userProfile.uid,
                toName: userProfile.displayName,
                toPhoto: userProfile.photoURL || '',
                status: 'accepted',
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          }
          await supabase.from('app_notifications').insert({
            id: `flw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            target_uid: targetUid,
            sender_label: userProfile.displayName,
            title: isMutual
              ? `🎉 أصبحتَ أنت و${userProfile.displayName} صديقَين الآن!`
              : `👋 ${userProfile.displayName} بدأ بمتابعتك!`,
            body: isMutual
              ? 'متابعة متبادلة — يمكنك الدردشة والاتصال به مباشرة.'
              : 'تابعه بالمقابل لتصبحا صديقَين فوراً بدون طلب صداقة.',
            kind: 'follow',
          });
          showToast(
            isMutual
              ? '🎉 متابعة متبادلة! أصبحتما صديقَين الآن!'
              : 'تمت المتابعة وإرسال إشعار للعضو.',
          );
        } catch {
          showToast('تمت المتابعة بنجاح.');
        }
      } else {
        showToast('تم إلغاء المتابعة.');
      }
    } catch (error) {
      handleFirestoreError(
        error,
        isFollowing ? OperationType.DELETE : OperationType.CREATE,
        `follows/${followId}`,
      );
    }
  };

  const handleDirectCallFromProfile = (target: ProfileModalTarget) => {
    if (!userProfile) {
      void handleSignIn();
      return;
    }
    if (activeRoomId) setActiveRoomId(null);
    void handleStartCall({
      uid: target.uid,
      displayName: target.displayName,
      photoURL: target.photoURL,
      vipTier: target.vipTier || 'none',
      status: 'online',
    });
  };

  const handleTopUp = async (pack: CoinPackage) => {
    if (!userProfile) return;
    const added = pack.coins + pack.bonusCoins;
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('credit_topup_tx', {
        p_coins_added: added,
        p_amount_usd: pack.priceUsd,
        p_description: `شحن ${pack.label} (${added.toLocaleString('en-US')} عملة)`,
      });
      if (rpcError) throw rpcError;
      const result = (rpcData || {}) as { coins?: number; txId?: string };
      const nextCoins = typeof result.coins === 'number' ? result.coins : userProfile.coins + added;
      const newTx: WalletTransaction = {
        id: result.txId || safeId('topup'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'topup',
        amountCoins: added,
        amountUsd: pack.priceUsd,
        description: `شحن ${pack.label} (${added.toLocaleString('en-US')} عملة)`,
        status: 'completed',
      };
      setUserProfile((prev) => (prev ? { ...prev, coins: nextCoins } : prev));
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`تمت إضافة ${added.toLocaleString('en-US')} عملة إلى محفظتك.`);
    } catch (error) {
      showToast('تعذر إتمام الشحن حالياً.', 'error');
      handleFirestoreError(error, OperationType.WRITE, 'transactions');
    }
  };

  const handlePurchaseVip = async (tier: VipTierConfig) => {
    if (!userProfile) return;
    if (userProfile.coins < tier.priceCoins) {
      showToast('رصيد العملات غير كافٍ لتفعيل هذه العضوية.', 'error');
      return;
    }
    const description = `تفعيل ${tier.name} ومركبة ${tier.vehicleName}`;
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('purchase_vip_tx', {
        p_tier_id: tier.id,
        p_price_coins: tier.priceCoins,
        p_description: description,
      });
      if (rpcError) throw rpcError;
      const result = (rpcData || {}) as { coins?: number; spentCoins?: number; txId?: string };
      const nextCoins = typeof result.coins === 'number' ? result.coins : userProfile.coins - tier.priceCoins;
      const nextSpent = typeof result.spentCoins === 'number' ? result.spentCoins : (userProfile.spentCoins || 0) + tier.priceCoins;
      const newTx: WalletTransaction = {
        id: result.txId || safeId('vip'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'vip',
        amountCoins: -tier.priceCoins,
        amountUsd: Number((tier.priceCoins * 0.01).toFixed(2)),
        description,
        status: 'completed',
      };
      setUserProfile((prev) =>
        prev ? { ...prev, coins: nextCoins, spentCoins: nextSpent, vipTier: tier.id } : prev,
      );
      // Automatically grant a short 5-digit VIP numeric ID if the user doesn't have one yet
      void supabase.auth.getSession().then(({ data: sd }) => {
        const token = sd.session?.access_token;
        if (!token) return;
        void fetch('/api/buy-id', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ mode: 'vip-assign' }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { numericId?: string } | null) => {
            if (j?.numericId) {
              setUserProfile((prev) => (prev ? { ...prev, numericId: j.numericId } : prev));
            }
          })
          .catch(() => undefined);
      });
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`مبروك! تم تفعيل ${tier.name} بنجاح.`);
    } catch (error) {
      showToast('تعذر تفعيل عضوية VIP. تحقق من رصيدك.', 'error');
      handleFirestoreError(error, OperationType.WRITE, 'users');
    }
  };

  const handleRequestPayout = async (payload: {
    diamondsAmount: number;
    method: string;
  }) => {
    if (!userProfile) return;
    if (userProfile.diamonds < payload.diamondsAmount) {
      showToast('رصيد الماسات غير كافٍ لهذا السحب.', 'error');
      return;
    }
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('request_payout_tx', {
        p_diamonds_amount: payload.diamondsAmount,
        p_method: payload.method,
      });
      if (rpcError) throw rpcError;
      const result = (rpcData || {}) as { diamonds?: number; usdAmount?: number; txId?: string };
      const nextDiamonds =
        typeof result.diamonds === 'number' ? result.diamonds : userProfile.diamonds - payload.diamondsAmount;
      const usdAmount =
        typeof result.usdAmount === 'number' ? result.usdAmount : Number((payload.diamondsAmount * 0.005).toFixed(2));
      const newTx: WalletTransaction = {
        id: result.txId || safeId('txpay'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'payout',
        amountCoins: -payload.diamondsAmount,
        amountUsd: usdAmount,
        description: `طلب سحب ${payload.diamondsAmount.toLocaleString('en-US')} ماسة (${payload.method})`,
        status: 'pending',
      };
      setUserProfile((prev) => (prev ? { ...prev, diamonds: nextDiamonds } : prev));
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`تم إرسال طلب سحب $${usdAmount.toFixed(2)} وخصم الماسات بنجاح.`);
    } catch (error) {
      showToast('تعذر إرسال طلب السحب (الحد الأدنى 500 ماسة).', 'error');
      handleFirestoreError(error, OperationType.CREATE, 'payoutRequests');
    }
  };

  const handleConvertDiamonds = async (diamondsAmount: number) => {
    if (!userProfile) return;
    if (userProfile.diamonds < diamondsAmount) {
      showToast('رصيد الماسات غير كافٍ للتحويل.', 'error');
      return;
    }
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('convert_diamonds_to_coins_tx', {
        p_diamonds: diamondsAmount,
      });
      if (rpcError) throw rpcError;
      const result = (rpcData || {}) as { diamonds?: number; coins?: number; txId?: string };
      const nextDiamonds =
        typeof result.diamonds === 'number' ? result.diamonds : userProfile.diamonds - diamondsAmount;
      const nextCoins =
        typeof result.coins === 'number' ? result.coins : userProfile.coins + diamondsAmount;
      const newTx: WalletTransaction = {
        id: result.txId || safeId('conv'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'topup',
        amountCoins: diamondsAmount,
        amountUsd: 0,
        description: `تحويل ${diamondsAmount.toLocaleString('en-US')} ماسة إلى ${diamondsAmount.toLocaleString('en-US')} عملة`,
        status: 'completed',
      };
      setUserProfile((prev) =>
        prev ? { ...prev, diamonds: nextDiamonds, coins: nextCoins } : prev,
      );
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`تم تحويل ${diamondsAmount.toLocaleString('en-US')} ماسة إلى عملات بنجاح!`);
    } catch {
      showToast('تعذر تحويل الماسات (الحد الأدنى 100 ماسة).', 'error');
    }
  };

  const handleTransferCoins = async (recipientUid: string, amount: number, note: string) => {
    if (!userProfile) return;
    if (userProfile.coins < amount) {
      showToast('رصيد العملات غير كافٍ للتحويل.', 'error');
      return;
    }
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('transfer_coins_tx', {
        p_recipient_uid: recipientUid,
        p_amount: amount,
        p_note: note,
      });
      if (rpcError) throw rpcError;
      const result = (rpcData || {}) as { coins?: number; recipientName?: string; txId?: string };
      const nextCoins = typeof result.coins === 'number' ? result.coins : userProfile.coins - amount;
      const recipientName = result.recipientName || 'العضو';
      const newTx: WalletTransaction = {
        id: result.txId || safeId('trf'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'gift',
        amountCoins: -amount,
        amountUsd: Number((amount * 0.01).toFixed(2)),
        description: `تحويل مباشر إلى ${recipientName}${note ? ` — ${note}` : ''}`.slice(0, 200),
        targetName: recipientName,
        status: 'completed',
      };
      setUserProfile((prev) => (prev ? { ...prev, coins: nextCoins } : prev));
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`تم تحويل ${amount.toLocaleString('en-US')} عملة مباشرة إلى ${recipientName}!`);
    } catch {
      showToast('تعذر إتمام التحويل. تحقق من الرصيد والعضو المختار.', 'error');
    }
  };

  const handleClaimDailyReward = async () => {
    if (!userProfile) return;
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('claim_daily_reward_tx');
      if (rpcError) {
        const msg = String(rpcError.message || '');
        if (msg.includes('ALREADY_CLAIMED_TODAY')) {
          showToast('لقد استلمت مكافأتك اليوم بالفعل — عد بعد 20 ساعة!', 'error');
          return;
        }
        throw rpcError;
      }
      const result = (rpcData || {}) as { coins?: number; reward?: number; txId?: string };
      const reward = typeof result.reward === 'number' ? result.reward : 150;
      const nextCoins = typeof result.coins === 'number' ? result.coins : userProfile.coins + reward;
      const newTx: WalletTransaction = {
        id: result.txId || safeId('daily'),
        ownerId: userProfile.uid,
        ownerName: userProfile.displayName,
        type: 'topup',
        amountCoins: reward,
        amountUsd: 0,
        description: `مكافأة الدخول اليومي (+${reward} عملة)`,
        status: 'completed',
      };
      setUserProfile((prev) => (prev ? { ...prev, coins: nextCoins } : prev));
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`مبروك! حصلت على +${reward} عملة مكافأة يومية.`);
    } catch {
      showToast('تعذر استلام المكافأة اليومية الآن.', 'error');
    }
  };

  const handleBuyStoreItem = async (payload: {
    itemType: 'frame' | 'vehicle' | 'badge';
    itemId: string;
    priceCoins: number;
    label: string;
  }) => {
    if (!userProfile) return;
    if (userProfile.coins < payload.priceCoins) {
      showToast('رصيد العملات غير كافٍ لشراء هذا العنصر.', 'error');
      return;
    }
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('buy_store_item_tx', {
        p_item_type: payload.itemType,
        p_item_id: payload.itemId,
        p_price_coins: payload.priceCoins,
        p_label: payload.label,
      });
      if (rpcError) throw rpcError;
      const result = (rpcData || {}) as {
        alreadyOwned?: boolean;
        coins?: number;
        spentCoins?: number;
        txId?: string;
      };
      const key = `${payload.itemType}:${payload.itemId}`;
      setOwnedInventoryKeys((prev) => new Set(prev).add(key));
      if (result.alreadyOwned) {
        showToast('أنت تملك هذا العنصر بالفعل في شنطتك.');
        return;
      }
      const nextCoins = typeof result.coins === 'number' ? result.coins : userProfile.coins - payload.priceCoins;
      const nextSpent = typeof result.spentCoins === 'number' ? result.spentCoins : (userProfile.spentCoins || 0) + payload.priceCoins;
      setUserProfile((prev) =>
        prev
          ? {
              ...prev,
              coins: nextCoins,
              spentCoins: nextSpent,
              avatarFrame: payload.itemType === 'frame' ? (payload.itemId as AvatarFrameId) : prev.avatarFrame,
            }
          : prev,
      );
      setTransactions((prev) => [
        {
          id: result.txId || safeId('store'),
          ownerId: userProfile.uid,
          ownerName: userProfile.displayName,
          type: 'vip',
          amountCoins: -payload.priceCoins,
          amountUsd: Number((payload.priceCoins * 0.01).toFixed(2)),
          description: `شراء من السوق: ${payload.label}`,
          status: 'completed',
        },
        ...prev,
      ]);
      showToast(`مبروك! تم شراء «${payload.label}» وإضافته إلى شنطتك!`);
    } catch {
      showToast('تعذر إتمام الشراء الآن. تحقق من رصيدك.', 'error');
    }
  };

  const handleEquipFrame = async (frameId: AvatarFrameId) => {
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'users', userProfile.uid), {
        avatarFrame: frameId,
        updatedAt: serverTimestamp(),
      });
      const nextProfile: UserProfile = { ...userProfile, avatarFrame: frameId };
      setUserProfile(nextProfile);
      void syncPublicProfile(nextProfile);
      showToast('تم تجهيز الإطار الجديد على صورتك الشخصية!');
    } catch {
      showToast('تعذر تجهيز الإطار.', 'error');
    }
  };

  const handleSubmitReport = async (
    targetType: 'room' | 'moment' | 'user',
    targetId: string,
    targetTitle: string,
    reason: string,
  ) => {
    if (!userProfile) {
      void handleSignIn();
      return;
    }
    const reportId = safeId('rep');
    try {
      await setDoc(doc(db, 'reports', reportId), {
        id: reportId,
        reporterId: userProfile.uid,
        reporterName: userProfile.displayName,
        targetType,
        targetId,
        targetTitle: targetTitle.slice(0, 120),
        reason: reason.slice(0, 240),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('تم استلام البلاغ بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
    }
  };

  const userWealth = calcWealthLevel(userProfile?.spentCoins || 0);

  const pendingFriendCount = useMemo(
    () =>
      userProfile
        ? friendRequests.filter((r) => r.toUid === userProfile.uid && r.status === 'pending').length
        : 0,
    [friendRequests, userProfile],
  );

  return (
    <div dir="rtl" className="min-h-screen bg-[#090A0F] text-[#F8FAFC] flex flex-col">
      <TopNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'friends') setFriendsSubTab('chats');
        }}
        userProfile={userProfile}
        pendingFriendCount={pendingFriendCount}
        onPrimaryAction={handlePrimaryAction}
        onQuickCreateVoice={() => {
          setGoLiveOpen(true);
        }}
        onQuickCreateMoment={() => {
          setActiveTab('moments');
          setMomentCreateTick((t) => t + 1);
        }}
        onQuickOpenCalls={() => {
          setFriendsSubTab('calls');
          setActiveTab('friends');
        }}
        onClearAllNotifications={() => {
          if (!userProfile) return;
          const personalIds = appNotifs
            .filter((n) => n.target_uid === userProfile.uid)
            .map((n) => n.id);
          setAppNotifs((prev) => prev.filter((n) => n.target_uid !== userProfile.uid));
          if (personalIds.length > 0) {
            void supabase.from('app_notifications').delete().in('id', personalIds);
          }
        }}
        notifications={[
          // Official Admin Notifications, Follow Alerts, Room-Live Alerts & Announcements
          ...appNotifs.map((n) => ({
            id: `appn-${n.id}`,
            text: n.title,
            subtitle: n.body || n.sender_label,
            onAction: () => {
              // Auto-delete personal targeted notifications once read/opened to keep DB & memory light
              if (userProfile && n.target_uid === userProfile.uid) {
                setAppNotifs((prev) => prev.filter((item) => item.id !== n.id));
                void supabase.from('app_notifications').delete().eq('id', n.id);
              }
            },
            badge:
              n.kind === 'purchase'
                ? 'شراء جديد'
                : n.kind === 'trend'
                  ? 'ترند 🔥'
                  : n.target_uid
                    ? 'خاص من الإدارة'
                    : n.sender_label,
            isLive: n.kind === 'trend',
            tab: (n.kind === 'purchase' ? 'wallet' : 'voice') as NavTab,
          })),
          // Active Trending Boosted Rooms alert
          ...allRooms
            .filter((r) => getTrendingRemainingMinutes(r.trendingUntil) > 0)
            .slice(0, 3)
            .map((r) => {
              const mins = getTrendingRemainingMinutes(r.trendingUntil);
              return {
                id: `trend-room-${r.id}`,
                text: `🔥 ترند الآن: ${r.title}`,
                subtitle: `${r.hostName} · متبقي ${mins} دقيقة`,
                badge: `${r.viewerCount.toLocaleString('en-US')} مستمع`,
                coverUrl: r.coverUrl || r.hostAvatar || '',
                isLive: true,
                tab: 'voice' as NavTab,
                onAction: () => handleEnterRoom(r),
              };
            }),
          // Live rooms opened by friends or followed hosts (with owner background + listener count)
          ...persistedRooms
            .filter((r) => {
              if (!userProfile || !r.isLive || r.hostId === userProfile.uid) return false;
              const isFriend = friendRequests.some(
                (fr) =>
                  fr.status === 'accepted' &&
                  ((fr.fromUid === userProfile.uid && fr.toUid === r.hostId) ||
                    (fr.toUid === userProfile.uid && fr.fromUid === r.hostId)),
              );
              return isFriend || followedUids.has(r.hostId);
            })
            .slice(0, 4)
            .map((r) => {
              const hostProf = allProfiles.find((p) => p.uid === r.hostId);
              const ownerCover = hostProf?.coverUrl || r.coverUrl || hostProf?.photoURL || r.hostAvatar;
              return {
                id: `live-${r.id}`,
                text: `${r.hostName} فتح غرفة مباشرة الآن`,
                subtitle: r.title,
                badge: `${r.viewerCount.toLocaleString('en-US')}`,
                coverUrl: ownerCover,
                isLive: true,
                tab: 'voice' as NavTab,
                onAction: () => handleEnterRoom(r),
              };
            }),
          ...friendRequests
            .filter((r) => userProfile && r.toUid === userProfile.uid && r.status === 'pending')
            .map((r) => ({
              id: `fr-${r.id}`,
              text: `طلب صداقة جديد من ${r.fromName}`,
              coverUrl: r.fromAvatar,
              tab: 'friends' as NavTab,
            })),
          ...transactions
            .filter((t) => t.amountCoins > 0)
            .slice(0, 3)
            .map((t) => ({
              id: `tx-${t.id}`,
              text: t.description,
              tab: 'wallet' as NavTab,
            })),
        ]}
      />

      {announcement?.active && announcement.message && (
        <div className="bg-[#171216] border-b border-[#F43F5E]/25 px-4 py-2 text-center">
          <p className="text-xs text-[#FDA4AF] inline-flex items-center gap-2">
            <Megaphone className="w-3.5 h-3.5 shrink-0" />
            <span>{announcement.message}</span>
          </p>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-sm font-medium border shadow-lg backdrop-blur-md whitespace-nowrap ${
            toast.tone === 'error'
              ? 'bg-[#2A1016]/95 border-[#F43F5E]/40 text-[#FDA4AF]'
              : 'bg-[#11131B]/95 border-white/15 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-3 sm:px-5 md:px-6 pt-3 md:pt-6 pb-24 md:pb-12 space-y-6 md:space-y-8">
        {(activeTab === 'voice' || activeTab === 'live') && (
          <section className="space-y-4 md:space-y-6">
            {/* Compact luxury voice hero banner (single-row on mobile so rooms appear above the fold) */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-[#171219] via-[#0F121B] to-[#0B0E17] border border-white/[0.07] px-3.5 py-3 md:px-6 md:py-4">
              <div className="pointer-events-none absolute -top-20 -right-16 w-48 h-48 rounded-full bg-[#F59E0B]/12 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-20 -left-16 w-52 h-52 rounded-full bg-[#F43F5E]/10 blur-3xl" />
              <div className="relative flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-[10px] font-bold text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      مباشر
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums truncate">
                      {allRooms.length} غرفة · {allRooms.reduce((s, r) => s + (r.viewerCount || 0), 0).toLocaleString('en-US')} مستمع
                    </span>
                  </div>
                  <h1 className="text-base sm:text-xl md:text-2xl font-extrabold font-display text-white tracking-tight truncate">
                    مجالس موج الصوتية
                  </h1>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('rankings')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[36px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-[#FCD34D] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>المتصدرون</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrimaryAction}
                    className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 min-h-[36px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] hover:brightness-110 text-white text-xs font-bold cursor-pointer whitespace-nowrap shadow-md shadow-[#F43F5E]/20 transition-all"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>افتح غرفة</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Top Search Bar (always visible on mobile & desktop) + Category pills */}
            <div className="space-y-2">
              <div className="relative w-full">
                <Search className="w-4 h-4 text-amber-400/80 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={roomSearch}
                  onChange={(e) => setRoomSearch(e.target.value)}
                  placeholder="ابحث باسم الغرفة أو المضيف أو رقم الـ ID..."
                  className="w-full pr-10 pl-9 py-2.5 min-h-[42px] rounded-xl bg-[#11131B] border border-white/[0.1] text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F59E0B]/70 transition-colors"
                />
                {roomSearch && (
                  <button
                    type="button"
                    onClick={() => setRoomSearch('')}
                    aria-label="مسح البحث"
                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center absolute left-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-xs"
                  >
                    ×
                  </button>
                )}
              </div>

              {roomSearch.trim() && (
                <div className="rounded-2xl bg-[#0F121B] border border-amber-400/25 p-2.5 space-y-2 shadow-xl">
                  {matchedSearchUsers.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2 text-[10px] font-bold text-[#FCD34D]">أعضاء مطابقون ({matchedSearchUsers.length})</p>
                      {matchedSearchUsers.map((p) => {
                        const liveHosted = allRooms.find((r) => r.hostId === p.uid);
                        return (
                          <button
                            key={p.uid}
                            type="button"
                            onClick={() => {
                              if (liveHosted) {
                                handleEnterRoom(liveHosted);
                                setRoomSearch('');
                              } else {
                                setInitialDmPeer(p);
                                setFriendsSubTab('chats');
                                setActiveTab('friends');
                                setRoomSearch('');
                              }
                            }}
                            className="w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.08] flex items-center justify-between gap-2 text-right cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={p.photoURL || '/logo-sm.jpg'}
                                alt={p.displayName}
                                className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">{p.displayName}</p>
                                <p dir="ltr" className="text-[10px] font-mono text-amber-300/90 tabular-nums text-right">
                                  ID:{getNumericId(p.uid, p.numericId)}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                liveHosted
                                  ? 'bg-[#F43F5E]/20 text-[#FDA4AF] border border-[#F43F5E]/40'
                                  : 'bg-white/[0.08] text-slate-300'
                              }`}
                            >
                              {liveHosted ? 'بث مباشر · ادخل' : 'مراسلة'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {voiceRooms.length === 0 && matchedSearchUsers.length === 0 && (
                    <div className="py-3 text-center space-y-1.5">
                      <p className="text-xs text-slate-400">لا توجد غرف أو أعضاء مطابقون لـ «{roomSearch.trim()}».</p>
                      <button
                        type="button"
                        onClick={() => setRoomSearch('')}
                        className="text-[11px] font-bold text-[#FCD34D] hover:underline cursor-pointer"
                      >
                        مسح البحث
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5 p-1 bg-[#11131B] rounded-xl border border-white/[0.06] overflow-x-auto">
                {(['all', 'voice', 'pk', 'music', 'gaming', 'talk'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-[#F43F5E] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            </div>

            {voiceRooms.length === 0 ? (
              <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-8 md:p-12 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/30 flex items-center justify-center text-[#F59E0B]">
                  <Mic className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h2 className="text-lg font-bold text-white">لا توجد غرف صوتية نشطة الآن</h2>
                  <p className="text-xs md:text-sm text-slate-400 leading-relaxed">
                    كل الغرف المعروضة هنا حقيقية 100% ومرتبطة بقاعدة البيانات مباشرة. ابدأ أول غرفة صوتية الآن وشارك رابطها مع أصدقائك!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] text-white text-sm font-bold cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>افتح غرفتك الصوتية الآن</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
                {voiceRooms.map((room, roomIdx) => {
                  const occupied = room.seats.filter((s) => Boolean(s.occupiedByUid));
                  const rank = roomIdx + 1;
                  const rankBadgeClass =
                    rank === 1
                      ? 'bg-gradient-to-l from-amber-400 to-yellow-300 text-slate-950 shadow-md shadow-amber-500/30'
                      : rank === 2
                        ? 'bg-gradient-to-l from-slate-200 to-slate-400 text-slate-950'
                        : rank === 3
                          ? 'bg-gradient-to-l from-amber-700 to-orange-500 text-white'
                          : '';
                  const hostProfile = allProfiles.find((p) => p.uid === room.hostId);
                  const hostVip: VipTier = hostProfile?.vipTier || 'none';
                  const vipStyle = hostVip !== 'none' ? VIP_STYLES[hostVip] : null;
                  const defaultVipFrame: AvatarFrameId =
                    hostVip === 'emperor'
                      ? 'crimson'
                      : hostVip === 'king' || hostVip === 'prince'
                        ? 'gold'
                        : hostVip === 'knight'
                          ? 'sapphire'
                          : 'none';
                  const hostFrame: AvatarFrameId =
                    hostProfile?.avatarFrame && hostProfile.avatarFrame !== 'none'
                      ? hostProfile.avatarFrame
                      : defaultVipFrame;
                  const hostAvatar = hostProfile?.photoURL || room.hostAvatar || '';
                  const showHostCrown = hostVip === 'king' || hostVip === 'emperor';

                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => handleEnterRoom(room)}
                      className={`text-right group rounded-2xl overflow-hidden border transition-all duration-300 hover:-translate-y-0.5 cursor-pointer flex flex-col ${
                        vipStyle
                          ? `${vipStyle.cardClass} ${vipStyle.glowShadow}`
                          : 'bg-[#0F121B] border-white/[0.07] hover:border-[#F59E0B]/35'
                      }`}
                    >
                      <div className="relative h-28 sm:h-36 w-full overflow-hidden bg-black">
                        <MediaImage
                          src={room.coverUrl}
                          alt={room.title}
                          fallbackTitle={room.hostName}
                          fetchPriority={roomIdx === 0 ? 'high' : 'auto'}
                          loading={roomIdx < 2 ? 'eager' : 'lazy'}
                          className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#07090F] via-[#07090F]/40 to-black/15" />
                        <div className="absolute top-2 right-2 left-2 flex items-center justify-between gap-1 text-[10px] text-white">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {/* Gorgeous glowing room icon badge */}
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 shadow-md border border-white/25 ${
                                room.isPk
                                  ? 'bg-gradient-to-tr from-rose-600 to-amber-500 text-white shadow-rose-500/40'
                                  : 'bg-gradient-to-tr from-[#F59E0B] via-[#F43F5E] to-[#E11D48] text-white shadow-amber-500/35'
                              }`}
                            >
                              {room.isPk ? (
                                <Swords className="w-3.5 h-3.5" />
                              ) : (
                                <Mic className="w-3.5 h-3.5" />
                              )}
                            </span>
                            {getTrendingRemainingMinutes(room.trendingUntil) > 0 ? (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-l from-orange-500 to-rose-500 text-white text-[9px] font-extrabold tabular-nums shrink-0 shadow-md shadow-orange-500/40">
                                <Flame className="w-2.5 h-2.5" />
                                ترند {getTrendingRemainingMinutes(room.trendingUntil)}د
                              </span>
                            ) : rank <= 3 ? (
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-extrabold tabular-nums shrink-0 ${rankBadgeClass}`}
                              >
                                <Trophy className="w-2.5 h-2.5" />
                                #{rank}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="inline-flex items-center gap-0.5 bg-orange-500/25 border border-orange-400/40 backdrop-blur-sm px-1.5 py-0.5 rounded-md tabular-nums text-[9px] font-extrabold text-orange-200">
                              <Flame className="w-2.5 h-2.5 text-orange-400" />
                              {formatHeatScore(calcRoomHeat(room))}
                            </span>
                            <span className="inline-flex items-center gap-1 bg-black/65 backdrop-blur-sm px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                              <span className="inline-flex items-end gap-[2px] h-2" aria-hidden="true">
                                <span className="w-[2px] h-full bg-[#F43F5E] rounded-full animate-pulse" />
                                <span className="w-[2px] h-2/3 bg-[#F59E0B] rounded-full animate-pulse" style={{ animationDelay: '0.15s' }} />
                                <span className="w-[2px] h-full bg-[#F43F5E] rounded-full animate-pulse" style={{ animationDelay: '0.3s' }} />
                              </span>
                              <span className="text-[10px] font-bold">{room.viewerCount.toLocaleString('en-US')}</span>
                            </span>
                          </div>
                        </div>
                        <div className="absolute bottom-2 inset-x-2 sm:bottom-2.5 sm:inset-x-2.5 flex items-end gap-2">
                          <FramedAvatar
                            src={hostAvatar}
                            name={room.hostName}
                            frame={hostFrame}
                            size="sm"
                            showCrown={showHostCrown}
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1 text-[11px] font-bold">
                              <span
                                className={`truncate ${
                                  vipStyle ? vipStyle.titleClass : 'text-[#F59E0B]'
                                }`}
                              >
                                {room.hostName}
                              </span>
                              {hostProfile?.isVerified && (
                                <BadgeCheck className="w-3 h-3 text-sky-400 shrink-0" />
                              )}
                              {room.isLocked && <Lock className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
                            </div>
                            <h2
                              className={`text-xs sm:text-sm font-bold font-display line-clamp-1 ${
                                vipStyle ? vipStyle.titleClass : 'text-white'
                              }`}
                            >
                              {room.title}
                            </h2>
                          </div>
                        </div>
                      </div>

                      <div className="px-2.5 py-2 sm:p-3 flex items-center justify-between gap-2 mt-auto">
                        <div className="hidden sm:flex items-center -space-x-2 space-x-reverse">
                          {occupied.slice(0, 4).map((seat) => {
                            const seatProfile = allProfiles.find((p) => p.uid === seat.occupiedByUid);
                            const seatVip: VipTier = seatProfile?.vipTier || 'none';
                            const seatFrame: AvatarFrameId =
                              seat.occupiedByFrame && seat.occupiedByFrame !== 'none'
                                ? seat.occupiedByFrame
                                : seatProfile?.avatarFrame && seatProfile.avatarFrame !== 'none'
                                  ? seatProfile.avatarFrame
                                  : seatVip === 'emperor'
                                    ? 'crimson'
                                    : seatVip === 'king' || seatVip === 'prince'
                                      ? 'gold'
                                      : seatVip === 'knight'
                                        ? 'sapphire'
                                        : 'none';
                            return (
                              <FramedAvatar
                                key={seat.seatIndex}
                                src={seatProfile?.photoURL || seat.occupiedByAvatar}
                                name={seat.occupiedByName}
                                frame={seatFrame}
                                size="xs"
                                showCrown={seatVip === 'king' || seatVip === 'emperor'}
                              />
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto text-[10px] sm:text-xs text-slate-300 tabular-nums">
                          <span>{occupied.length}/9</span>
                          <span className="inline-flex items-center gap-0.5 text-[#F59E0B] font-semibold">
                            <Diamond className="w-3 h-3" />
                            {room.diamondsEarned.toLocaleString('en-US')}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {(activeTab === 'friends' || activeTab === 'calls') && (
          <FriendsChatView
            userProfile={userProfile}
            allProfiles={allProfiles}
            friendRequests={friendRequests}
            dmThreads={dmThreads}
            onlineUsers={onlineUsers}
            callHistory={callHistory}
            myStatus={effectivePresenceStatus}
            activeCallBusy={Boolean(activeCall)}
            initialSubTab={activeTab === 'calls' ? 'calls' : friendsSubTab}
            initialDmPeer={initialDmPeer}
            onClearInitialDmPeer={() => setInitialDmPeer(null)}
            onRequireAuth={() => void handleSignIn()}
            onUpdateDmPrivacy={handleUpdateDmPrivacy}
            onSendFriendRequest={handleSendFriendRequest}
            onRespondFriendRequest={handleRespondFriendRequest}
            onRemoveFriend={handleRemoveFriend}
            onToggleAvailability={() => setManualBusy((v) => !v)}
            onStartCall={(peer) => void handleStartCall(peer)}
            onRefreshHistory={() => void loadCallHistory()}
          />
        )}

        {ludoVisited && (
          <div className={activeTab === 'ludo' ? 'block' : 'hidden'}>
            <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">جاري تحميل لعبة لودو...</div>}>
              <LudoGameView
              userProfile={userProfile}
              allProfiles={allProfiles}
              initialRoomId={initialLudoRoomId}
              onConsumeInitialRoom={() => {
                setInitialLudoRoomId(null);
                if (typeof window !== 'undefined' && window.location.search) {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              }}
              onActiveMatchChange={setLudoBgState}
              onRequireAuth={() => void handleSignIn()}
            onInviteFriend={async (friend, ludoRoomId, roomTitle) => {
              if (!userProfile) return;
              const threadId = pairThreadId(userProfile.uid, friend.uid);
              const inviteUrl = `${window.location.origin}/?tab=ludo&room=${ludoRoomId}`;
              const text = `🎲 تعال العب معي لودو في طاولة «${roomTitle}»!\n${inviteUrl}`;
              await setDoc(
                doc(db, 'dmThreads', threadId),
                {
                  participantUids: [userProfile.uid, friend.uid],
                  participantMap: {
                    [userProfile.uid]: {
                      uid: userProfile.uid,
                      displayName: userProfile.displayName,
                      username: userProfile.username || deriveUsername(userProfile.displayName, userProfile.uid),
                      photoURL: userProfile.photoURL || '',
                      vipTier: userProfile.vipTier,
                    },
                    [friend.uid]: {
                      uid: friend.uid,
                      displayName: friend.displayName,
                      username: friend.username || deriveUsername(friend.displayName, friend.uid),
                      photoURL: friend.photoURL || '',
                      vipTier: friend.vipTier,
                    },
                  },
                  lastMessage: `🎲 دعوة للعب لودو: ${roomTitle}`,
                  lastSenderId: userProfile.uid,
                  updatedAt: serverTimestamp(),
                },
                { merge: true },
              );
              await setDoc(doc(db, 'dmMessages', safeId('ludo-inv')), {
                threadId,
                senderId: userProfile.uid,
                senderName: userProfile.displayName,
                text,
                createdAt: serverTimestamp(),
              });
              showToast(`تمت دعوة ${friend.displayName} لطاولة اللودو!`);
            }}
          />
            </Suspense>
          </div>
        )}

        {activeTab === 'moments' && (
          <MomentsView
            moments={allMoments}
            liveRooms={persistedRooms}
            onEnterRoom={handleEnterRoom}
            userProfile={userProfile}
            onRequireAuth={() => void handleSignIn()}
            onLikeMoment={handleLikeMoment}
            onGiftMoment={handleGiftMoment}
            onCreateMoment={handleCreateMoment}
            onDeleteMoment={handleDeleteMoment}
            autoOpenCreateTick={momentCreateTick}
          />
        )}

        {activeTab === 'rankings' && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">جاري تحميل المتصدرين...</div>}>
            <RankingsView
              userProfile={userProfile}
              allProfiles={allProfiles}
              allRooms={allRooms}
              onRequireAuth={() => void handleSignIn()}
              onUpdateProfile={handleUpdateProfile}
            />
          </Suspense>
        )}

        {activeTab === 'profile' && (
          <ProfileView
            userProfile={userProfile}
            moments={allMoments}
            giftCatalog={giftCatalog}
            ownedInventoryKeys={ownedInventoryKeys}
            onRequireAuth={() => void handleSignIn()}
            onUpdateFullProfile={handleUpdateFullProfile}
            onOpenWallet={() => setActiveTab('wallet')}
            onOpenRankings={() => setActiveTab('rankings')}
            onOpenFriends={() => {
              setFriendsSubTab('friends');
              setActiveTab('friends');
            }}
            onUploadPhoto={() => {
              setActiveTab('moments');
              setMomentCreateTick((t) => t + 1);
            }}
            onStartBroadcast={handlePrimaryAction}
            onSignOut={() => void handleSignOut()}
            onOpenLegal={(t) => {
              setLegalLang('en');
              setLegalTab(t);
            }}
            onContactSupport={() => {
              setInitialDmPeer({
                uid: 'official_mawj',
                displayName: 'إدارة موج لايف',
                username: 'mawj_official',
                photoURL: '/logo-sm.jpg',
                vipTier: 'emperor',
                isVerified: true,
                dmPrivacy: 'everyone',
              });
              setFriendsSubTab('chats');
              setActiveTab('friends');
            }}
          />
        )}

        {activeTab === 'wallet' && (
          <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">جاري تحميل المحفظة...</div>}>
            <WalletVipView
              userProfile={userProfile}
              allProfiles={allProfiles}
              transactions={transactions}
              onRequireAuth={() => void handleSignIn()}
              onBackToProfile={() => setActiveTab('profile')}
              onTopUp={handleTopUp}
              onPurchaseVip={handlePurchaseVip}
              onRequestPayout={handleRequestPayout}
              onClaimDailyReward={handleClaimDailyReward}
              ownedInventoryKeys={ownedInventoryKeys}
              onBuyStoreItem={handleBuyStoreItem}
              onEquipFrame={handleEquipFrame}
            />
          </Suspense>
        )}
      </main>

      {/* Pure consumer footer — zero admin links or routes */}
      <footer className="hidden md:block border-t border-white/[0.06] py-6">
        <div className="max-w-[1360px] mx-auto px-6 flex items-center justify-between text-xs text-slate-500">
          <span>موج لايف · منصة الصور والمجالس الصوتية التفاعلية</span>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => setActiveTab('voice')} className="hover:text-slate-300 cursor-pointer">
              الغرف الصوتية
            </button>
            <button
              type="button"
              onClick={() => {
                setFriendsSubTab('chats');
                setActiveTab('friends');
              }}
              className="hover:text-slate-300 cursor-pointer"
            >
              الأصدقاء والدردشة
            </button>
            <button type="button" onClick={() => setActiveTab('moments')} className="hover:text-slate-300 cursor-pointer">
              اللحظات
            </button>
            <button type="button" onClick={() => setActiveTab('rankings')} className="hover:text-slate-300 cursor-pointer">
              المتصدرون
            </button>
            <button type="button" onClick={() => setActiveTab('profile')} className="hover:text-slate-300 cursor-pointer">
              حسابي
            </button>
            <button type="button" onClick={() => setActiveTab('wallet')} className="hover:text-slate-300 cursor-pointer">
              المحفظة و VIP
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalLang('ar');
                setLegalTab('terms');
              }}
              className="hover:text-slate-300 cursor-pointer"
            >
              الشروط والأحكام
            </button>
            <button
              type="button"
              onClick={() => {
                setLegalLang('ar');
                setLegalTab('privacy');
              }}
              className="hover:text-slate-300 cursor-pointer"
            >
              الخصوصية
            </button>
          </div>
        </div>
      </footer>

      {activeRoom && (
        <div className={roomMinimized ? 'hidden' : 'contents'}>
          <VoiceRoomStage
            room={activeRoom}
            roomRank={voiceRooms.findIndex((r) => r.id === activeRoom.id) + 1}
            giftCatalog={giftCatalog}
            userProfile={userProfile}
            followedUids={followedUids}
            ownedInventoryKeys={ownedInventoryKeys}
            shareFriends={
              userProfile
                ? friendRequests
                    .filter((fr) => fr.status === 'accepted')
                    .map((fr) =>
                      fr.fromUid === userProfile.uid
                        ? { uid: fr.toUid, displayName: fr.toName, photoURL: fr.toAvatar }
                        : { uid: fr.fromUid, displayName: fr.fromName, photoURL: fr.fromAvatar },
                    )
                : []
            }
            onShareRoomToFriend={async (room, friend) => {
              if (!userProfile) return;
              const threadId = pairThreadId(userProfile.uid, friend.uid);
              const shareUrl = `${window.location.origin}/r/${encodeURIComponent(room.id)}`;
              const inviteText = `🎙️ تعال انضم معي إلى غرفة "${room.title}" الآن: ${shareUrl}`;
              await setDoc(
                doc(db, 'dmThreads', threadId),
                {
                  id: threadId,
                  participantUids: [userProfile.uid, friend.uid].sort(),
                  participantMap: {
                    [userProfile.uid]: {
                      displayName: userProfile.displayName,
                      photoURL: userProfile.photoURL || '',
                      vipTier: userProfile.vipTier,
                    },
                    [friend.uid]: {
                      displayName: friend.displayName,
                      photoURL: friend.photoURL || '',
                    },
                  },
                  lastMessage: inviteText.slice(0, 120),
                  lastSenderId: userProfile.uid,
                  updatedAt: serverTimestamp(),
                },
                { merge: true },
              );
              const msgId = safeId('dm');
              await setDoc(doc(db, `dmThreads/${threadId}/messages`, msgId), {
                id: msgId,
                threadId,
                senderId: userProfile.uid,
                senderName: userProfile.displayName,
                text: inviteText.slice(0, 480),
                createdAt: serverTimestamp(),
              });
              showToast(`تم إرسال دعوة الغرفة إلى ${friend.displayName} ✨`);
            }}
            onShareRoomToMoments={async (room) => {
              const shareUrl = `${window.location.origin}/r/${encodeURIComponent(room.id)}`;
              await handleCreateMoment({
                caption: `🎙️ مباشر الآن: ${room.title} — ادخل الغرفة الصوتية: ${shareUrl}`.slice(0, 280),
                category: room.category || 'voice',
                mediaUrl: room.coverUrl,
              });
              showToast('تم نشر دعوة الغرفة في اللحظات بنجاح ✨');
            }}
            minimized={roomMinimized}
            onToggleFollow={(uid) => void handleToggleFollow(uid)}
            onDirectCall={(target) => {
              setRoomMinimized(true);
              handleDirectCallFromProfile(target);
            }}
            onMinimize={() => {
              setRoomMinimized(true);
              showToast('تم تصغير الغرفة — ما زلت متصلاً بالصوت والدردشة.');
            }}
            onOpenMessages={() => {
              setRoomMinimized(true);
              setFriendsSubTab('chats');
              setActiveTab('friends');
            }}
            messagesBadgeCount={pendingFriendCount}
            onClose={(notice) => {
              setActiveRoomId(null);
              setRoomMinimized(false);
              if (notice) showToast(notice, 'error');
            }}
            onRequireAuth={() => {
              setRoomMinimized(true);
              void handleSignIn();
            }}
            onUpdateSeats={handleUpdateSeats}
            onSendGift={(room, gift, options) => handleSendGift(room, gift, 'host', options)}
            onSubmitReport={handleSubmitReport}
          />
        </div>
      )}

      {/* Sleek Draggable Floating Mini-Room Player */}
      {ludoBgState.active && activeTab !== 'ludo' && (
        <button
          type="button"
          onClick={() => setActiveTab('ludo')}
          className="fixed bottom-24 left-3 z-[85] inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-gradient-to-l from-[#1C142B] to-[#0F172A] border border-amber-400/60 text-white text-xs font-extrabold shadow-[0_10px_30px_rgba(245,158,11,0.35)] cursor-pointer active:scale-95 transition-transform"
        >
          <span className={`w-2.5 h-2.5 rounded-full ${ludoBgState.isMyTurn ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`} />
          <span>{ludoBgState.isMyTurn ? '🎲 دورك في لودو!' : 'العودة للودو'}</span>
        </button>
      )}
      {activeRoom && roomMinimized && (() => {
        const miniHost = allProfiles.find((p) => p.uid === activeRoom.hostId);
        const miniCoverUrl =
          miniHost?.coverUrl || activeRoom.coverUrl || miniHost?.photoURL || activeRoom.hostAvatar || '';
        return (
          <DraggableMiniRoom
            room={activeRoom}
            coverUrl={miniCoverUrl}
            onExpand={() => setRoomMinimized(false)}
            onClose={() => {
              setActiveRoomId(null);
              setRoomMinimized(false);
              showToast('تم مغادرة الغرفة الصوتية.');
            }}
          />
        );
      })()}

      <GoLiveModal
        open={goLiveOpen}
        isVip={Boolean(userProfile && userProfile.vipTier !== 'none')}
        onClose={() => setGoLiveOpen(false)}
        onSubmit={handleCreateRoom}
      />

      <LegalModal
        tab={legalTab}
        defaultLang={legalLang}
        onClose={() => setLegalTab(null)}
        onSwitchTab={(t) => setLegalTab(t)}
      />

      {/* PIN Lock Gate Modal */}
      {pinGateRoom && (
        <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pinGateInput.trim() === (pinGateRoom.roomPin || '').trim()) {
                const targetId = pinGateRoom.id;
                setPinGateRoom(null);
                setPinGateInput('');
                setPinGateError('');
                setActiveRoomId(targetId);
              } else {
                setPinGateError('الرمز السري غير صحيح، حاول مجدداً.');
              }
            }}
            className="w-full max-w-sm rounded-2xl bg-[#11131B] border border-[#F59E0B]/40 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold font-display text-white inline-flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#FCD34D]" />
                <span>غرفة مقفلة برمز سري</span>
              </h2>
              <button
                type="button"
                onClick={() => setPinGateRoom(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              أدخل الرمز السري للانضمام إلى غرفة «{pinGateRoom.title}».
            </p>
            <input
              type="password"
              dir="ltr"
              autoFocus
              maxLength={12}
              value={pinGateInput}
              onChange={(e) => {
                setPinGateInput(e.target.value);
                setPinGateError('');
              }}
              placeholder="••••"
              className="w-full px-4 py-2.5 rounded-xl bg-[#090A0F] border border-white/15 text-center text-white font-mono tracking-widest focus:outline-none focus:border-[#F59E0B]"
            />
            {pinGateError && <p className="text-xs text-[#FB7185]">{pinGateError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPinGateRoom(null)}
                className="px-4 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 text-xs font-bold cursor-pointer"
              >
                دخول الغرفة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIP-Only Room Gate Modal */}
      {vipGateRoom && (
        <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#11131B] border border-[#A78BFA]/40 p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#8B5CF6]/20 border border-[#A78BFA]/40 flex items-center justify-center text-[#DDD6FE]">
              <Crown className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold font-display text-white">غرفة خاصة بكبار المشتركين</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                غرفة «{vipGateRoom.title}» متاحة فقط لأعضاء{' '}
                <strong className="text-[#FCD34D]">
                  {vipGateRoom.minVipTier ? VIP_LABELS[vipGateRoom.minVipTier] : 'VIP'}
                </strong>{' '}
                وما أعلى.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setVipGateRoom(null);
                  setActiveTab('wallet');
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-sm font-bold cursor-pointer"
              >
                الترقية إلى VIP الآن
              </button>
              <button
                type="button"
                onClick={() => setVipGateRoom(null)}
                className="w-full py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(msg) => {
          if (msg) showToast(msg);
        }}
      />

      {activeCall && (
        <CallOverlay
          call={activeCall}
          direction={callDirection}
          connectionState={callState}
          durationSec={callDurationSec}
          localLevel={callLocalLevel}
          remoteLevel={callRemoteLevel}
          muted={callMuted}
          speakerVolume={callSpeakerVol}
          selectedDeviceId={callDeviceId}
          errorText={callError}
          onAccept={() => void handleAcceptIncomingCall()}
          onReject={() => void handleRejectIncomingCall()}
          onHangUp={() => void handleHangUpCall()}
          onToggleMute={handleToggleCallMute}
          onVolumeChange={handleCallVolumeChange}
          onDeviceChange={(id) => void handleCallDeviceChange(id)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MawjLiveApp />
    </ErrorBoundary>
  );
}
