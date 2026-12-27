import { useCallback, useState } from 'react';
import { Award, CarFront, Check, Coins, Crown, Gift, MessageSquareHeart, Play, ShoppingBag, Sparkles } from 'lucide-react';
import { GIFT_CATALOG } from '../data/catalog';
import { AVATAR_FRAMES, VIP_STYLES } from '../lib/royalThemes';
import { AvatarFrameId, UserProfile, VipTier, VirtualGift } from '../types';
import { FramedAvatar } from './FramedAvatar';
import { ActiveGiftAnimation, GiftAnimationOverlay } from './GiftAnimationOverlay';
import { GiftIcon } from './GiftIcon';
import { ActiveVipEntrance, VipEntranceOverlay } from './VipEntranceOverlay';

export interface StoreFrameItem {
  id: AvatarFrameId;
  name: string;
  priceCoins: number;
  tagline: string;
}

export interface StoreVehicleItem {
  id: string;
  name: string;
  priceCoins: number;
  styleTier: Exclude<VipTier, 'none'>;
  tagline: string;
  imageUrl?: string;
  blendScreen?: boolean;
}

export interface StoreExtraItem {
  id: string;
  name: string;
  priceCoins: number;
  tagline: string;
  kind: 'bubble' | 'badge';
  gradientClass: string;
}

function getRarityBadge(priceCoins: number): { label: string; cls: string } {
  if (priceCoins >= 4000) {
    return {
      label: 'ملكي',
      cls: 'bg-gradient-to-l from-rose-500/30 to-amber-500/30 border border-amber-300/60 text-amber-100',
    };
  }
  if (priceCoins >= 900) {
    return {
      label: 'أسطوري',
      cls: 'bg-amber-500/20 border border-amber-400/50 text-[#FDE68A]',
    };
  }
  if (priceCoins >= 450) {
    return {
      label: 'فاخر',
      cls: 'bg-purple-500/20 border border-purple-400/45 text-purple-200',
    };
  }
  return {
    label: 'نادر',
    cls: 'bg-sky-500/20 border border-sky-400/45 text-sky-200',
  };
}

export const STORE_FRAMES: StoreFrameItem[] = [
  { id: 'silver', name: 'البلاتين اللامع', priceCoins: 200, tagline: 'بريق معدني أنيق' },
  { id: 'sapphire', name: 'الياقوت الملكي', priceCoins: 350, tagline: 'هالة زرقاء فاخرة' },
  { id: 'emerald', name: 'الزمرد الفاخر', priceCoins: 500, tagline: 'حضور أخضر هادئ' },
  { id: 'crimson', name: 'القرمزي النبيل', priceCoins: 750, tagline: 'لهب قرمزي خاطف' },
  { id: 'gold', name: 'التاج الذهبي', priceCoins: 1000, tagline: 'الأشهر في موج لايف' },
];

export const STORE_VEHICLES: StoreVehicleItem[] = [
  { id: 'veh_bmw', name: 'BMW M8 Competition', priceCoins: 900, styleTier: 'knight', tagline: 'دخولية رياضية بصوت التيربو وأضواء ليزر', imageUrl: '/vehicles/bmw_m8.jpg', blendScreen: true },
  { id: 'veh_maybach', name: 'Mercedes-Maybach S680', priceCoins: 2200, styleTier: 'prince', tagline: 'فخامة بنفسجية بصوت محرك هادئ', imageUrl: '/vehicles/maybach_s680.jpg', blendScreen: true },
  { id: 'veh_ferrari', name: 'Ferrari SF90 Stradale', priceCoins: 3200, styleTier: 'prince', tagline: 'فيراري حمراء أيقونية بسرعة خارقة', imageUrl: '/vehicles/ferrari.jpg', blendScreen: false },
  { id: 'veh_lambo', name: 'Lamborghini Revuelto', priceCoins: 3800, styleTier: 'king', tagline: 'لامبورغيني برتقالية خارقة بهالة ذهبية', imageUrl: '/vehicles/lamborghini.jpg', blendScreen: false },
  { id: 'veh_rolls', name: 'Rolls-Royce Phantom', priceCoins: 4500, styleTier: 'king', tagline: 'رولز رويس ذهبية مهيبة مع تحية ملكية', imageUrl: '/vehicles/rolls_royce.jpg', blendScreen: true },
  { id: 'veh_bugatti', name: 'Bugatti Chiron Super Sport', priceCoins: 6200, styleTier: 'emperor', tagline: 'بوغاتي شيرون الأسطورية لكبار الشخصيات', imageUrl: '/vehicles/bugatti.jpg', blendScreen: false },
  { id: 'veh_yacht', name: 'يخت الخليج الإمبراطوري', priceCoins: 7500, styleTier: 'emperor', tagline: 'أفخم دخولية بالمنصة مع صافرة اليخت', imageUrl: '/vehicles/luxury_yacht.jpg', blendScreen: false },
];

