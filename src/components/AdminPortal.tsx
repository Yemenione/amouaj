import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BadgeCheck,
  Coins,
  Flag,
  Flame,
  Gift,
  Hash,
  LayoutDashboard,
  Lock,
  Menu,
  Plus,
  Radio,
  Search,
  Shield,
  ShieldAlert,
  Star,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ADMIN_REVENUE_SERIES,
  CATEGORY_LABELS,
  VIP_LABELS,
} from '../data/catalog';
import {
  AdminSection,
  AnnouncementBanner,
  LiveRoom,
  ModerationReport,
  PayoutRequest,
  UserProfile,
  VipTier,
  VirtualGift,
} from '../types';
import { getNumericId, getTrendingRemainingMinutes } from '../lib/chatUtils';
import { supabase } from '../lib/supabase';
import { AdminGoldenIdsPanel } from './AdminGoldenIdsPanel';
import { AdminNotifyCard } from './AdminNotifyCard';
import { AdminRolesPanel, type AdminRole } from './AdminRolesPanel';
import { AdminTrendControl } from './AdminTrendControl';
import { GiftIcon } from './GiftIcon';

interface AdminPortalProps {
  userProfile: UserProfile | null;
  isVerifiedAdmin?: boolean;
  adminRole?: AdminRole;
  adminPermissions?: string[];
  rooms: LiveRoom[];
  usersList: UserProfile[];
  giftCatalog: VirtualGift[];
  payouts: PayoutRequest[];
  reports: ModerationReport[];
  announcement: AnnouncementBanner | null;
  onExitPortal: () => void;
  onRequireAuth: () => void;
  onToggleRoomLive: (room: LiveRoom) => Promise<void>;
  onToggleRoomFeatured: (room: LiveRoom) => Promise<void>;
  onDeleteRoom: (room: LiveRoom) => Promise<void>;
  onUpdateGift: (gift: VirtualGift) => Promise<void>;
  onAddGift: (gift: Omit<VirtualGift, 'id'>) => Promise<void>;
  onModeratePayout: (req: PayoutRequest, status: 'approved' | 'rejected') => Promise<void>;
  onModerateReport: (rep: ModerationReport, status: 'resolved' | 'dismissed') => Promise<void>;
  onSaveAnnouncement: (message: string, active: boolean) => Promise<void>;
  onAdminUpdateUser?: (
    targetUid: string,
    patch: { isVerified?: boolean; vipTier?: VipTier; coinsDelta?: number },
  ) => Promise<void>;
  standaloneMode?: boolean;
}

const SIDEBAR_ITEMS: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
  { id: 'rooms', label: 'البثوث والغرف', icon: Radio },
  { id: 'users', label: 'المستخدمون', icon: Users },
  { id: 'ids', label: 'الأيديهات والأسعار', icon: Hash },
  { id: 'gifts', label: 'الهدايا والتسعير', icon: Gift },
  { id: 'payouts', label: 'طلبات السحب', icon: Wallet },
  { id: 'moderation', label: 'البلاغات والإعلانات', icon: Flag },
  { id: 'admins', label: 'المشرفون والصلاحيات', icon: Shield },
];

