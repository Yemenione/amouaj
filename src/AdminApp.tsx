import { useCallback, useEffect, useState } from 'react';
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
  limit,
  onSnapshot,
  orderBy,
  query,
  safeId,
  serverTimestamp,
  setDoc,
  testConnection,
  updateDoc,
} from './lib/db';
import {
  ADMIN_EMAIL,
  GIFT_CATALOG,
  INITIAL_LIVE_ROOMS,
  INITIAL_PAYOUTS,
  INITIAL_REPORTS,
} from './data/catalog';
import {
  AnnouncementBanner,
  LiveRoom,
  ModerationReport,
  OperationType,
  PayoutRequest,
  UserProfile,
  VirtualGift,
} from './types';
import { AdminPortal } from './components/AdminPortal';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';

function StandaloneAdminShell() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [persistedRooms, setPersistedRooms] = useState<LiveRoom[]>([]);
  const [demoRooms, setDemoRooms] = useState<LiveRoom[]>(INITIAL_LIVE_ROOMS);
  const [persistedPayouts, setPersistedPayouts] = useState<PayoutRequest[]>([]);
  const [demoPayouts, setDemoPayouts] = useState<PayoutRequest[]>(INITIAL_PAYOUTS);
  const [persistedReports, setPersistedReports] = useState<ModerationReport[]>([]);
  const [demoReports, setDemoReports] = useState<ModerationReport[]>(INITIAL_REPORTS);
  const [giftCatalog, setGiftCatalog] = useState<VirtualGift[]>(
    GIFT_CATALOG.map((g) => ({ ...g, active: true })),
  );
  const [announcement, setAnnouncement] = useState<AnnouncementBanner | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }, []);

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        setUserProfile(null);
        setUsersList([]);
        setAuthReady(true);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        } else {
          setUserProfile({
            uid: user.uid,
            displayName: user.displayName || 'مشرف',
            email: user.email || '',
            coins: 0,
            diamonds: 0,
            vipTier: 'none',
          });
        }
      } catch {
        setUserProfile({
          uid: user.uid,
          displayName: user.displayName || 'مشرف',
          email: user.email || '',
          coins: 0,
          diamonds: 0,
          vipTier: 'none',
        });
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const isVerifiedAdmin = Boolean(authUser?.email === ADMIN_EMAIL && authUser?.emailVerified);

  const loadData = useCallback(async () => {
    try {
      const roomsSnap = await getDocs(
        query(collection(db, 'liveRooms'), orderBy('createdAt', 'desc'), limit(40)),
      );
      setPersistedRooms(roomsSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as LiveRoom));
    } catch {
      // keep preview
    }

    try {
      const giftSnap = await getDocs(query(collection(db, 'giftCatalog'), limit(30)));
      if (!giftSnap.empty) {
        const remote = giftSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as VirtualGift);
        setGiftCatalog((prev) => {
          const map = new Map(prev.map((g) => [g.id, g]));
          remote.forEach((rg) => map.set(rg.id, rg));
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
      // none
    }

    if (isVerifiedAdmin) {
      try {
        const pSnap = await getDocs(query(collection(db, 'payoutRequests'), limit(50)));
        setPersistedPayouts(pSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as PayoutRequest));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'payoutRequests');
      }

      try {
        const rSnap = await getDocs(query(collection(db, 'reports'), limit(50)));
        setPersistedReports(rSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as ModerationReport));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'reports');
      }

      try {
        const uSnap = await getDocs(query(collection(db, 'users'), limit(60)));
        setUsersList(uSnap.docs.map((d) => d.data() as UserProfile));
      } catch {
        // ignore
      }
    }
  }, [isVerifiedAdmin]);

  useEffect(() => {
    if (!authReady) return;
    void loadData();

    const unsubs: Array<() => void> = [];
    unsubs.push(
      onSnapshot(
        query(collection(db, 'liveRooms'), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => {
          setPersistedRooms(snap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as LiveRoom));
        },
        () => {},
      ),
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'giftCatalog'), limit(30)),
        (snap) => {
          if (!snap.empty) {
            const remote = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as VirtualGift);
            setGiftCatalog((prev) => {
              const map = new Map(prev.map((g) => [g.id, g]));
              remote.forEach((rg) => map.set(rg.id, rg));
              return Array.from(map.values());
            });
          }
        },
        () => {},
      ),
    );
    unsubs.push(
      onSnapshot(
        doc(db, 'announcements', 'global'),
        (snap) => {
          if (snap.exists()) {
            setAnnouncement(snap.data() as AnnouncementBanner);
          }
        },
        () => {},
      ),
    );

    if (isVerifiedAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'payoutRequests'), limit(50)),
          (snap) => {
            setPersistedPayouts(snap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as PayoutRequest));
          },
          () => {},
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'reports'), limit(50)),
          (snap) => {
            setPersistedReports(snap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as ModerationReport));
          },
          () => {},
        ),
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, isVerifiedAdmin, loadData]);

  const handleSignIn = async () => {
    setAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    await signOutAccount();
    showToast('تم تسجيل الخروج من بوابة الإدارة.');
  };

  const handleToggleRoomLive = async (room: LiveRoom) => {
    const patch = (r: LiveRoom) => (r.id === room.id ? { ...r, isLive: !r.isLive } : r);
    if (room.isDemo || !isVerifiedAdmin) {
      setDemoRooms((prev) => prev.map(patch));
      showToast(!room.isLive ? 'تم تفعيل البث (معاينة).' : 'تم إيقاف البث (معاينة).');
      return;
    }
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        isLive: !room.isLive,
        updatedAt: serverTimestamp(),
      });
      setPersistedRooms((prev) => prev.map(patch));
      showToast(!room.isLive ? 'تم إعادة تفعيل الغرفة.' : 'تم إيقاف البث.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `liveRooms/${room.id}`);
    }
  };

  const handleToggleRoomFeatured = async (room: LiveRoom) => {
    const patch = (r: LiveRoom) => (r.id === room.id ? { ...r, isFeatured: !r.isFeatured } : r);
    if (room.isDemo || !isVerifiedAdmin) {
      setDemoRooms((prev) => prev.map(patch));
      showToast(!room.isFeatured ? 'تم التثبيت في الصدارة (معاينة).' : 'تم إلغاء التثبيت.');
      return;
    }
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        isFeatured: !room.isFeatured,
        updatedAt: serverTimestamp(),
      });
      setPersistedRooms((prev) => prev.map(patch));
      showToast(!room.isFeatured ? 'تم تثبيت الغرفة في الصدارة.' : 'تم إلغاء التثبيت.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `liveRooms/${room.id}`);
    }
  };

  const handleDeleteRoom = async (room: LiveRoom) => {
    if (room.isDemo || !isVerifiedAdmin) {
      setDemoRooms((prev) => prev.filter((r) => r.id !== room.id));
      showToast('تم حذف الغرفة (معاينة).');
      return;
    }
    try {
      await deleteDoc(doc(db, 'liveRooms', room.id));
      setPersistedRooms((prev) => prev.filter((r) => r.id !== room.id));
      showToast('تم حذف الغرفة نهائياً.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `liveRooms/${room.id}`);
    }
  };

  const handleUpdateGift = async (gift: VirtualGift) => {
    setGiftCatalog((prev) => prev.map((g) => (g.id === gift.id ? gift : g)));
    if (!isVerifiedAdmin) {
      showToast('تم تحديث الهدية (معاينة).');
      return;
    }
    try {
      await setDoc(doc(db, 'giftCatalog', gift.id), {
        id: gift.id,
        name: gift.name,
        coins: gift.coins,
        accent: gift.accent,
        iconKey: gift.iconKey,
        tagline: gift.tagline,
        active: gift.active !== false,
        updatedAt: serverTimestamp(),
      });
      showToast('تم تحديث سعر وحالة الهدية.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `giftCatalog/${gift.id}`);
    }
  };

  const handleAddGift = async (gift: Omit<VirtualGift, 'id'>) => {
    const giftId = safeId('gift');
    const created: VirtualGift = { id: giftId, ...gift, active: true };
    setGiftCatalog((prev) => [...prev, created]);
    if (!isVerifiedAdmin) {
      showToast('تمت إضافة الهدية (معاينة).');
      return;
    }
    try {
      await setDoc(doc(db, 'giftCatalog', giftId), {
        ...created,
        updatedAt: serverTimestamp(),
      });
      showToast('تمت إضافة الهدية إلى قاعدة البيانات.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `giftCatalog/${giftId}`);
    }
  };

  const handleModeratePayout = async (req: PayoutRequest, status: 'approved' | 'rejected') => {
    const patch = (p: PayoutRequest) => (p.id === req.id ? { ...p, status } : p);
    if (req.isDemo || !isVerifiedAdmin) {
      setDemoPayouts((prev) => prev.map(patch));
      showToast(status === 'approved' ? 'تم اعتماد الطلب (معاينة).' : 'تم رفض الطلب.');
      return;
    }
    try {
      await updateDoc(doc(db, 'payoutRequests', req.id), { status, updatedAt: serverTimestamp() });
      setPersistedPayouts((prev) => prev.map(patch));
      showToast(status === 'approved' ? 'تم اعتماد الطلب وحفظه.' : 'تم رفض الطلب.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payoutRequests/${req.id}`);
    }
  };

  const handleModerateReport = async (rep: ModerationReport, status: 'resolved' | 'dismissed') => {
    const patch = (r: ModerationReport) => (r.id === rep.id ? { ...r, status } : r);
    if (rep.isDemo || !isVerifiedAdmin) {
      setDemoReports((prev) => prev.map(patch));
      showToast(status === 'resolved' ? 'تمت معالجة البلاغ (معاينة).' : 'تم تجاهل البلاغ.');
      return;
    }
    try {
      await updateDoc(doc(db, 'reports', rep.id), { status, updatedAt: serverTimestamp() });
      setPersistedReports((prev) => prev.map(patch));
      showToast(status === 'resolved' ? 'تمت معالجة البلاغ وحفظه.' : 'تم تجاهل البلاغ.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reports/${rep.id}`);
    }
  };

  const handleSaveAnnouncement = async (message: string, active: boolean) => {
    const banner: AnnouncementBanner = { id: 'global', message, active };
    setAnnouncement(banner);
    if (!isVerifiedAdmin) {
      showToast('تم تحديث الإعلان (معاينة).');
      return;
    }
    try {
      await setDoc(doc(db, 'announcements', 'global'), {
        id: 'global',
        message,
        active,
        updatedAt: serverTimestamp(),
      });
      showToast('تم نشر الإعلان في التطبيق العام بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'announcements/global');
    }
  };

  return (
    <>
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-xl text-sm font-medium border shadow-lg backdrop-blur-md whitespace-nowrap ${
            toast.tone === 'error'
              ? 'bg-[#2A1016]/95 border-[#F43F5E]/40 text-[#FDA4AF]'
              : 'bg-[#11131B]/95 border-white/15 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title="بوابة إدارة موج لايف"
        subtitle="سجّل الدخول بحساب المشرف بالبريد الإلكتروني أو Google"
        onSuccess={(msg) => {
          if (msg) showToast(msg);
        }}
      />
      <AdminPortal
        userProfile={userProfile}
        rooms={[...persistedRooms, ...demoRooms]}
        usersList={usersList}
        giftCatalog={giftCatalog}
        payouts={[...persistedPayouts, ...demoPayouts]}
        reports={[...persistedReports, ...demoReports]}
        announcement={announcement}
        onExitPortal={userProfile ? () => void handleSignOut() : () => void handleSignIn()}
        onRequireAuth={() => void handleSignIn()}
        onToggleRoomLive={handleToggleRoomLive}
        onToggleRoomFeatured={handleToggleRoomFeatured}
        onDeleteRoom={handleDeleteRoom}
        onUpdateGift={handleUpdateGift}
        onAddGift={handleAddGift}
        onModeratePayout={handleModeratePayout}
        onModerateReport={handleModerateReport}
        onSaveAnnouncement={handleSaveAnnouncement}
        standaloneMode
      />
    </>
  );
}

export function AdminApp() {
  return (
    <ErrorBoundary>
      <StandaloneAdminShell />
    </ErrorBoundary>
  );
}
