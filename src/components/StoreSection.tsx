import { useState } from 'react';
import { CarFront, Check, Coins, Crown, Gift, ShoppingBag, Sparkles } from 'lucide-react';
import { GIFT_CATALOG } from '../data/catalog';
import { AVATAR_FRAMES, VIP_STYLES } from '../lib/royalThemes';
import { AvatarFrameId, UserProfile, VipTier } from '../types';
import { FramedAvatar } from './FramedAvatar';
import { GiftIcon } from './GiftIcon';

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
}

export const STORE_FRAMES: StoreFrameItem[] = [
  { id: 'silver', name: 'البلاتين اللامع', priceCoins: 200, tagline: 'بريق معدني أنيق' },
  { id: 'sapphire', name: 'الياقوت الملكي', priceCoins: 350, tagline: 'هالة زرقاء فاخرة' },
  { id: 'emerald', name: 'الزمرد الفاخر', priceCoins: 500, tagline: 'حضور أخضر هادئ' },
  { id: 'crimson', name: 'القرمزي النبيل', priceCoins: 750, tagline: 'لهب قرمزي خاطف' },
  { id: 'gold', name: 'التاج الذهبي', priceCoins: 1000, tagline: 'الأشهر في موج لايف' },
];

export const STORE_VEHICLES: StoreVehicleItem[] = [
  { id: 'veh_night', name: 'دراجة الليل الكلاسيكية', priceCoins: 500, styleTier: 'knight', tagline: 'دخول سماوي متألق' },
  { id: 'veh_coupe', name: 'سيارة كوبيه ذهبية', priceCoins: 1500, styleTier: 'prince', tagline: 'دخول ملكي بنفسجي' },
  { id: 'veh_limo', name: 'موكب ليموزين ملكي', priceCoins: 3000, styleTier: 'king', tagline: 'موكب ذهبي مهيب' },
  { id: 'veh_yacht', name: 'يخت الخليج الإمبراطوري', priceCoins: 5000, styleTier: 'emperor', tagline: 'أفخم دخولية بالمنصة' },
];

interface StoreSectionProps {
  userProfile: UserProfile | null;
  ownedKeys: Set<string>;
  onRequireAuth: () => void;
  onBuyItem: (payload: {
    itemType: 'frame' | 'vehicle';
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
  const [tab, setTab] = useState<'frames' | 'vehicles' | 'gifts'>('frames');

  const handleBuy = async (
    itemType: 'frame' | 'vehicle',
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-bold font-display text-white inline-flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#F59E0B]" />
            <span>سوق موج لايف (الإطارات · الدخوليات · الهدايا)</span>
          </h2>
          <p className="text-xs text-slate-400">
            اشترِ إطارات ومركبات دخول حصرية بعملاتك وتظهر مباشرة في ملفك والغرف الصوتية.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex gap-1 p-1 rounded-xl bg-[#11131B] border border-white/[0.08]">
          {(
            [
              { id: 'frames', label: 'الإطارات' },
              { id: 'vehicles', label: 'الدخوليات' },
              { id: 'gifts', label: 'الهدايا' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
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
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${style.badgeClass}`}>
                    <CarFront className="w-6 h-6" />
                  </div>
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
                    onClick={() => onPreviewVehicle?.(v)}
                    className="w-full py-2 rounded-xl bg-black/30 border border-white/15 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FCD34D]" />
                    <span>معاينة الدخول</span>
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {GIFT_CATALOG.map((g) => (
            <div
              key={g.id}
              className="p-4 rounded-2xl bg-[#11131B] border border-white/[0.08] flex flex-col items-center text-center gap-2"
            >
              <div className="w-12 h-12 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-center">
                <GiftIcon iconKey={g.iconKey} className="w-7 h-7" color={g.accent} />
              </div>
              <p className="text-xs font-bold text-white">{g.name}</p>
              <p className="text-[10px] text-slate-400">{g.tagline}</p>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#FCD34D] text-[11px] font-bold tabular-nums">
                <Gift className="w-3 h-3" />
                {g.coins.toLocaleString('en-US')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