export function AdminPortal({
  userProfile,
  isVerifiedAdmin = false,
  adminRole = 'moderator',
  adminPermissions = [],
  rooms,
  usersList,
  giftCatalog,
  payouts,
  reports,
  announcement,
  onExitPortal,
  onRequireAuth,
  onToggleRoomLive,
  onToggleRoomFeatured,
  onDeleteRoom,
  onUpdateGift,
  onAddGift,
  onModeratePayout,
  onModerateReport,
  onSaveAnnouncement,
  onAdminUpdateUser,
  standaloneMode = false,
}: AdminPortalProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Payout filters
  const [payoutSearch, setPayoutSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [banBusyUid, setBanBusyUid] = useState<string | null>(null);
  const [banOverrides, setBanOverrides] = useState<Record<string, string | null>>({});
  const [banNotice, setBanNotice] = useState('');
  const [payoutFilter, setPayoutFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Gift form
  const [newGiftName, setNewGiftName] = useState('');
  const [newGiftCoins, setNewGiftCoins] = useState('250');
  const [newGiftTagline, setNewGiftTagline] = useState('هدية مميزة');
  const [newGiftIcon, setNewGiftIcon] = useState<VirtualGift['iconKey']>('gem');

  // Announcement form
  const [annMessage, setAnnMessage] = useState(announcement?.message || '');
  const [annActive, setAnnActive] = useState(announcement?.active ?? false);

  const isAdmin = isVerifiedAdmin;

  const stats = useMemo(() => {
    const activeRooms = rooms.filter((r) => r.isLive).length;
    const totalViewers = rooms.reduce((s, r) => s + r.viewerCount, 0);
    const totalDiamonds = rooms.reduce((s, r) => s + r.diamondsEarned, 0);
    const pendingPayouts = payouts.filter((p) => p.status === 'pending').length;
    const openReports = reports.filter((r) => r.status === 'open').length;
    return { activeRooms, totalViewers, totalDiamonds, pendingPayouts, openReports };
  }, [rooms, payouts, reports]);

  const filteredPayouts = useMemo(() => {
    return payouts.filter((p) => {
      const matchStatus = payoutFilter === 'all' || p.status === payoutFilter;
      const q = payoutSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.creatorName.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [payouts, payoutFilter, payoutSearch]);

  const handleAdminBan = async (targetUid: string, targetName: string, hours: number) => {
    setBanBusyUid(targetUid);
    setBanNotice('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/admin-ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          targetUid,
          hours,
          reason: hours === 0 ? '' : 'مخالفة قوانين الغرف الصوتية',
        }),
      });
      const json = (await res.json()) as { ok?: boolean; bannedUntil?: string | null; error?: string };
      if (!res.ok || !json.ok) {
        setBanNotice(json.error || 'تعذر تنفيذ قرار الحظر.');
        return;
      }
      setBanOverrides((prev) => ({ ...prev, [targetUid]: json.bannedUntil ?? null }));
      setBanNotice(
        hours === 0
          ? `تم فك الحظر عن ${targetName} ✓`
          : hours === -1
            ? `تم حظر ${targetName} نهائياً من دخول الغرف ✓`
            : `تم منع ${targetName} من دخول الغرف لمدة ${hours >= 24 ? `${Math.round(hours / 24)} يوم` : `${hours} ساعة`} ✓`,
      );
      window.setTimeout(() => setBanNotice(''), 3500);
    } finally {
      setBanBusyUid(null);
    }
  };

  const displayUsers = useMemo(() => {
    const rawQ = userSearch.trim().toLowerCase();
    const cleanedQ = rawQ.replace(/^(id:|id\s+|#|@)/i, '').trim();
    return usersList
      .map((u) => {
        const nid = getNumericId(u.uid, u.numericId);
        const effBan = u.uid in banOverrides ? banOverrides[u.uid] : u.bannedUntil || null;
        return {
          uid: u.uid,
          displayName: u.displayName,
          numericId: u.numericId,
          computedId: nid,
          email: u.email,
          vipTier: u.vipTier,
          isVerified: Boolean(u.isVerified),
          coins: u.coins,
          diamonds: u.diamonds,
          bannedUntil: effBan,
          status: u.isVerified ? 'موثق' : 'نشط',
        };
      })
      .filter((u) => {
        if (!cleanedQ) return true;
        return (
          u.computedId.includes(cleanedQ) ||
          u.uid.toLowerCase().includes(cleanedQ) ||
          u.displayName.toLowerCase().includes(cleanedQ) ||
          u.email.toLowerCase().includes(cleanedQ)
        );
      });
  }, [usersList, userSearch, banOverrides]);

  if (!isAdmin) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] bg-[#07080C] text-[#F8FAFC] flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md rounded-3xl bg-[#0F1118] border border-white/[0.1] p-7 text-center space-y-5 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#F43F5E]/15 border border-[#F43F5E]/30 flex items-center justify-center text-[#F43F5E]">
            {userProfile ? <ShieldAlert className="w-8 h-8" /> : <Lock className="w-8 h-8" />}
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold font-display text-white">
              بوابة إدارة موج لايف المغلقة
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {userProfile
                ? `الحساب الحالي (${userProfile.email || userProfile.displayName}) غير مصرح له بالدخول. هذه البوابة مخصصة لحساب المشرف الرئيسي فقط.`
                : 'لا يمكن استعراض أو دخول لوحة الإدارة إلا بعد تسجيل الدخول بحساب المشرف الرئيسي المعتمد.'}
            </p>
          </div>
          {userProfile ? (
            <button
              type="button"
              onClick={onExitPortal}
              className="w-full py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-bold cursor-pointer"
            >
              تسجيل الخروج
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequireAuth}
              className="w-full py-3 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-bold cursor-pointer"
            >
              تسجيل دخول المشرف الرئيسي
            </button>
          )}
        </div>
      </div>
    );
  }

  const activeSectionLabel = SIDEBAR_ITEMS.find((i) => i.id === section)?.label || 'نظرة عامة';

  const handleGiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGiftName.trim()) return;
    await onAddGift({
      name: newGiftName.trim().slice(0, 60),
      coins: Math.max(1, Math.round(Number(newGiftCoins) || 100)),
      accent: '#F59E0B',
      iconKey: newGiftIcon,
      tagline: newGiftTagline.trim().slice(0, 80) || 'هدية مميزة',
      active: true,
    });
    setNewGiftName('');
    setNewGiftCoins('250');
  };

  const handleAnnouncementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAnnouncement(annMessage.trim().slice(0, 200), annActive);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 border-b border-white/[0.08] flex items-center justify-between">
        <span className="font-display text-lg font-bold text-white whitespace-nowrap">
          إدارة موج لايف
        </span>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="إغلاق القائمة"
          className="lg:hidden text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="أقسام الإدارة">
        {SIDEBAR_ITEMS.filter((item) => {
          if (adminRole === 'owner') return true;
          if (item.id === 'admins') return false;
          if (item.id === 'overview') return true;
          if (item.id === 'ids') return adminPermissions.includes('golden_ids');
          if (item.id === 'moderation') {
            return adminPermissions.includes('reports') || adminPermissions.includes('notify');
          }
          return adminPermissions.includes(item.id);
        }).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setDrawerOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#F43F5E] text-white'
                  : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.id === 'payouts' && stats.pendingPayouts > 0 && (
                <span className="text-xs font-mono tabular-nums opacity-90">
                  {stats.pendingPayouts}
                </span>
              )}
              {item.id === 'moderation' && stats.openReports > 0 && (
                <span className="text-xs font-mono tabular-nums opacity-90">
                  {stats.openReports}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/[0.08] space-y-3">
        <div className="text-xs text-slate-400 space-y-0.5">
          <p className="text-slate-200 font-medium truncate">
            {userProfile ? userProfile.displayName : 'وضع المعاينة'}
          </p>
          <p className="truncate">{isAdmin ? 'صلاحية المشرف الكاملة' : 'وصول استعراضي'}</p>
        </div>
        <button
          type="button"
          onClick={onExitPortal}
          className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-white/10 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>{standaloneMode ? (userProfile ? 'تسجيل الخروج' : 'تسجيل الدخول') : 'العودة إلى المنصة'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div dir="rtl" className="min-h-screen bg-[#07080C] text-[#F8FAFC] flex">
      {/* Desktop standalone sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 bg-[#0D0F16] border-l border-white/[0.08] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] bg-[#0D0F16] border-l border-white/10 h-full">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="إغلاق الخلفية"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-black/65"
          />
        </div>
      )}

      {/* Main standalone admin viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 md:px-6 bg-[#07080C]/90 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="فتح القائمة"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/10 text-slate-200 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-400 truncate">
              <span>بوابة الإدارة</span>
              <span className="mx-2">/</span>
              <span className="text-white font-semibold">{activeSectionLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!userProfile && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-3.5 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                تسجيل دخول المشرف
              </button>
            )}
            <button
              type="button"
              onClick={standaloneMode ? onRequireAuth : onExitPortal}
              className="px-3.5 py-2 rounded-lg border border-white/10 hover:bg-white/5 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              {standaloneMode ? (userProfile ? 'تبديل الحساب' : 'دخول المشرف') : 'فتح الموقع العام'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-[1280px] w-full mx-auto space-y-8">
          {/* SECTION 1: OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-1.5">
                  <p className="text-xs text-slate-400">البثوث والغرف النشطة</p>
                  <p className="text-2xl font-bold font-display text-white tabular-nums">
                    {stats.activeRooms}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-1.5">
                  <p className="text-xs text-slate-400">إجمالي المشاهدين</p>
                  <p className="text-2xl font-bold font-display text-white tabular-nums">
                    {stats.totalViewers.toLocaleString('en-US')}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-1.5">
                  <p className="text-xs text-slate-400">الماسات المتداولة</p>
                  <p className="text-2xl font-bold font-display text-[#F59E0B] tabular-nums">
                    {stats.totalDiamonds.toLocaleString('en-US')}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-1.5">
                  <p className="text-xs text-slate-400">طلبات معلقة / بلاغات</p>
                  <p className="text-2xl font-bold font-display text-[#F43F5E] tabular-nums">
                    {stats.pendingPayouts} / {stats.openReports}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-4">
                  <h2 className="text-sm font-bold text-white">صافي الإيرادات الأسبوعي ($)</h2>
                  <div className="h-[240px]" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={ADMIN_REVENUE_SERIES}>
                        <defs>
                          <linearGradient id="adminRevGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#F43F5E" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis dataKey="day" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#11131B',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '8px',
                            color: '#F8FAFC',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="revenue"
                          name="الإيراد ($)"
                          stroke="#F43F5E"
                          strokeWidth={2}
                          fill="url(#adminRevGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-4">
                  <h2 className="text-sm font-bold text-white">حجم الهدايا الافتراضية (عملة)</h2>
                  <div className="h-[240px]" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={ADMIN_REVENUE_SERIES}>
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis dataKey="day" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#11131B',
                            border: '1px solid rgba(255,255,255,0.12)',
                            borderRadius: '8px',
                            color: '#F8FAFC',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="gifts" name="الهدايا" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: ROOMS MODERATION */}
          {section === 'rooms' && (
            <div className="space-y-4">
              <AdminTrendControl />

              <div className="rounded-xl bg-[#0F1118] border border-white/[0.08] overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                  <h2 className="text-base font-bold font-display text-white">إدارة البثوث والغرف الصوتية والترند</h2>
                  <span className="text-xs text-slate-400 tabular-nums">{rooms.length} غرفة</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-right">
                    <thead className="bg-[#07080C]/70 text-xs text-slate-400 border-b border-white/[0.06]">
                      <tr>
                        <th className="px-5 py-3 font-medium">العنوان</th>
                        <th className="px-5 py-3 font-medium">المضيف</th>
                        <th className="px-5 py-3 font-medium">الترند</th>
                        <th className="px-5 py-3 font-medium">المستخدمون</th>
                        <th className="px-5 py-3 font-medium">الماسات</th>
                        <th className="px-5 py-3 font-medium">الحالة</th>
                        <th className="px-5 py-3 font-medium">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {rooms.filter((r) => r.isLive).length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">
                            لا توجد غرف مفتوحة حالياً.
                          </td>
                        </tr>
                      )}
                      {rooms.filter((r) => r.isLive).map((room) => {
                        const trendMins = getTrendingRemainingMinutes(room.trendingUntil);
                        const handleAdminBoost = async (minutes: number) => {
                          const { data } = await supabase.auth.getSession();
                          const token = data.session?.access_token;
                          if (!token) return;
                          await fetch('/api/boost-room', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                            body: JSON.stringify({ mode: 'admin-boost', roomId: room.id, minutes }),
                          });
                        };
                        return (
                        <tr key={room.id} className="hover:bg-white/[0.02]">
                          <td className="px-5 py-3 text-white max-w-[220px] truncate">{room.title}</td>
                          <td className="px-5 py-3 text-slate-300 text-xs">{room.hostName}</td>
                          <td className="px-5 py-3 text-xs">
                            <div className="flex items-center gap-1 flex-wrap">
                              {trendMins > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-200 text-[10px] font-bold inline-flex items-center gap-0.5 tabular-nums">
                                  <Flame className="w-3 h-3" />
                                  {trendMins}د
                                </span>
                              )}
                              {[30, 60, 1440].map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => void handleAdminBoost(m)}
                                  className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-orange-500/25 text-[10px] font-bold text-slate-200 hover:text-orange-200 cursor-pointer"
                                  title={`رفع ترند ${m === 1440 ? '24 ساعة' : `${m} دقيقة`}`}
                                >
                                  +{m === 1440 ? '24س' : m === 60 ? '1س' : '30د'}
                                </button>
                              ))}
                              {trendMins > 0 && (
                                <button
                                  type="button"
                                  onClick={() => void handleAdminBoost(0)}
                                  className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-[10px] font-bold text-rose-300 cursor-pointer"
                                >
                                  إيقاف
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-5 py-3 font-mono text-xs tabular-nums">
                            {room.viewerCount.toLocaleString('en-US')}
                          </td>
                          <td className="px-5 py-3 font-mono text-xs text-[#F59E0B] tabular-nums">
                            {room.diamondsEarned.toLocaleString('en-US')}
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <span className={room.isLive ? 'text-emerald-400' : 'text-slate-500'}>
                              {room.isLive ? 'مباشر' : 'متوقف'}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onToggleRoomFeatured(room)}
                                aria-label="تثبيت في الصدارة"
                                className={`p-1.5 rounded-md border cursor-pointer ${
                                  room.isFeatured
                                    ? 'border-[#F59E0B]/60 text-[#F59E0B] bg-[#F59E0B]/10'
                                    : 'border-white/10 text-slate-400 hover:text-white'
                                }`}
                              >
                                <Star className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleRoomLive(room)}
                                className="px-2.5 py-1 rounded-md border border-white/10 hover:bg-white/5 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                              >
                                {room.isLive ? 'إيقاف' : 'تفعيل'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRoom(room)}
                                aria-label="حذف الغرفة"
                                className="p-1.5 rounded-md border border-white/10 text-slate-400 hover:text-[#FB7185] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: USERS */}
          {section === 'users' && (
            <div className="rounded-xl bg-[#0F1118] border border-white/[0.08] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold font-display text-white">دليل المستخدمين</h2>
                  <span className="text-xs text-slate-400 tabular-nums">({displayUsers.length})</span>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="ابحث بالـ ID أو الاسم أو البريد..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl bg-[#07080C] border border-white/10 text-xs text-white placeholder:text-slate-500 outline-none focus:border-[#F59E0B]"
                  />
                </div>
              </div>
              {banNotice && (
                <div className="px-5 py-2.5 bg-amber-500/12 border-b border-amber-400/25 text-xs font-bold text-[#FDE68A]">
                  {banNotice}
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-[#07080C]/70 text-xs text-slate-400 border-b border-white/[0.06]">
                    <tr>
                      <th className="px-5 py-3 font-medium">الاسم والتوثيق</th>
                      <th className="px-5 py-3 font-medium">البريد</th>
                      <th className="px-5 py-3 font-medium">المستوى (VIP)</th>
                      <th className="px-5 py-3 font-medium">العملات</th>
                      <th className="px-5 py-3 font-medium">الماسات</th>
                      <th className="px-5 py-3 font-medium">صلاحيات المشرف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {displayUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-3.5 text-white font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {u.isVerified && (
                              <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" aria-label="حساب موثق" />
                            )}
                            <span
                              dir="ltr"
                              className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[10px] font-mono text-[#FDE68A] tabular-nums"
                            >
                              {getNumericId(u.uid, u.numericId)}
                            </span>
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-400 font-mono">{u.email}</td>
                        <td className="px-5 py-3.5 text-xs">
                          <select
                            value={u.vipTier}
                            onChange={(e) =>
                              void onAdminUpdateUser?.(u.uid, { vipTier: e.target.value as VipTier })
                            }
                            className="px-2.5 py-1 rounded-lg bg-[#07080C] border border-white/10 text-[#F59E0B] text-xs cursor-pointer"
                          >
                            {(Object.keys(VIP_LABELS) as VipTier[]).map((tier) => (
                              <option key={tier} value={tier}>
                                {VIP_LABELS[tier]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                          {u.coins.toLocaleString('en-US')}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-sky-400 tabular-nums">
                          {u.diamonds.toLocaleString('en-US')}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                void onAdminUpdateUser?.(u.uid, { isVerified: !u.isVerified })
                              }
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                u.isVerified
                                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                  : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                              }`}
                            >
                              {u.isVerified ? 'إلغاء التوثيق' : 'توثيق'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onAdminUpdateUser?.(u.uid, { coinsDelta: 1000 })}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F59E0B]/15 text-[#FCD34D] hover:bg-[#F59E0B]/25 text-[11px] font-semibold cursor-pointer"
                            >
                              <Coins className="w-3 h-3" />
                              +1K
                            </button>
                            {u.bannedUntil && Date.parse(u.bannedUntil) > Date.now() ? (
                              <button
                                type="button"
                                disabled={banBusyUid === u.uid}
                                onClick={() => void handleAdminBan(u.uid, u.displayName, 0)}
                                className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold cursor-pointer"
                              >
                                فك الحظر
                              </button>
                            ) : (
                              <>
                                {[
                                  { h: 1, label: 'منع 1س' },
                                  { h: 24, label: '24س' },
                                  { h: 168, label: '7ي' },
                                  { h: -1, label: 'دائم' },
                                ].map((opt) => (
                                  <button
                                    key={opt.h}
                                    type="button"
                                    disabled={banBusyUid === u.uid}
                                    onClick={() => void handleAdminBan(u.uid, u.displayName, opt.h)}
                                    className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-[10px] font-bold cursor-pointer"
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 5: GIFT CATALOG & PRICING */}
          {section === 'ids' && <AdminGoldenIdsPanel />}
          {section === 'admins' && adminRole === 'owner' && <AdminRolesPanel />}

          {section === 'gifts' && (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {giftCatalog.map((gift) => (
                  <div
                    key={gift.id}
                    className="p-4 rounded-xl bg-[#0F1118] border border-white/[0.08] flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-lg bg-[#07080C] flex items-center justify-center shrink-0 border border-white/[0.06]">
                        <GiftIcon iconKey={gift.iconKey} className="w-5 h-5" color={gift.accent} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{gift.name}</p>
                        <p className="text-xs text-[#F59E0B] font-mono tabular-nums">
                          {gift.coins.toLocaleString('en-US')} عملة
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateGift({ ...gift, coins: gift.coins + 50 })}
                        className="px-2 py-1 rounded-md border border-white/10 text-xs text-slate-200 hover:bg-white/5 cursor-pointer"
                      >
                        +50
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateGift({ ...gift, active: gift.active === false })}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                          gift.active === false
                            ? 'bg-slate-700 text-slate-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {gift.active === false ? 'مخفية' : 'ظاهرة'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleGiftSubmit}
                className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-4"
              >
                <h3 className="text-sm font-bold text-white">إضافة هدية جديدة</h3>
                <input
                  type="text"
                  maxLength={60}
                  value={newGiftName}
                  onChange={(e) => setNewGiftName(e.target.value)}
                  placeholder="اسم الهدية"
                  className="w-full px-3 py-2 rounded-lg bg-[#07080C] border border-white/10 text-sm text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={newGiftCoins}
                  onChange={(e) => setNewGiftCoins(e.target.value)}
                  placeholder="السعر بالعملات"
                  className="w-full px-3 py-2 rounded-lg bg-[#07080C] border border-white/10 text-sm text-white tabular-nums"
                />
                <select
                  value={newGiftIcon}
                  onChange={(e) => setNewGiftIcon(e.target.value as VirtualGift['iconKey'])}
                  className="w-full px-3 py-2 rounded-lg bg-[#07080C] border border-white/10 text-sm text-white"
                >
                  <option value="rose">وردة</option>
                  <option value="gem">ماسة</option>
                  <option value="car">سيارة</option>
                  <option value="crown">تاج</option>
                  <option value="plane">طائرة</option>
                  <option value="castle">قلعة</option>
                </select>
                <input
                  type="text"
                  maxLength={80}
                  value={newGiftTagline}
                  onChange={(e) => setNewGiftTagline(e.target.value)}
                  placeholder="وصف مختصر"
                  className="w-full px-3 py-2 rounded-lg bg-[#07080C] border border-white/10 text-sm text-white"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 text-sm font-semibold cursor-pointer"
                >
                  إضافة للمتجر
                </button>
              </form>
            </div>
          )}

          {/* SECTION 6: PAYOUTS */}
          {section === 'payouts' && (
            <div className="rounded-xl bg-[#0F1118] border border-white/[0.08] overflow-hidden">
              <div className="p-5 border-b border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-4">
                <h2 className="text-base font-bold font-display text-white">طلبات السحب المالية</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={payoutSearch}
                      onChange={(e) => setPayoutSearch(e.target.value)}
                      placeholder="بحث..."
                      className="pr-9 pl-3 py-1.5 rounded-lg bg-[#07080C] border border-white/10 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-[#07080C] rounded-lg border border-white/[0.06]">
                    {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setPayoutFilter(status)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                          payoutFilter === status ? 'bg-[#171A24] text-white' : 'text-slate-400'
                        }`}
                      >
                        {status === 'all' ? 'الكل' : status === 'pending' ? 'معلق' : status === 'approved' ? 'معتمد' : 'مرفوض'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-[#07080C]/70 text-xs text-slate-400 border-b border-white/[0.06]">
                    <tr>
                      <th className="px-5 py-3 font-medium">المضيف</th>
                      <th className="px-5 py-3 font-medium">الماسات</th>
                      <th className="px-5 py-3 font-medium">المبلغ</th>
                      <th className="px-5 py-3 font-medium">الوسيلة</th>
                      <th className="px-5 py-3 font-medium">الحالة</th>
                      <th className="px-5 py-3 font-medium">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {filteredPayouts.map((req) => (
                      <tr key={req.id} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-3.5 text-white font-medium">{req.creatorName}</td>
                        <td className="px-5 py-3.5 font-mono text-xs text-[#F59E0B] tabular-nums">
                          {req.diamondsAmount.toLocaleString('en-US')}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-white tabular-nums">
                          ${req.usdAmount.toFixed(2)}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-300">{req.method}</td>
                        <td className="px-5 py-3.5 text-xs">
                          <span
                            className={
                              req.status === 'approved'
                                ? 'text-emerald-400'
                                : req.status === 'rejected'
                                  ? 'text-[#FB7185]'
                                  : 'text-[#F59E0B]'
                            }
                          >
                            {req.status === 'approved' ? 'معتمد' : req.status === 'rejected' ? 'مرفوض' : 'معلق'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          {req.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onModeratePayout(req, 'approved')}
                                className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300 text-xs font-medium cursor-pointer"
                              >
                                اعتماد
                              </button>
                              <button
                                type="button"
                                onClick={() => onModeratePayout(req, 'rejected')}
                                className="px-2.5 py-1 rounded-md bg-[#F43F5E]/15 text-[#FDA4AF] text-xs font-medium cursor-pointer"
                              >
                                رفض
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">مغلق</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 7: MODERATION & PLATFORM ANNOUNCEMENTS */}
          {section === 'moderation' && (
            <div className="space-y-6">
              <AdminNotifyCard />
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
              <div className="rounded-xl bg-[#0F1118] border border-white/[0.08] overflow-hidden">
                <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                  <h2 className="text-base font-bold font-display text-white">بلاغات المحتوى والغرف</h2>
                  <span className="text-xs text-slate-400 tabular-nums">{reports.length} بلاغ</span>
                </div>
                <div className="divide-y divide-white/[0.05]">
                  {reports.map((rep) => (
                    <div key={rep.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{rep.targetTitle}</p>
                        <p className="text-xs text-slate-300 leading-relaxed">{rep.reason}</p>
                        <p className="text-[11px] text-slate-500">
                          مُقدّم البلاغ: {rep.reporterName} · الحالة:{' '}
                          {rep.status === 'open' ? 'مفتوح' : rep.status === 'resolved' ? 'تمت المعالجة' : 'مغلق'}
                        </p>
                      </div>
                      {rep.status === 'open' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onModerateReport(rep, 'resolved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-medium cursor-pointer"
                          >
                            معالجة
                          </button>
                          <button
                            type="button"
                            onClick={() => onModerateReport(rep, 'dismissed')}
                            className="px-3 py-1.5 rounded-lg border border-white/10 text-slate-300 text-xs cursor-pointer"
                          >
                            تجاهل
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleAnnouncementSubmit}
                className="p-5 rounded-xl bg-[#0F1118] border border-white/[0.08] space-y-4"
              >
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-white">إعلان عام يظهر لجميع المستخدمين</h3>
                  <p className="text-xs text-slate-400">
                    يُعرض كشريط هادئ أعلى المنصة العامة عند التفعيل.
                  </p>
                </div>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  placeholder="مثال: بطولة PK الكبرى تنطلق الليلة الساعة 10 مساءً!"
                  className="w-full px-3 py-2 rounded-lg bg-[#07080C] border border-white/10 text-sm text-white"
                />
                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>تفعيل عرض الإعلان في المنصة</span>
                  <input
                    type="checkbox"
                    checked={annActive}
                    onChange={(e) => setAnnActive(e.target.checked)}
                    className="w-4 h-4 accent-[#F43F5E]"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold cursor-pointer"
                >
                  حفظ ونشر الإعلان
                </button>
              </form>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
