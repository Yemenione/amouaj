import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Backpack,
  BadgeCheck,
  Camera,
  CarFront,
  Check,
  Coins,
  Crown,
  Diamond,
  Edit3,
  Flame,
  Gift,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  LogOut,
  MapPin,
  Radio,
  Shield,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { VIP_LABELS, VIP_TIERS } from '../data/catalog';
import { calcCharmLevel, calcWealthLevel } from '../lib/audioEngine';
import { copyToClipboard, formatHandle, getNumericId, normalizeUsername } from '../lib/chatUtils';
import { compressImageFile } from '../lib/imageUpload';
import { supabase } from '../lib/supabase';
import {
  ARAB_COUNTRIES,
  AVATAR_FRAMES,
  PROFILE_COVER_PRESETS,
} from '../lib/royalThemes';
import {
  AvatarFrameId,
  DmPrivacy,
  MomentItem,
  UserProfile,
  VirtualGift,
} from '../types';
import { DailyCheckinCard } from './DailyCheckinCard';
import { FramedAvatar } from './FramedAvatar';
import { GiftIcon } from './GiftIcon';
import { MediaImage } from './MediaImage';
import { STORE_EXTRAS, STORE_VEHICLES } from './StoreSection';

interface ProfileViewProps {
  userProfile: UserProfile | null;
  moments: MomentItem[];
  giftCatalog: VirtualGift[];
  ownedInventoryKeys?: Set<string>;
  onRequireAuth: () => void;
  onUpdateFullProfile: (payload: {
    displayName: string;
    username: string;
    bio: string;
    country: string;
    avatarFrame: AvatarFrameId;
    coverUrl: string;
    photoURL?: string;
    dmPrivacy?: DmPrivacy;
  }) => Promise<void>;
  onOpenWallet: () => void;
  onOpenRankings: () => void;
  onOpenFriends?: () => void;
  onUploadPhoto?: () => void;
  onStartBroadcast: () => void;
  onSignOut?: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
  onContactSupport?: () => void;
}

type ProfileTab = 'overview' | 'bag' | 'gifts' | 'moments';

function renderCoverBg(coverUrl?: string) {
  if (!coverUrl || coverUrl.startsWith('preset:')) {
    const preset = PROFILE_COVER_PRESETS.find((p) => p.url === coverUrl) || PROFILE_COVER_PRESETS[0];
    return <div className={`w-full h-full ${preset.previewClass}`} />;
  }
  return <MediaImage src={coverUrl} alt="غلاف الملف الشخصي" className="w-full h-full object-cover" />;
}