export const STORE_EXTRAS: StoreExtraItem[] = [
  {
    id: 'bubble_gold',
    name: 'فقاعة دردشة ذهبية',
    priceCoins: 350,
    tagline: 'رسائلك تلمع بالذهب داخل الغرف',
    kind: 'bubble',
    gradientClass: 'from-amber-500/30 via-yellow-500/20 to-amber-700/30 border-amber-300/60 text-amber-100',
  },
  {
    id: 'bubble_neon',
    name: 'فقاعة نيون بنفسجية',
    priceCoins: 450,
    tagline: 'توهج بنفسجي عصري يلفت الأنظار',
    kind: 'bubble',
    gradientClass: 'from-purple-600/35 via-fuchsia-500/25 to-indigo-600/30 border-fuchsia-300/60 text-purple-100',
  },
  {
    id: 'bubble_crimson',
    name: 'فقاعة قرمزية ملكية',
    priceCoins: 600,
    tagline: 'لون الملوك والسهرات الحصرية',
    kind: 'bubble',
    gradientClass: 'from-rose-600/35 via-rose-500/25 to-amber-500/25 border-rose-300/60 text-rose-100',
  },
  {
    id: 'badge_legend',
    name: 'شارة لقب: الأسطورة',
    priceCoins: 900,
    tagline: 'لقب فاخر يثبّت في شنطتك وملفك',
    kind: 'badge',
    gradientClass: 'from-sky-500/25 via-cyan-400/20 to-indigo-500/25 border-sky-300/55 text-sky-100',
  },
  {
    id: 'badge_top',
    name: 'شارة لقب: داعم القمة',
    priceCoins: 1200,
    tagline: 'أعلى شارة تقدير لكبار الداعمين',
    kind: 'badge',
    gradientClass: 'from-amber-500/30 via-rose-500/25 to-yellow-400/25 border-yellow-300/65 text-yellow-100',
  },
];

interface StoreSectionProps {
  userProfile: UserProfile | null;
  ownedKeys: Set<string>;
  onRequireAuth: () => void;
  onBuyItem: (payload: {
    itemType: 'frame' | 'vehicle' | 'badge';
    itemId: string;
    priceCoins: number;
    label: string;
  }) => Promise<void>;
  onEquipFrame?: (frameId: AvatarFrameId) => Promise<void>;
  onPreviewVehicle?: (vehicle: StoreVehicleItem) => void;
}

