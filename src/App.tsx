import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  auth,
  onAuthStateChanged,
  signOutAccount,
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
  Coins,
  Crown,
  Diamond,
  Eye,
  Heart,
  Lock,
  LogOut,
  Megaphone,
  Mic,
  Play,
  Radio,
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
  deriveUsername,
  meetsVipTier,
  normalizeUsername,
  pairThreadId,
} from './lib/chatUtils';
import { PROFILE_COVER_PRESETS } from './lib/royalThemes';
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
import { ErrorBoundary } from './components/ErrorBoundary';
import { FriendsChatView, FriendsSubTab } from './components/FriendsChatView';
import { GoLiveModal } from './components/GoLiveModal';
import { LiveRoomStage } from './components/LiveRoomStage';
import { MediaImage } from './components/MediaImage';
import { MomentsView } from './components/MomentsView';
import { ProfileView } from './components/ProfileView';
import { ProfileModalTarget } from './components/PublicProfileModal';
import { RankingsView } from './components/RankingsView';
import { TopNav } from './components/TopNav';
import { AuthModal } from './components/AuthModal';
import { VoiceRoomStage } from './components/VoiceRoomStage';
import { WalletVipView } from './components/WalletVipView';

function MawjLiveApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('live');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [persistedRooms, setPersistedRooms] = useState<LiveRoom[]>([]);
  const [demoRooms, setDemoRooms] = useState<LiveRoom[]>(INITIAL_LIVE_ROOMS);
  const [persistedMoments, setPersistedMoments] = useState<MomentItem[]>([]);
  const [demoMoments, setDemoMoments] = useState<MomentItem[]>(INITIAL_MOMENTS);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [giftCatalog, setGiftCatalog] = useState<VirtualGift[]>(
    GIFT_CATALOG.map((g) => ({ ...g, active: true })),
  );
  const [announcement, setAnnouncement] = useState<AnnouncementBanner | null>(null);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [goLiveOpen, setGoLiveOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [goLiveInitialType, setGoLiveInitialType] = useState<RoomType>('voice');
  const [momentCreateTick, setMomentCreateTick] = useState(0);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [followedUids, setFollowedUids] = useState<Set<string>>(() => new Set());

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
    const merged = [...persistedRooms, ...demoRooms].filter((r) => r.isLive);
    return merged.sort((a, b) => Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)));
  }, [persistedRooms, demoRooms]);

  const liveVideoRooms = useMemo(() => allRooms.filter((r) => r.roomType === 'live'), [allRooms]);
  const voiceRooms = useMemo(() => allRooms.filter((r) => r.roomType === 'voice'), [allRooms]);
  const filteredLiveRooms = useMemo(() => {
    if (categoryFilter === 'all') return liveVideoRooms;
    if (categoryFilter === 'pk') return liveVideoRooms.filter((r) => r.isPk || r.category === 'pk');
    return liveVideoRooms.filter((r) => r.category === categoryFilter);
  }, [liveVideoRooms, categoryFilter]);

  const featuredRoom = liveVideoRooms[0] || INITIAL_LIVE_ROOMS[0];
  const allMoments = useMemo(() => [...persistedMoments, ...demoMoments], [persistedMoments, demoMoments]);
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
      const isHost = Boolean(userProfile && room.hostId === userProfile.uid);
      const isMod = Boolean(userProfile && (room.moderatorUids || []).includes(userProfile.uid));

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
    isLocked: boolean;
    roomPin?: string;
    minVipTier: VipTier;
  }) => {
    if (!userProfile) return;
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
      notice: '',
      isLive: true,
      isPk: payload.isPk,
      isFeatured: false,
      viewerCount: 1,
      likesCount: 0,
      diamondsEarned: 0,
      pkOpponentName: payload.pkOpponentName || '',
      pkOpponentAvatar: payload.isPk ? INITIAL_LIVE_ROOMS[0].pkOpponentAvatar || payload.coverUrl : '',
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
    };

    try {
      await setDoc(doc(db, 'liveRooms', roomId), {
        ...newRoom,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPersistedRooms((prev) => [{ ...newRoom, isDemo: false }, ...prev]);
      setActiveRoomId(roomId);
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

    const nextCoins = userProfile.coins - totalCoins;
    const nextSpent = (userProfile.spentCoins || 0) + totalCoins;
    const txId = safeId('tx');
    const newTx: WalletTransaction = {
      id: txId,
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

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', userProfile.uid), {
        coins: nextCoins,
        spentCoins: nextSpent,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', txId), { ...newTx, createdAt: serverTimestamp() });

      if (!room.isDemo) {
        const roomUpdates: Record<string, unknown> = {
          diamondsEarned: increment(calcGiftEarning(totalCoins, GIFT_EARNING_RATE)),
          updatedAt: serverTimestamp(),
        };
        if (room.isPk) {
          if (pkTarget === 'opponent') roomUpdates.pkOpponentScore = increment(totalCoins);
          else roomUpdates.pkHostScore = increment(totalCoins);
        }
        batch.update(doc(db, 'liveRooms', room.id), roomUpdates);
      }

      await batch.commit();

      const nextProfile: UserProfile = { ...userProfile, coins: nextCoins, spentCoins: nextSpent };
      setUserProfile(nextProfile);
      setTransactions((prev) => [newTx, ...prev]);
      void syncPublicProfile(nextProfile);

      const earnedTotal = calcGiftEarning(totalCoins, GIFT_EARNING_RATE);
      if (!room.isDemo) {
        const perTargetDiamonds = calcGiftEarning(gift.coins * qty, GIFT_EARNING_RATE);
        for (const target of targets) {
          if (!target.uid || target.uid === userProfile.uid) continue;
          try {
            const targetPubRef = doc(db, 'publicProfiles', target.uid);
            const targetPubSnap = await getDoc(targetPubRef);
            if (targetPubSnap.exists()) {
              await updateDoc(targetPubRef, {
                diamonds: increment(perTargetDiamonds),
                [`receivedGifts.${gift.id}`]: increment(qty),
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // best-effort recipient gift wall update
          }
        }
      }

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

      if (room.isDemo) setDemoRooms((prev) => prev.map(patchRoom));
      else setPersistedRooms((prev) => prev.map(patchRoom));

      showToast(
        qty > 1
          ? `تم إرسال ×${qty} ${gift.name} إلى ${recipientLabel} (ربح المستلم +${earnedTotal} ماسة = 20%).`
          : `تم إرسال ${gift.name} إلى ${recipientLabel} (ربح المستلم +${earnedTotal} ماسة = 20%).`,
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'transactions');
      return false;
    }
  };

  const handleLikeRoom = async (room: LiveRoom) => {
    const patch = (r: LiveRoom) => (r.id === room.id ? { ...r, likesCount: r.likesCount + 1 } : r);
    if (room.isDemo) {
      setDemoRooms((prev) => prev.map(patch));
      return;
    }
    setPersistedRooms((prev) => prev.map(patch));
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `liveRooms/${room.id}`);
    }
  };

  const handleUpdateSeats = async (room: LiveRoom, seats: VoiceSeat[]) => {
    const patch = (r: LiveRoom) => (r.id === room.id ? { ...r, seats } : r);
    if (room.isDemo) {
      setDemoRooms((prev) => prev.map(patch));
      return;
    }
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
    const patch = (m: MomentItem) => (m.id === moment.id ? { ...m, likesCount: m.likesCount + 1 } : m);
    if (moment.isDemo) {
      setDemoMoments((prev) => prev.map(patch));
      return;
    }
    setPersistedMoments((prev) => prev.map(patch));
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'moments', moment.id), {
        likesCount: increment(1),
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
      if (moment.isDemo) setDemoMoments((prev) => prev.map(patch));
      else setPersistedMoments((prev) => prev.map(patch));
      showToast(`تم إرسال وردة حمراء إلى ${moment.authorName} (ربح +${earnedDiamonds} ماسة = 20%).`);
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

      showToast(isFollowing ? 'تم إلغاء المتابعة.' : 'تمت المتابعة بنجاح.');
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
    const nextCoins = userProfile.coins + added;
    const txId = safeId('topup');
    const newTx: WalletTransaction = {
      id: txId,
      ownerId: userProfile.uid,
      ownerName: userProfile.displayName,
      type: 'topup',
      amountCoins: added,
      amountUsd: pack.priceUsd,
      description: `شحن ${pack.label} (${added.toLocaleString('en-US')} عملة)`,
      status: 'completed',
    };
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', userProfile.uid), {
        coins: nextCoins,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', txId), { ...newTx, createdAt: serverTimestamp() });
      await batch.commit();
      setUserProfile((prev) => (prev ? { ...prev, coins: nextCoins } : prev));
      setTransactions((prev) => [newTx, ...prev]);
      showToast(`تمت إضافة ${added.toLocaleString('en-US')} عملة إلى محفظتك.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'transactions');
    }
  };

  const handlePurchaseVip = async (tier: VipTierConfig) => {
    if (!userProfile) return;
    if (userProfile.coins < tier.priceCoins) {
      showToast('رصيد العملات غير كافٍ لتفعيل هذه العضوية.', 'error');
      return;
    }
    const nextCoins = userProfile.coins - tier.priceCoins;
    const nextSpent = (userProfile.spentCoins || 0) + tier.priceCoins;
    const txId = safeId('vip');
    const newTx: WalletTransaction = {
      id: txId,
      ownerId: userProfile.uid,
      ownerName: userProfile.displayName,
      type: 'vip',
      amountCoins: -tier.priceCoins,
      amountUsd: Number((tier.priceCoins * 0.01).toFixed(2)),
      description: `تفعيل ${tier.name} ومركبة ${tier.vehicleName}`,
      status: 'completed',
    };
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', userProfile.uid), {
        coins: nextCoins,
        spentCoins: nextSpent,
        vipTier: tier.id,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', txId), { ...newTx, createdAt: serverTimestamp() });
      await batch.commit();
      const nextProfile: UserProfile = {
        ...userProfile,
        coins: nextCoins,
        spentCoins: nextSpent,
        vipTier: tier.id,
      };
      setUserProfile(nextProfile);
      setTransactions((prev) => [newTx, ...prev]);
      void syncPublicProfile(nextProfile);
      showToast(`مبروك! تم تفعيل ${tier.name} بنجاح.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'users');
    }
  };

  const handleRequestPayout = async (payload: {
    diamondsAmount: number;
    method: string;
  }) => {
    if (!userProfile) return;
    const requestId = safeId('pay');
    const usdAmount = Number((payload.diamondsAmount * 0.005).toFixed(2));
    const newRequest: PayoutRequest = {
      id: requestId,
      ownerId: userProfile.uid,
      creatorName: userProfile.displayName,
      diamondsAmount: payload.diamondsAmount,
      usdAmount,
      method: payload.method,
      status: 'pending',
    };
    try {
      await setDoc(doc(db, 'payoutRequests', requestId), {
        ...newRequest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('تم إرسال طلب السحب للمراجعة.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `payoutRequests/${requestId}`);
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
          setGoLiveInitialType('voice');
          setGoLiveOpen(true);
        }}
        onQuickCreateLive={() => {
          setGoLiveInitialType('live');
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

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 md:px-6 pt-6 pb-24 md:pb-12 space-y-10">
        {userProfile && (
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-white/[0.06] text-xs text-slate-300">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-semibold text-white">{userProfile.displayName}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#F59E0B] tabular-nums">
                <Coins className="w-3.5 h-3.5" />
                {userProfile.coins.toLocaleString('en-US')} عملة
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-sky-400 tabular-nums">
                <Diamond className="w-3.5 h-3.5" />
                {userProfile.diamonds.toLocaleString('en-US')} ماسة
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-slate-300">
                <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
                {VIP_LABELS[userProfile.vipTier]} · Lv.{userWealth.level}
              </span>
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className="inline-flex items-center gap-1.5 text-[#F59E0B] hover:text-[#FCD34D] transition-colors cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>المحفظة و VIP</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span>ملفي</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'live' && (
          <div className="space-y-10">
            <section className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-6 items-stretch">
              <div className="relative rounded-2xl overflow-hidden bg-[#11131B] min-h-[340px] lg:min-h-[420px] border border-white/[0.08] group">
                <MediaImage
                  src={featuredRoom.coverUrl}
                  alt={featuredRoom.title}
                  fallbackTitle={featuredRoom.hostName}
                  className="w-full h-full object-cover lg:h-full group-hover:scale-[1.02] transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/15" />
                <div className="absolute bottom-0 inset-x-0 p-6 md:p-8 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-200">
                    <span className="text-[#FDA4AF] font-semibold">
                      {featuredRoom.isPk ? 'تحدي PK مباشر' : 'بث مباشر الآن'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredRoom.hostName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {featuredRoom.viewerCount.toLocaleString('en-US')} مشاهد
                    </span>
                  </div>
                  <h1 className="text-2xl md:text-4xl font-bold font-display text-white leading-tight max-w-2xl balance-text">
                    {featuredRoom.title}
                  </h1>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => handleEnterRoom(featuredRoom)}
                      className="inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>دخول البث المباشر</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-6 flex flex-col justify-between gap-6">
                <div className="space-y-2">
                  <h2 className="text-xl font-bold font-display text-white">
                    جولات PK الساخنة الليلة
                  </h2>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    ادعم مضيفك المفضل بالهدايا الفورية لرفع نقاطه وحسم التحدي قبل انتهاء العد التنازلي.
                  </p>
                </div>

                <div className="space-y-4">
                  {liveVideoRooms.slice(0, 3).map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => handleEnterRoom(room)}
                      className="w-full text-right flex items-center gap-3.5 py-2.5 border-b border-white/[0.06] last:border-b-0 hover:bg-white/[0.02] transition-colors cursor-pointer rounded-lg px-2"
                    >
                      <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0 bg-black">
                        <MediaImage
                          src={room.coverUrl}
                          alt={room.hostName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{room.title}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>{room.hostName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {room.viewerCount.toLocaleString('en-US')} مشاهد
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="grid grid-cols-2 gap-4 flex-1">
                    <div>
                      <p className="text-xs text-slate-400">بثوث مباشرة</p>
                      <p className="text-xl font-bold font-display text-white tabular-nums">
                        {allRooms.length}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">إجمالي المشاهدين</p>
                      <p className="text-xl font-bold font-display text-[#F59E0B] tabular-nums">
                        {allRooms.reduce((s, r) => s + r.viewerCount, 0).toLocaleString('en-US')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('rankings')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-xs font-medium text-[#F59E0B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>المتصدرون</span>
                  </button>
                </div>
              </div>
            </section>

            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <h2 className="text-xl font-bold font-display text-white">اكتشف البثوث المباشرة</h2>
                <div className="flex items-center gap-1 p-1 bg-[#11131B] rounded-xl border border-white/[0.06] overflow-x-auto">
                  {(['all', 'pk', 'music', 'gaming', 'talk'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {filteredLiveRooms.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => handleEnterRoom(room)}
                    className="text-right group rounded-2xl overflow-hidden bg-[#11131B] border border-white/[0.08] hover:border-white/20 transition-colors cursor-pointer flex flex-col"
                  >
                    <div className="relative aspect-[3/4] overflow-hidden bg-black">
                      <MediaImage
                        src={room.coverUrl}
                        alt={room.title}
                        fallbackTitle={room.hostName}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/25" />
                      <div className="absolute top-3 right-3 left-3 flex items-center justify-between text-xs text-white">
                        <span className="inline-flex items-center gap-1 bg-black/65 backdrop-blur-sm px-2.5 py-1 rounded-md">
                          {room.isPk ? (
                            <>
                              <Swords className="w-3.5 h-3.5 text-[#F43F5E]" />
                              <span>PK</span>
                            </>
                          ) : (
                            <>
                              <Radio className="w-3.5 h-3.5 text-[#F43F5E]" />
                              <span>مباشر</span>
                            </>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 bg-black/65 backdrop-blur-sm px-2.5 py-1 rounded-md tabular-nums">
                          <Eye className="w-3.5 h-3.5" />
                          {room.viewerCount.toLocaleString('en-US')}
                        </span>
                      </div>
                      <div className="absolute bottom-3 inset-x-3 space-y-1">
                        <p className="text-xs text-slate-200">
                          {room.hostName} · {CATEGORY_LABELS[room.category]}
                        </p>
                        <h3 className="text-sm font-bold text-white leading-snug line-clamp-2">
                          {room.title}
                        </h3>
                      </div>
                    </div>
                    <div className="px-4 py-3 flex items-center justify-between text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Heart className="w-3.5 h-3.5 text-[#F43F5E]" />
                        {room.likesCount.toLocaleString('en-US')}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#F59E0B] tabular-nums">
                        <Diamond className="w-3.5 h-3.5" />
                        {room.diamondsEarned.toLocaleString('en-US')}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'voice' && (
          <section className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
              <div className="space-y-1">
                <h1 className="text-2xl md:text-3xl font-bold font-display text-white">
                  الغرف الصوتية التفاعلية
                </h1>
                <p className="text-sm text-slate-400">
                  انضم إلى مجالس صوتية تضم المضيف و8 مقاعد للمتحدثين مع ميكروفون حي ومؤثرات صوتية فورية.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePrimaryAction}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-4 h-4" />
                <span>إنشاء غرفة صوتية</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {voiceRooms.map((room) => {
                const occupied = room.seats.filter((s) => Boolean(s.occupiedByUid));
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => handleEnterRoom(room)}
                    className="text-right group rounded-2xl overflow-hidden bg-[#11131B] border border-white/[0.08] hover:border-[#F59E0B]/40 transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-[16/9] overflow-hidden bg-black">
                      <MediaImage
                        src={room.coverUrl}
                        alt={room.title}
                        fallbackTitle={room.hostName}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090A0F] via-[#090A0F]/45 to-transparent" />
                      <div className="absolute bottom-4 inset-x-5 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-[#F59E0B]">
                          <span>{room.hostName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums text-slate-200">
                            <Users className="w-3.5 h-3.5" />
                            {room.viewerCount.toLocaleString('en-US')} مستمع
                          </span>
                        </div>
                        <h2 className="text-lg font-bold font-display text-white">{room.title}</h2>
                      </div>
                    </div>

                    <div className="p-5 flex items-center justify-between gap-4">
                      <div className="flex items-center -space-x-2 space-x-reverse">
                        {occupied.slice(0, 5).map((seat) => (
                          <div
                            key={seat.seatIndex}
                            className="w-9 h-9 rounded-full overflow-hidden border-2 border-[#11131B] bg-[#171A24]"
                          >
                            <MediaImage
                              src={seat.occupiedByAvatar}
                              alt={seat.occupiedByName}
                              fallbackTitle={seat.occupiedByName}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                      <span className="text-xs text-slate-300 tabular-nums">
                        {occupied.length} / 9 مقاعد مشغولة
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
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

        {activeTab === 'moments' && (
          <MomentsView
            moments={allMoments}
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
          <RankingsView
            userProfile={userProfile}
            onRequireAuth={() => void handleSignIn()}
            onUpdateProfile={handleUpdateProfile}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            userProfile={userProfile}
            moments={allMoments}
            giftCatalog={giftCatalog}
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
          />
        )}

        {activeTab === 'wallet' && (
          <WalletVipView
            userProfile={userProfile}
            transactions={transactions}
            onRequireAuth={() => void handleSignIn()}
            onTopUp={handleTopUp}
            onPurchaseVip={handlePurchaseVip}
            onRequestPayout={handleRequestPayout}
          />
        )}
      </main>

      {/* Pure consumer footer — zero admin links or routes */}
      <footer className="hidden md:block border-t border-white/[0.06] py-6">
        <div className="max-w-[1360px] mx-auto px-6 flex items-center justify-between text-xs text-slate-500">
          <span>موج لايف · منصة الصور والمجالس الصوتية التفاعلية</span>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => setActiveTab('live')} className="hover:text-slate-300 cursor-pointer">
              الغرف
            </button>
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
              الصور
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
          </div>
        </div>
      </footer>

      {activeRoom && activeRoom.roomType === 'live' && (
        <LiveRoomStage
          room={activeRoom}
          giftCatalog={giftCatalog}
          userProfile={userProfile}
          followedUids={followedUids}
          onToggleFollow={(uid) => void handleToggleFollow(uid)}
          onDirectCall={handleDirectCallFromProfile}
          onClose={() => setActiveRoomId(null)}
          onRequireAuth={() => void handleSignIn()}
          onSendGift={handleSendGift}
          onLikeRoom={handleLikeRoom}
          onSubmitReport={handleSubmitReport}
        />
      )}

      {activeRoom && activeRoom.roomType === 'voice' && (
        <VoiceRoomStage
          room={activeRoom}
          giftCatalog={giftCatalog}
          userProfile={userProfile}
          followedUids={followedUids}
          onToggleFollow={(uid) => void handleToggleFollow(uid)}
          onDirectCall={handleDirectCallFromProfile}
          onClose={(notice) => {
            setActiveRoomId(null);
            if (notice) showToast(notice, 'error');
          }}
          onRequireAuth={() => void handleSignIn()}
          onUpdateSeats={handleUpdateSeats}
          onSendGift={(room, gift, options) => handleSendGift(room, gift, 'host', options)}
          onSubmitReport={handleSubmitReport}
        />
      )}

      <GoLiveModal
        open={goLiveOpen}
        initialRoomType={goLiveInitialType}
        onClose={() => setGoLiveOpen(false)}
        onSubmit={handleCreateRoom}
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