export function ProfileView({
  userProfile,
  moments,
  giftCatalog,
  ownedInventoryKeys = new Set<string>(),
  onRequireAuth,
  onUpdateFullProfile,
  onOpenWallet,
  onOpenRankings,
  onOpenFriends,
  onUploadPhoto,
  onStartBroadcast,
  onSignOut,
  onOpenLegal,
  onContactSupport,
}: ProfileViewProps) {
  const [subTab, setSubTab] = useState<ProfileTab>('overview');
  const [equippedVehicleId, setEquippedVehicleId] = useState<string>(() => {
    if (typeof window === 'undefined' || !userProfile?.uid) return '';
    return window.localStorage.getItem(`mawj_equipped_vehicle:${userProfile.uid}`) || '';
  });
  const [equippedBubbleId, setEquippedBubbleId] = useState<string>(() => {
    if (typeof window === 'undefined' || !userProfile?.uid) return '';
    return window.localStorage.getItem(`mawj_equipped_bubble:${userProfile.uid}`) || '';
  });
  const [equippedBadgeId, setEquippedBadgeId] = useState<string>(() => {
    if (typeof window === 'undefined' || !userProfile?.uid) return '';
    return window.localStorage.getItem(`mawj_equipped_badge:${userProfile.uid}`) || '';
  });

  const handleEquipVehicle = (vehicleId: string) => {
    if (!userProfile?.uid || typeof window === 'undefined') return;
    const next = equippedVehicleId === vehicleId ? '' : vehicleId;
    setEquippedVehicleId(next);
    if (next) window.localStorage.setItem(`mawj_equipped_vehicle:${userProfile.uid}`, next);
    else window.localStorage.removeItem(`mawj_equipped_vehicle:${userProfile.uid}`);
  };

  const handleEquipExtra = (kind: 'bubble' | 'badge', id: string) => {
    if (!userProfile?.uid || typeof window === 'undefined') return;
    if (kind === 'bubble') {
      const next = equippedBubbleId === id ? '' : id;
      setEquippedBubbleId(next);
      if (next) window.localStorage.setItem(`mawj_equipped_bubble:${userProfile.uid}`, next);
      else window.localStorage.removeItem(`mawj_equipped_bubble:${userProfile.uid}`);
    } else {
      const next = equippedBadgeId === id ? '' : id;
      setEquippedBadgeId(next);
      if (next) window.localStorage.setItem(`mawj_equipped_badge:${userProfile.uid}`, next);
      else window.localStorage.removeItem(`mawj_equipped_badge:${userProfile.uid}`);
    }
  };
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleConfirmDeleteAccount = async () => {
    const trimmed = deleteConfirmText.trim().toUpperCase();
    if (trimmed !== 'DELETE' && deleteConfirmText.trim() !== 'حذف') {
      setDeleteError('اكتب كلمة حذف أو DELETE للتأكيد.');
      return;
    }
    setDeletingAccount(true);
    setDeleteError('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setDeleteError('انتهت الجلسة. سجّل الدخول ثم أعد المحاولة.');
        return;
      }
      const res = await fetch('/api/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const json = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !json.deleted) {
        setDeleteError(json.error || 'تعذر حذف الحساب. حاول لاحقاً.');
        return;
      }
      await onSignOut?.();
      setDeleteOpen(false);
      setDeleteConfirmText('');
    } catch {
      setDeleteError('تعذر الاتصال بالخادم. حاول مرة أخرى.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const [draftName, setDraftName] = useState('');
  const [draftUsername, setDraftUsername] = useState('');
  const [draftBio, setDraftBio] = useState('');
  const [draftCountry, setDraftCountry] = useState('السعودية');
  const [draftFrame, setDraftFrame] = useState<AvatarFrameId>('gold');
  const [draftCover, setDraftCover] = useState(PROFILE_COVER_PRESETS[0].url);
  const [draftPhoto, setDraftPhoto] = useState('');
  const [draftDmPrivacy, setDraftDmPrivacy] = useState<DmPrivacy>('friends');
  const [uploadingMedia, setUploadingMedia] = useState<'avatar' | 'cover' | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Only hydrate draft fields when opening the modal (never overwrite what the user is typing on background profile refreshes!)
  useEffect(() => {
    if (!editOpen || !userProfile) return;
    setDraftName(userProfile.displayName || '');
    setDraftUsername(
      normalizeUsername(userProfile.username || '') ||
        formatHandle(userProfile.username, userProfile.displayName, userProfile.uid).slice(1),
    );
    setDraftBio(userProfile.bio || '');
    setDraftCountry(userProfile.country || 'السعودية');
    setDraftFrame(userProfile.avatarFrame || 'gold');
    setDraftCover(userProfile.coverUrl || PROFILE_COVER_PRESETS[0].url);
    setDraftPhoto(userProfile.photoURL || '');
    setDraftDmPrivacy(userProfile.dmPrivacy || 'friends');
    setUploadError('');
    setSaveError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOpen]);

  if (!userProfile) {
    return (
      <section className="max-w-xl mx-auto py-16 text-center space-y-5">
        <div className="w-20 h-20 mx-auto rounded-full bg-[#11131B] border border-[#F59E0B]/35 flex items-center justify-center text-[#F59E0B] royal-gold-shadow">
          <Crown className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold font-display text-white">الملف الشخصي الملكي</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            سجّل الدخول لتخصيص غلافك، اختيار إطار الأفاتار، متابعة الأصدقاء، وعرض معرض الهدايا والمستويات الخاصة بك.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-6 py-3 min-h-[44px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-sm font-bold cursor-pointer hover:opacity-95 transition-opacity"
        >
          تسجيل الدخول إلى حسابي
        </button>
      </section>
    );
  }

  const wealth = calcWealthLevel(userProfile.spentCoins || 0);
  const charm = calcCharmLevel(userProfile.diamonds || 0);
  const myMoments = moments.filter((m) => m.authorId === userProfile.uid);
  const receivedMap = userProfile.receivedGifts || {};
  const totalGiftsCount = Object.values(receivedMap).reduce((s, n) => s + Number(n || 0), 0);

  const badges = [
    {
      id: 'verified',
      title: 'عضو موثّق',
      desc: 'حساب مفعّل وموثق بالبريد الإلكتروني',
      unlocked: true,
      icon: ShieldCheck,
      color: 'text-emerald-400',
    },
    {
      id: 'vip',
      title: 'النخبة الملكية',
      desc: userProfile.vipTier !== 'none' ? `مفعّل: ${VIP_LABELS[userProfile.vipTier]}` : 'فعّل عضوية VIP لإظهار الشارة',
      unlocked: userProfile.vipTier !== 'none',
      icon: Crown,
      color: 'text-[#FCD34D]',
    },
    {
      id: 'supporter',
      title: 'داعم سخي',
      desc: 'أنفق أكثر من 1,000 عملة في دعم المضيفين',
      unlocked: (userProfile.spentCoins || 0) >= 1000,
      icon: Award,
      color: 'text-[#FDA4AF]',
    },
    {
      id: 'creator',
      title: 'صانع محتوى',
      desc: 'نشر أول صورة أو غرفة مباشرة في موج لايف',
      unlocked: myMoments.length > 0 || (userProfile.diamonds || 0) > 0,
      icon: Flame,
      color: 'text-sky-400',
    },
  ];

  const handleImagePick = async (kind: 'avatar' | 'cover', file?: File | null) => {
    if (!file) return;
    setUploadError('');
    setUploadingMedia(kind);
    try {
      const dataUrl = await compressImageFile(file, {
        maxSide: kind === 'avatar' ? 480 : 1200,
        maxBytes: kind === 'avatar' ? 120_000 : 220_000,
      });
      if (kind === 'avatar') setDraftPhoto(dataUrl);
      else setDraftCover(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر رفع الصورة. يسمح بالصور فقط.');
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = draftName.trim().slice(0, 80);
    if (!cleanName) {
      setSaveError('اكتب الاسم الظاهر أولاً.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await onUpdateFullProfile({
        displayName: cleanName,
        username:
          normalizeUsername(draftUsername) ||
          formatHandle(userProfile.username, cleanName, userProfile.uid).slice(1),
        bio: draftBio.trim().slice(0, 200),
        country: draftCountry.slice(0, 60),
        avatarFrame: draftFrame,
        coverUrl: draftCover,
        photoURL: draftPhoto,
        dmPrivacy: draftDmPrivacy,
      });
      setEditOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'تعذر حفظ التعديل. حاول مجدداً.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-8">
      {/* Luxury Profile Hero Banner */}
      <div className="rounded-3xl bg-[#0D0F16] border border-[#F59E0B]/20 overflow-hidden royal-gold-shadow">
        <div className="relative h-44 md:h-56 overflow-hidden">
          {renderCoverBg(userProfile.coverUrl)}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F16] via-[#0D0F16]/35 to-black/15" />
          <div className="absolute top-4 left-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-xs font-semibold text-white hover:border-[#F59E0B]/60 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#FCD34D]" />
              <span>تعديل الملف</span>
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="تسجيل الخروج"
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-xs font-semibold text-slate-200 hover:border-rose-400/60 hover:text-rose-200 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-4 md:px-8 pb-6 md:pb-7 -mt-14 relative space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div className="flex flex-col items-center text-center sm:flex-row sm:items-end sm:text-right gap-3.5 sm:gap-4">
              <FramedAvatar
                src={userProfile.photoURL}
                name={userProfile.displayName}
                frame={userProfile.avatarFrame || 'gold'}
                size="xl"
                showCrown={userProfile.vipTier === 'king' || userProfile.vipTier === 'emperor'}
              />
              <div className="space-y-1.5 pb-1">
                <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold font-display text-white inline-flex items-center justify-center sm:justify-start gap-2">
                  <span>{userProfile.displayName}</span>
                  {userProfile.isVerified && (
                    <BadgeCheck className="w-5 h-5 sm:w-6 sm:h-6 text-sky-400 shrink-0" aria-label="حساب موثق" />
                  )}
                </h1>
                <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap text-xs text-slate-300">
                  <span className="px-2 py-0.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[#FCD34D] font-bold inline-flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    {VIP_LABELS[userProfile.vipTier]}
                  </span>
                  <button
                    type="button"
                    dir="ltr"
                    onClick={() => void copyToClipboard(getNumericId(userProfile.uid, userProfile.numericId))}
                    className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                      getNumericId(userProfile.uid, userProfile.numericId).length <= 5
                        ? 'bg-gradient-to-l from-amber-500/30 to-rose-500/25 border border-amber-300/60 text-[#FDE047] shadow-sm shadow-amber-500/20'
                        : 'bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-[#FDE68A]'
                    }`}
                    title="انسخ رقم الـ ID الخاص بك"
                  >
                    ID: {getNumericId(userProfile.uid, userProfile.numericId)}
                  </button>
                  {userProfile.country && (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <MapPin className="w-3 h-3" />
                      {userProfile.country}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] text-[11px] text-slate-300">
                    <Shield className="w-3 h-3 text-emerald-400" />
                    {userProfile.dmPrivacy === 'everyone' ? 'رسائل: الجميع' : 'رسائل: الأصدقاء فقط'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300/90 max-w-xl leading-relaxed pt-1">
                  {userProfile.bio || 'أضف نبذة شخصية عنك من زر تعديل الملف ليراها الزوار في الغرف والمكالمات.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onStartBroadcast}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-2xl bg-gradient-to-l from-[#F59E0B] via-[#F43F5E] to-[#E11D48] hover:brightness-110 text-white text-xs font-bold cursor-pointer whitespace-nowrap shadow-md shadow-[#F43F5E]/20"
              >
                <Radio className="w-4 h-4" />
                <span>ابدأ غرفة</span>
              </button>
              <button
                type="button"
                onClick={onOpenWallet}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#FCD34D] hover:bg-[#F59E0B]/25 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Wallet className="w-4 h-4" />
                <span>المحفظة وVIP</span>
              </button>
              {onOpenFriends && (
                <button
                  type="button"
                  onClick={onOpenFriends}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-2xl bg-white/[0.05] border border-white/10 text-slate-200 hover:bg-white/10 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-4 h-4 text-emerald-400" />
                  <span>الأصدقاء</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenRankings}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-2xl bg-white/[0.05] border border-white/10 text-slate-200 hover:bg-white/10 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-[#F59E0B]" />
                <span>المتصدرون</span>
              </button>
            </div>
          </div>

          {/* Clean Social Row */}
          <div className="grid grid-cols-3 gap-2 pt-4 border-t border-white/[0.08] text-center">
            <div className="py-2 rounded-2xl bg-white/[0.025]">
              <p className="text-lg sm:text-xl font-extrabold font-display text-white tabular-nums">
                {(userProfile.followersCount || 0).toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-400">متابعون</p>
            </div>
            <div className="py-2 rounded-2xl bg-white/[0.025]">
              <p className="text-lg sm:text-xl font-extrabold font-display text-white tabular-nums">
                {(userProfile.followingCount || 0).toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-400">يتابع</p>
            </div>
            <div className="py-2 rounded-2xl bg-white/[0.025]">
              <p className="text-lg sm:text-xl font-extrabold font-display text-[#FDA4AF] tabular-nums">
                {totalGiftsCount.toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-400">الهدايا</p>
            </div>
          </div>

          {/* Luxury Balance Spotlight Cards (Gold Coins · Silver Game Coins · Diamonds) */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onOpenWallet}
              className="text-right p-3 sm:p-4 rounded-2xl bg-gradient-to-l from-[#F59E0B]/18 via-[#15131A] to-[#11131B] border border-[#F59E0B]/30 hover:border-[#F59E0B]/60 transition-colors cursor-pointer space-y-1"
            >
              <p className="text-[10px] sm:text-[11px] text-[#FCD34D] inline-flex items-center gap-1 font-semibold">
                <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="truncate">العملات</span>
              </p>
              <p className="text-base sm:text-2xl font-extrabold font-display text-white tabular-nums">
                {userProfile.coins.toLocaleString('en-US')}
              </p>
            </button>
            <div
              className="text-right p-3 sm:p-4 rounded-2xl bg-gradient-to-l from-slate-300/20 via-[#151821] to-[#11131B] border border-slate-300/35 space-y-1"
              title="عملات الألعاب الفضية الخاصة بلعبة لودو"
            >
              <p className="text-[10px] sm:text-[11px] text-slate-200 inline-flex items-center gap-1 font-semibold">
                <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-300 shrink-0" />
                <span className="truncate">فضة اللعب</span>
              </p>
              <p className="text-base sm:text-2xl font-extrabold font-display text-slate-100 tabular-nums">
                {(userProfile.gameCoins ?? 1000).toLocaleString('en-US')}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenWallet}
              className="text-right p-3 sm:p-4 rounded-2xl bg-gradient-to-l from-sky-500/18 via-[#111520] to-[#11131B] border border-sky-400/30 hover:border-sky-400/60 transition-colors cursor-pointer space-y-1"
            >
              <p className="text-[10px] sm:text-[11px] text-sky-300 inline-flex items-center gap-1 font-semibold">
                <Diamond className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="truncate">الماسات</span>
              </p>
              <p className="text-base sm:text-2xl font-extrabold font-display text-white tabular-nums">
                {userProfile.diamonds.toLocaleString('en-US')}
              </p>
            </button>
          </div>
        </div>
      </div>

      {/* 7-Day Daily Check-in Reward Streak */}
      <DailyCheckinCard uid={userProfile.uid} />

      {/* Sub-navigation Tabs (full-width clean grid on mobile) */}
      <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 bg-[#11131B] rounded-2xl border border-white/[0.08] w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setSubTab('overview')}
          className={`px-2.5 sm:px-5 py-2.5 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
            subTab === 'overview'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          المستويات
        </button>
        <button
          type="button"
          onClick={() => setSubTab('bag')}
          className={`px-2.5 sm:px-5 py-2.5 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold cursor-pointer transition-all whitespace-nowrap inline-flex items-center justify-center gap-1 ${
            subTab === 'bag'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Backpack className="w-3.5 h-3.5 shrink-0" />
          <span>الشنطة</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('gifts')}
          className={`px-2.5 sm:px-5 py-2.5 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
            subTab === 'gifts'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          الهدايا ({totalGiftsCount})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('moments')}
          className={`px-2.5 sm:px-5 py-2.5 min-h-[40px] rounded-xl text-[11px] sm:text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
            subTab === 'moments'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          الصور ({myMoments.length})
        </button>
      </div>

      {subTab === 'bag' && (
        <div className="space-y-5">
          {/* Avatar Frames Inventory */}
          <div className="rounded-3xl bg-[#11131B] border border-white/[0.08] p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold font-display text-white inline-flex items-center gap-2">
                <Backpack className="w-5 h-5 text-[#F59E0B]" />
                <span>إطارات الصورة الشخصية</span>
              </h2>
              <span className="text-xs text-slate-400">اضغط لتجهيز الإطار فوراً</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {AVATAR_FRAMES.map((fr) => {
                const equipped = (userProfile.avatarFrame || 'none') === fr.id;
                return (
                  <button
                    key={fr.id}
                    type="button"
                    onClick={() => {
                      if (equipped) return;
                      void onUpdateFullProfile({
                        displayName: userProfile.displayName,
                        username:
                          userProfile.username ||
                          formatHandle(userProfile.username, userProfile.displayName, userProfile.uid).slice(1),
                        bio: userProfile.bio || '',
                        country: userProfile.country || 'السعودية',
                        avatarFrame: fr.id,
                        coverUrl: userProfile.coverUrl || PROFILE_COVER_PRESETS[0]?.url || 'preset:royal_gold',
                        photoURL: userProfile.photoURL,
                        dmPrivacy: userProfile.dmPrivacy || 'friends',
                      });
                    }}
                    className={`p-3 rounded-2xl border flex flex-col items-center gap-2.5 text-center transition-all cursor-pointer ${
                      equipped
                        ? 'bg-[#F59E0B]/15 border-[#F59E0B] shadow-lg shadow-[#F59E0B]/15'
                        : 'bg-[#090A0F]/60 border-white/[0.08] hover:border-white/25'
                    }`}
                  >
                    <FramedAvatar
                      src={userProfile.photoURL}
                      name={userProfile.displayName}
                      frame={fr.id}
                      size="md"
                    />
                    <span className="text-xs font-bold text-white truncate max-w-full">{fr.name}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        equipped ? 'bg-[#F59E0B] text-slate-950' : 'bg-white/[0.06] text-slate-300'
                      }`}
                    >
                      {equipped && <Check className="w-3 h-3" />}
                      <span>{equipped ? 'مُجهَّز' : 'تجهيز'}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Owned Store Vehicles — 1-Tap Equip */}
          <div className="rounded-3xl bg-[#11131B] border border-white/[0.08] p-5 md:p-6 space-y-4">
            <h2 className="text-base sm:text-lg font-bold font-display text-white inline-flex items-center gap-2">
              <CarFront className="w-5 h-5 text-[#F59E0B]" />
              <span>مركبات الدخول المملوكة (BMW · مايباخ · رولز رويس · اليخت)</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STORE_VEHICLES.filter((v) => ownedInventoryKeys.has(`vehicle:${v.id}`)).length === 0 ? (
                <p className="text-xs text-slate-400 col-span-full py-2">
                  لم تشترِ مركبة من السوق بعد. يمكنك امتلاك BMW أو Maybach أو Rolls-Royce من قسم المحفظة ← السوق.
                </p>
              ) : (
                STORE_VEHICLES.filter((v) => ownedInventoryKeys.has(`vehicle:${v.id}`)).map((v) => {
                  const isEq = equippedVehicleId === v.id;
                  return (
                    <div
                      key={v.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                        isEq
                          ? 'bg-[#F59E0B]/15 border-[#F59E0B]'
                          : 'bg-black/30 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {v.imageUrl && (
                          <div className="w-16 h-11 rounded-xl bg-black/80 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                            <img
                              src={v.imageUrl}
                              alt={v.name}
                              className={`w-full h-full ${v.blendScreen === false ? 'object-cover' : 'object-contain mix-blend-screen'}`}
                            />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-white truncate">{v.name}</p>
                          <p className="text-[11px] text-slate-400 truncate">{v.tagline}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleEquipVehicle(v.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                          isEq
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : 'bg-[#F59E0B] text-slate-950'
                        }`}
                      >
                        {isEq ? 'مُجهَّزة ✓' : 'تجهيز للدخول'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Owned Chat Bubbles & Prestige Badges — 1-Tap Active Selector */}
          {STORE_EXTRAS.some((e) => ownedInventoryKeys.has(`badge:${e.id}`)) && (
            <div className="rounded-3xl bg-[#0F121B] border border-white/[0.07] p-5 md:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold font-display text-white">
                  فقاعات الدردشة والشارات (اضغط للتجهيز)
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {STORE_EXTRAS.filter((e) => ownedInventoryKeys.has(`badge:${e.id}`)).map((e) => {
                  const isActive =
                    e.kind === 'bubble' ? equippedBubbleId === e.id : equippedBadgeId === e.id;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => handleEquipExtra(e.kind, e.id)}
                      className={`px-3.5 py-2 rounded-full border bg-gradient-to-l text-xs font-bold cursor-pointer transition-all inline-flex items-center gap-1.5 ${e.gradientClass} ${
                        isActive ? 'ring-2 ring-white/80 scale-[1.03]' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      {isActive && <Check className="w-3.5 h-3.5" />}
                      <span>{e.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active VIP Entry Vehicle */}
          <div className="rounded-3xl bg-gradient-to-l from-[#1C1612] via-[#12131B] to-[#0E131D] border border-[#F59E0B]/25 p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#FCD34D] flex items-center justify-center shrink-0">
                <CarFront className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#FCD34D]">مركبة الدخول الملكي</p>
                <p className="text-sm sm:text-base font-bold text-white">
                  {VIP_TIERS.find((t) => t.id === userProfile.vipTier)?.vehicleName ||
                    'لا توجد مركبة مفعّلة بعد — فعّل VIP لامتلاك مركبة دخول حصرية'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenWallet}
              className="px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              {userProfile.vipTier === 'none' ? 'استكشاف عضويات VIP' : 'ترقية VIP والمركبة'}
            </button>
          </div>
        </div>
      )}

      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6">
          {/* XP Progress */}
          <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-6 space-y-6">
            <h2 className="text-lg font-bold font-display text-white">تقدم المستويات الملكية</h2>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 text-slate-200 font-medium">
                  <Award className="w-4 h-4 text-[#F59E0B]" />
                  مستوى الثراء (الدعم والهدايا)
                </span>
                <span className="font-mono tabular-nums text-[#FCD34D]">Lv.{wealth.level}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#08090E] overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full bg-gradient-to-l from-[#FCD34D] to-[#D97706] transition-all duration-300"
                  style={{ width: `${wealth.progressPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                {(userProfile.spentCoins || 0).toLocaleString('en-US')} /{' '}
                {wealth.nextAt.toLocaleString('en-US')} عملة للترقية التالية
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 text-slate-200 font-medium">
                  <Flame className="w-4 h-4 text-[#F43F5E]" />
                  مستوى الجاذبية (البث والشعبية)
                </span>
                <span className="font-mono tabular-nums text-[#FDA4AF]">Lv.{charm.level}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#08090E] overflow-hidden border border-white/[0.06]">
                <div
                  className="h-full bg-gradient-to-l from-[#F43F5E] to-[#E11D48] transition-all duration-300"
                  style={{ width: `${charm.progressPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                {userProfile.diamonds.toLocaleString('en-US')} /{' '}
                {charm.nextAt.toLocaleString('en-US')} ماسة للترقية التالية
              </p>
            </div>
          </div>

          {/* Achievement Badges */}
          <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-6 space-y-4">
            <h2 className="text-lg font-bold font-display text-white">الأوسمة والشارات</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {badges.map((badge) => {
                const Icon = badge.icon;
                return (
                  <div
                    key={badge.id}
                    className={`p-3.5 rounded-xl border space-y-1 ${
                      badge.unlocked
                        ? 'bg-white/[0.04] border-[#F59E0B]/30'
                        : 'bg-[#08090E]/60 border-white/[0.06] opacity-55'
                    }`}
                  >
                    <Icon className={`w-5 h-5 ${badge.unlocked ? badge.color : 'text-slate-500'}`} />
                    <p className="text-sm font-semibold text-white">{badge.title}</p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{badge.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {subTab === 'gifts' && (
        <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold font-display text-white flex items-center gap-2">
              <Gift className="w-5 h-5 text-[#F59E0B]" />
              معرض الهدايا المستلمة
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              الإجمالي: {totalGiftsCount} هدية
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {giftCatalog.map((gift) => {
              const count = Number(receivedMap[gift.id] || 0);
              return (
                <div
                  key={gift.id}
                  className={`flex flex-col items-center gap-2 p-4 rounded-2xl border text-center ${
                    count > 0
                      ? 'bg-white/[0.04] border-[#F59E0B]/35'
                      : 'bg-[#08090E]/60 border-white/[0.06] opacity-50'
                  }`}
                >
                  <GiftIcon iconKey={gift.iconKey} className="w-8 h-8" color={gift.accent} />
                  <p className="text-xs font-semibold text-white truncate max-w-full">{gift.name}</p>
                  <span className="text-xs font-mono tabular-nums text-[#FCD34D]">×{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'moments' && (
        <div className="space-y-4">
          {onUploadPhoto && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onUploadPhoto}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F43F5E] hover:bg-[#E11D48] text-white text-xs font-semibold cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>رفع صورة جديدة</span>
              </button>
            </div>
          )}
          {myMoments.length === 0 ? (
            <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-10 text-center space-y-2">
              <ImageIcon className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-white">لم تنشر أي صور بعد</p>
              <p className="text-xs text-slate-400">شارك صورك من تبويب الصور لتظهر في معرض ملفك الشخصي.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {myMoments.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl overflow-hidden bg-[#11131B] border border-white/[0.08]"
                >
                  <div className="relative aspect-[3/4] bg-black">
                    <MediaImage src={m.mediaUrl} alt={m.caption} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                    <div className="absolute bottom-3 inset-x-3 space-y-1">
                      <p className="text-xs text-white line-clamp-2">{m.caption}</p>
                      <p className="text-[11px] text-slate-300 inline-flex items-center gap-1 tabular-nums">
                        <Heart className="w-3 h-3 text-[#F43F5E]" />
                        {m.likesCount.toLocaleString('en-US')}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#0D0F16] border border-[#F59E0B]/30 p-6 space-y-6 royal-gold-shadow"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h2 className="text-lg font-bold font-display text-white">تعديل الملف الشخصي الملكي</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="إغلاق"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Live Preview with Real Avatar & Cover Upload */}
            <div className="rounded-2xl overflow-hidden border border-white/10">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleImagePick('avatar', file);
                }}
              />
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleImagePick('cover', file);
                }}
              />
              <div className="relative h-28 overflow-hidden">
                {renderCoverBg(draftCover)}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F16] via-transparent to-black/25" />
                <button
                  type="button"
                  disabled={uploadingMedia !== null}
                  onClick={() => coverInputRef.current?.click()}
                  className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/65 hover:bg-black/80 border border-white/20 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#FCD34D]" />
                  <span>{uploadingMedia === 'cover' ? 'جاري الرفع...' : 'رفع صورة غلاف'}</span>
                </button>
              </div>
              <div className="px-4 pb-4 -mt-10 flex items-end justify-between gap-3 relative">
                <div className="flex items-end gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <FramedAvatar
                      src={draftPhoto || userProfile.photoURL}
                      name={draftName || userProfile.displayName}
                      frame={draftFrame}
                      size="lg"
                    />
                    <button
                      type="button"
                      disabled={uploadingMedia !== null}
                      onClick={() => avatarInputRef.current?.click()}
                      aria-label="رفع صورة شخصية"
                      className="absolute -bottom-1 -left-1 w-7 h-7 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 flex items-center justify-center shadow-lg cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="pb-1 min-w-0">
                    <p className="text-sm font-bold text-white truncate">
                      {draftName || userProfile.displayName}
                    </p>
                    <p className="text-[11px] text-[#FCD34D]">
                      {uploadingMedia === 'avatar'
                        ? 'جاري تجهيز الصورة الشخصية...'
                        : 'اضغط الكاميرا لتغيير صورتك أو الزر بالأعلى للغلاف'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
            {uploadError && <p className="text-xs text-[#FB7185]">{uploadError}</p>}

            {/* Display Name FIRST at the top so it is always easy to find & edit */}
            <div className="space-y-1.5">
              <label htmlFor="edit-display-name" className="text-xs font-bold text-[#FDE68A] block">
                الاسم الظاهر
              </label>
              <input
                id="edit-display-name"
                type="text"
                maxLength={80}
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  if (saveError) setSaveError('');
                }}
                placeholder="اكتب اسمك الظاهر هنا"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#08090E] border border-[#F59E0B]/40 text-sm text-white focus:outline-none focus:border-[#F59E0B]"
              />
              {saveError && <p className="text-xs font-bold text-rose-400">{saveError}</p>}
            </div>

            {/* Avatar Frame Picker */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 block">إطار الصورة الشخصية</label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {AVATAR_FRAMES.map((fr) => (
                  <button
                    key={fr.id}
                    type="button"
                    onClick={() => setDraftFrame(fr.id)}
                    className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border text-[11px] cursor-pointer transition-colors ${
                      draftFrame === fr.id
                        ? 'bg-white/[0.08] border-[#F59E0B] text-white'
                        : 'bg-[#08090E] border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span className={`w-7 h-7 rounded-full bg-[#171A24] ${fr.ringClass}`} />
                    <span className="truncate max-w-full">{fr.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Cover Banner Picker */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 block">غلاف الملف الشخصي</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PROFILE_COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraftCover(preset.url)}
                    className={`relative h-16 rounded-xl overflow-hidden border text-xs font-semibold cursor-pointer transition-all ${
                      draftCover === preset.url
                        ? 'border-[#F59E0B] ring-1 ring-[#F59E0B]'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    {renderCoverBg(preset.url)}
                    <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                      {preset.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Country Picker */}
            <div className="space-y-1">
              <label htmlFor="edit-country" className="text-xs text-slate-300 block">
                الدولة
              </label>
              <select
                id="edit-country"
                value={draftCountry}
                onChange={(e) => setDraftCountry(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#08090E] border border-white/10 text-sm text-white"
              >
                {ARAB_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="edit-bio" className="text-xs text-slate-300 block">
                النبذة الشخصية (بايو)
              </label>
              <textarea
                id="edit-bio"
                rows={3}
                maxLength={200}
                value={draftBio}
                onChange={(e) => setDraftBio(e.target.value)}
                placeholder="اكتب جملة قصيرة تعبر عنك أو عن محتوى غرفتك..."
                className="w-full px-3 py-2.5 rounded-xl bg-[#08090E] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F59E0B]"
              />
            </div>

            {/* DM Privacy Setting */}
            <div className="p-3.5 rounded-xl bg-[#08090E] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>خصوصية الدردشة الخاصة</span>
                </p>
                <p className="text-[11px] text-slate-400">
                  اختر من يمكنه مراسلتك مباشرة في الدردشة الخاصة.
                </p>
              </div>
              <div className="inline-flex p-1 rounded-lg bg-[#11131B] border border-white/10 shrink-0">
                <button
                  type="button"
                  onClick={() => setDraftDmPrivacy('friends')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    draftDmPrivacy === 'friends'
                      ? 'bg-[#F59E0B] text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الأصدقاء فقط
                </button>
                <button
                  type="button"
                  onClick={() => setDraftDmPrivacy('everyone')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    draftDmPrivacy === 'everyone'
                      ? 'bg-[#F59E0B] text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الجميع
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2.5 text-sm text-slate-300 hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct Support & Verification Request Card (Official Mawj DM) */}
      {onContactSupport && userProfile && (
        <button
          type="button"
          onClick={onContactSupport}
          className="w-full rounded-2xl bg-gradient-to-l from-[#131C2E] to-[#0F121B] hover:brightness-110 border border-sky-400/25 px-4 py-3 flex items-center justify-between gap-3 text-right cursor-pointer transition-all"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-sky-300 shrink-0">
              <BadgeCheck className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-white truncate">الدعم الفني وطلب التوثيق</p>
              <p className="text-[11px] text-slate-400 truncate">
                تواصل مباشرة مع إدارة موج لايف لاستفسارات الشحن أو علامة التوثيق
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-sky-500/20 text-sky-300 text-[11px] font-bold shrink-0">
            مراسلة
          </span>
        </button>
      )}

      {/* Compact English Legal & Privacy Mini-List */}
      {onOpenLegal && (
        <div
          dir="ltr"
          className="rounded-2xl bg-[#0F121B] border border-white/[0.07] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px]"
        >
          <span className="text-slate-500 font-medium">Privacy & Legal</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="text-slate-300 hover:text-[#FCD34D] font-semibold cursor-pointer transition-colors"
            >
              Privacy Policy
            </button>
            <span className="text-white/15">•</span>
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="text-slate-300 hover:text-[#FCD34D] font-semibold cursor-pointer transition-colors"
            >
              Terms of Service
            </button>
          </div>
        </div>
      )}

      {/* Isolated Danger Zone far below legal links so users never tap Delete Account accidentally */}
      {userProfile && (
        <div className="mt-10 pt-8 border-t border-white/[0.04] flex justify-center sm:justify-end">
          <button
            type="button"
            onClick={() => {
              setDeleteError('');
              setDeleteConfirmText('');
              setDeleteOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-rose-950/35 hover:bg-rose-900/45 border border-rose-500/20 text-[11px] font-semibold text-rose-400/80 hover:text-rose-300 cursor-pointer transition-colors inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>حذف الحساب نهائياً</span>
          </button>
        </div>
      )}

      {/* Permanent Account Deletion Confirmation Modal */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deletingAccount && setDeleteOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#11131B] border border-rose-500/35 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white inline-flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>حذف الحساب نهائياً</span>
              </h3>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              هذا الإجراء نهائي ولا يمكن التراجع عنه؛ سيُحذف حسابك وملفك الشخصي وغرفك النشطة. للتأكيد اكتب{' '}
              <span className="font-bold text-rose-300">حذف</span> أو{' '}
              <span className="font-mono font-bold text-rose-300">DELETE</span>.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="اكتب حذف للتأكيد"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/15 focus:border-rose-400 text-sm text-white outline-none"
            />
            {deleteError && <p className="text-xs text-rose-300 font-semibold">{deleteError}</p>}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => void handleConfirmDeleteAccount()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {deletingAccount ? 'جاري الحذف...' : 'تأكيد الحذف النهائي'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