export function StoreSection({
  userProfile,
  ownedKeys,
  onRequireAuth,
  onBuyItem,
  onEquipFrame,
  onPreviewVehicle,
}: StoreSectionProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [tab, setTab] = useState<'frames' | 'vehicles' | 'gifts' | 'extras'>('frames');
  const [previewAnim, setPreviewAnim] = useState<ActiveGiftAnimation | null>(null);
  const [previewVehicle, setPreviewVehicle] = useState<ActiveVipEntrance | null>(null);

  const clearPreview = useCallback(() => setPreviewAnim(null), []);
  const clearVehiclePreview = useCallback(() => setPreviewVehicle(null), []);

  const handleBuy = async (
    itemType: 'frame' | 'vehicle' | 'badge',
    itemId: string,
    priceCoins: number,
    label: string,
  ) => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    const key = `${itemType}:${itemId}`;
    setBusyKey(key);
    try {
      await onBuyItem({ itemType, itemId, priceCoins, label });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePreviewGift = (gift: VirtualGift) => {
    setPreviewAnim({
      id: `preview-${gift.id}-${Date.now()}`,
      gift,
      senderName: userProfile?.displayName || 'أنت',
      recipientLabel: 'نجم الغرفة',
      quantity: 1,
    });
  };

  return (
    <div className="space-y-5">
      <GiftAnimationOverlay animation={previewAnim} onDone={clearPreview} fixed />
      <VipEntranceOverlay entrance={previewVehicle} onDone={clearVehiclePreview} fixed />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-bold font-display text-white inline-flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#F59E0B]" />
            <span>سوق موج لايف (الإطارات · الدخوليات · الهدايا · المميزات)</span>
          </h2>
          <p className="text-xs text-slate-400">
            اشترِ إطارات ومركبات دخول وفقاعات دردشة وشارات حصرية، وجرّب حركة الهدايا (الطائرة، السيارة، القلعة) مباشرة.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-xl bg-[#0F121B] border border-white/[0.07]">
          {(
            [
              { id: 'frames', label: 'الإطارات' },
              { id: 'vehicles', label: 'الدخوليات' },
              { id: 'gifts', label: 'الهدايا المتحركة' },
              { id: 'extras', label: 'الفقاعات والألقاب' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'frames' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {STORE_FRAMES.map((item) => {
            const key = `frame:${item.id}`;
            const frameMeta = AVATAR_FRAMES.find((f) => f.id === item.id);
            const owned = ownedKeys.has(key) || userProfile?.avatarFrame === item.id;
            const equipped = userProfile?.avatarFrame === item.id;
            return (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border flex flex-col items-center text-center gap-3 transition-all ${
                  equipped
                    ? 'bg-[#F59E0B]/15 border-[#F59E0B] shadow-lg shadow-[#F59E0B]/15'
                    : 'bg-[#11131B] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <FramedAvatar
                  src={userProfile?.photoURL}
                  name={userProfile?.displayName || 'موج'}
                  frame={item.id}
                  size="lg"
                />
                <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold ${getRarityBadge(item.priceCoins).cls}`}>
                  {getRarityBadge(item.priceCoins).label}
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-white">{frameMeta?.name || item.name}</p>
                  <p className="text-[11px] text-slate-400">{item.tagline}</p>
                </div>
                {owned ? (
                  <button
                    type="button"
                    disabled={equipped}
                    onClick={() => void onEquipFrame?.(item.id)}
                    className={`w-full py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 cursor-default'
                        : 'bg-white/[0.08] hover:bg-white/[0.15] text-white'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{equipped ? 'مُجهَّز' : 'تجهيز الآن'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === key}
                    onClick={() => void handleBuy('frame', item.id, item.priceCoins, item.name)}
                    className="w-full py-2 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer tabular-nums"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>{busyKey === key ? '...' : item.priceCoins.toLocaleString('en-US')}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'vehicles' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STORE_VEHICLES.map((v) => {
            const key = `vehicle:${v.id}`;
            const style = VIP_STYLES[v.styleTier];
            const owned = ownedKeys.has(key);
            return (
              <div
                key={v.id}
                className={`p-5 rounded-3xl border flex flex-col justify-between gap-4 ${style.cardClass} ${style.glowShadow}`}
              >
                <div className="space-y-3">
                  {v.imageUrl ? (
                    <div className="w-full h-28 rounded-2xl bg-black/80 border border-white/10 overflow-hidden flex items-center justify-center">
                      <img
                        src={v.imageUrl}
                        alt={v.name}
                        className={`w-full h-full ${v.blendScreen === false ? 'object-cover' : 'object-contain mix-blend-screen'}`}
                      />
                    </div>
                  ) : (
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${style.badgeClass}`}>
                      <CarFront className="w-6 h-6" />
                    </div>
                  )}
                  <div className="space-y-1">
                    <h3 className={`text-lg font-extrabold font-display ${style.titleClass}`}>
                      {v.name}
                    </h3>
                    <p className="text-xs text-slate-300/90">{v.tagline}</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewVehicle({
                        id: `veh-preview-${v.id}-${Date.now()}`,
                        vipTier: v.styleTier,
                        userName: userProfile?.displayName || 'أنت',
                        vehicleLabel: v.name,
                        imageUrl: v.imageUrl,
                        blendScreen: v.blendScreen,
                      });
                      onPreviewVehicle?.(v);
                    }}
                    className="w-full py-2 rounded-xl bg-black/30 border border-white/15 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FCD34D]" />
                    <span>معاينة الدخول بالصوت</span>
                  </button>
                  {owned ? (
                    <div className="w-full py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1">
                      <Crown className="w-3.5 h-3.5" />
                      <span>مملوك في شنطتك ✓</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey === key}
                      onClick={() => void handleBuy('vehicle', v.id, v.priceCoins, v.name)}
                      className={`w-full py-2.5 rounded-xl text-xs font-extrabold cursor-pointer tabular-nums ${style.buttonClass}`}
                    >
                      {busyKey === key
                        ? 'جاري الشراء...'
                        : `شراء الآن · ${v.priceCoins.toLocaleString('en-US')} عملة`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'gifts' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {GIFT_CATALOG.map((g) => (
            <div
              key={g.id}
              className="p-4 rounded-2xl bg-[#11131B] border border-white/[0.08] hover:border-white/20 flex flex-col items-center text-center gap-2.5 transition-all"
            >
              <div
                className="w-14 h-14 rounded-2xl bg-black/45 border flex items-center justify-center shadow-inner"
                style={{ borderColor: `${g.accent}55` }}
              >
                <GiftIcon iconKey={g.iconKey} className="w-8 h-8" color={g.accent} animated />
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-white">{g.name}</p>
                <p className="text-[10px] text-slate-400">{g.tagline}</p>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#FCD34D] text-[11px] font-bold tabular-nums">
                <Gift className="w-3 h-3" />
                {g.coins.toLocaleString('en-US')}
              </span>
              <button
                type="button"
                onClick={() => handlePreviewGift(g)}
                className="w-full py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] border border-white/10 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <Play className="w-3 h-3 fill-current" style={{ color: g.accent }} />
                <span>معاينة الحركة</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'extras' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {STORE_EXTRAS.map((item) => {
            const key = `badge:${item.id}`;
            const owned = ownedKeys.has(key);
            return (
              <div
                key={item.id}
                className={`p-5 rounded-3xl border bg-gradient-to-br flex flex-col justify-between gap-4 ${item.gradientClass}`}
              >
                <div className="space-y-2.5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/30 border border-white/15 text-[11px] font-bold">
                    {item.kind === 'bubble' ? (
                      <>
                        <MessageSquareHeart className="w-3.5 h-3.5" />
                        <span>فقاعة دردشة</span>
                      </>
                    ) : (
                      <>
                        <Award className="w-3.5 h-3.5" />
                        <span>شارة لقب</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-extrabold font-display text-white">{item.name}</h3>
                  <p className="text-xs text-white/80">{item.tagline}</p>
                </div>

                {owned ? (
                  <div className="w-full py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>مملوك في شنطتك ✓</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === key}
                    onClick={() => void handleBuy('badge', item.id, item.priceCoins, item.name)}
                    className="w-full py-2.5 rounded-xl bg-black/40 hover:bg-black/60 border border-white/25 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer tabular-nums"
                  >
                    <Coins className="w-3.5 h-3.5 text-[#FCD34D]" />
                    <span>
                      {busyKey === key
                        ? 'جاري الشراء...'
                        : `شراء الآن · ${item.priceCoins.toLocaleString('en-US')} عملة`}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
