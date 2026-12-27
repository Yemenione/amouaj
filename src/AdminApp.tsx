import { useCallback, useEffect, useState } from 'react';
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
} from './lib/db';
import { GIFT_CATALOG } from './data/catalog';
import {
  AnnouncementBanner,
  LiveRoom,
  ModerationReport,
  OperationType,
  PayoutRequest,
  UserProfile,
  VipTier,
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
  const [persistedPayouts, setPersistedPayouts] = useState<PayoutRequest[]>([]);
  const [persistedReports, setPersistedReports] = useState<ModerationReport[]>([]);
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

  const [isVerifiedAdmin, setIsVerifiedAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState<'owner' | 'finance' | 'moderator' | 'support'>('moderator');
  const [adminPermissions, setAdminPermissions] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const checkAdmin = async () => {
      if (!authUser?.uid) {
        if (active) {
          setIsVerifiedAdmin(false);
          setAdminPermissions([]);
        }
        return;
      }
      try {
        const { data } = await supabase
          .from('app_admins')
          .select('user_id,role,permissions')
          .eq('user_id', authUser.uid)
          .maybeSingle();
        if (active && data?.user_id) {
          setIsVerifiedAdmin(true);
          const role = (data.role || 'moderator') as 'owner' | 'finance' | 'moderator' | 'support';
          setAdminRole(role);
          setAdminPermissions(Array.isArray(data.permissions) ? (data.permissions as string[]) : []);
        } else if (active) {
          setIsVerifiedAdmin(false);
          setAdminPermissions([]);
        }
      } catch {
        if (active) {
          setIsVerifiedAdmin(false);
          setAdminPermissions([]);
        }
      }
    };
    void checkAdmin();
    return () => {
      active = false;
    };
  }, [authUser?.uid]);

  const loadData = useCallback(async () => {
    if (!isVerifiedAdmin) {
      setPersistedRooms([]);
      setPersistedPayouts([]);
      setPersistedReports([]);
      setUsersList([]);
      return;
    }

    try {
      const roomsSnap = await getDocs(
        query(collection(db, 'liveRooms'), where('isLive', '==', true), orderBy('createdAt', 'desc'), limit(40)),
      );
      setPersistedRooms(roomsSnap.docs.map((d) => ({ id: d.id, ...d.data(), isDemo: false }) as LiveRoom));
    } catch {
      // ignore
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
      const uSnap = await getDocs(query(collection(db, 'users'), limit(100)));
      setUsersList(uSnap.docs.map((d) => d.data() as UserProfile));
    } catch {
      // ignore
    }
  }, [isVerifiedAdmin]);

  useEffect(() => {
    if (!authReady) return;
    void loadData();

    const unsubs: Array<() => void> = [];
    unsubs.push(
      onSnapshot(
        query(collection(db, 'liveRooms'), where('isLive', '==', true), orderBy('createdAt', 'desc'), limit(40)),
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
    if (!isVerifiedAdmin) {
      showToast('يجب تسجيل الدخول بحساب المشرف لإدارة الغرف.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        isLive: !room.isLive,
        updatedAt: serverTimestamp(),
      });
      setPersistedRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, isLive: !r.isLive } : r)));
      showToast(!room.isLive ? 'تم إعادة تفعيل الغرفة.' : 'تم إيقاف البث.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `liveRooms/${room.id}`);
    }
  };

  const handleToggleRoomFeatured = async (room: LiveRoom) => {
    if (!isVerifiedAdmin) {
      showToast('يجب تسجيل الدخول بحساب المشرف لإدارة الغرف.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'liveRooms', room.id), {
        isFeatured: !room.isFeatured,
        updatedAt: serverTimestamp(),
      });
      setPersistedRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, isFeatured: !r.isFeatured } : r)));
      showToast(!room.isFeatured ? 'تم تثبيت الغرفة في الصدارة.' : 'تم إلغاء التثبيت.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `liveRooms/${room.id}`);
    }
  };

  const handleDeleteRoom = async (room: LiveRoom) => {
    if (!isVerifiedAdmin) {
      showToast('يجب تسجيل الدخول بحساب المشرف لحذف الغرف.', 'error');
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
    if (!isVerifiedAdmin) {
      showToast('يجب تسجيل الدخول بحساب المشرف لمراجعة طلبات السحب.', 'error');
      return;
    }
    try {
      const { error } = await supabase.rpc('admin_moderate_payout_tx', {
        p_request_id: req.id,
        p_status: status,
      });
      if (error) throw error;
      setPersistedPayouts((prev) => prev.map((p) => (p.id === req.id ? { ...p, status } : p)));
      showToast(status === 'approved' ? 'تم اعتماد الطلب وحفظه.' : 'تم رفض الطلب وإرجاع الماسات للمستخدم.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payoutRequests/${req.id}`);
    }
  };

  const handleAdminUpdateUser = async (
    targetUid: string,
    patch: { isVerified?: boolean; vipTier?: VipTier; coinsDelta?: number },
  ) => {
    if (!isVerifiedAdmin) {
      showToast('غير مصرح لك بتعديل حسابات المستخدمين.', 'error');
      return;
    }
    try {
      const { data, error } = await supabase.rpc('admin_update_user_tx', {
        p_target_uid: targetUid,
        p_is_verified: patch.isVerified ?? null,
        p_vip_tier: patch.vipTier ?? null,
        p_coins_delta: patch.coinsDelta ?? 0,
      });
      if (error) throw error;
      const res = (data || {}) as { coins?: number; vipTier?: VipTier; isVerified?: boolean };
      setUsersList((prev) =>
        prev.map((u) =>
          u.uid !== targetUid
            ? u
            : {
                ...u,
                coins: typeof res.coins === 'number' ? res.coins : u.coins,
                vipTier: res.vipTier || u.vipTier,
                isVerified: typeof res.isVerified === 'boolean' ? res.isVerified : u.isVerified,
              },
        ),
      );
      showToast('تم تحديث صلاحيات وبيانات الحساب بنجاح.');
    } catch {
      showToast('تعذر تحديث بيانات المستخدم.', 'error');
    }
  };

  const handleModerateReport = async (rep: ModerationReport, status: 'resolved' | 'dismissed') => {
    if (!isVerifiedAdmin) {
      showToast('يجب تسجيل الدخول بحساب المشرف لمعالجة البلاغات.', 'error');
      return;
    }
    try {
      await updateDoc(doc(db, 'reports', rep.id), { status, updatedAt: serverTimestamp() });
      setPersistedReports((prev) => prev.map((r) => (r.id === rep.id ? { ...r, status } : r)));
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
        isVerifiedAdmin={isVerifiedAdmin}
        adminRole={adminRole}
        adminPermissions={adminPermissions}
        rooms={persistedRooms}
        usersList={usersList}
        giftCatalog={giftCatalog}
        payouts={persistedPayouts}
        reports={persistedReports}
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
        onAdminUpdateUser={handleAdminUpdateUser}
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
