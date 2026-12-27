import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  CarFront,
  Check,
  Coins,
  Crown,
  Diamond,
  Gift,
  Send,
} from 'lucide-react';
import { COIN_PACKAGES, VIP_LABELS, VIP_TIERS } from '../data/catalog';
import { VIP_STYLES } from '../lib/royalThemes';
import {
  AvatarFrameId,
  CoinPackage,
  PublicProfile,
  UserProfile,
  VipTier,
  VipTierConfig,
  WalletTransaction,
} from '../types';
import { StoreSection } from './StoreSection';

interface WalletVipViewProps {
  userProfile: UserProfile | null;
  allProfiles?: PublicProfile[];
  transactions: WalletTransaction[];
  onRequireAuth: () => void;
  onTopUp: (pack: CoinPackage) => Promise<void>;
  onPurchaseVip: (tier: VipTierConfig) => Promise<void>;
  onRequestPayout: (payload: {
    diamondsAmount: number;
    method: string;
  }) => Promise<void>;
  onConvertDiamonds?: (diamondsAmount: number) => Promise<void>;
  onTransferCoins?: (recipientUid: string, amount: number, note: string) => Promise<void>;
  onClaimDailyReward?: () => Promise<void>;
  ownedInventoryKeys?: Set<string>;
  onBuyStoreItem?: (payload: {
    itemType: 'frame' | 'vehicle' | 'badge';
    itemId: string;
    priceCoins: number;
    label: string;
  }) => Promise<void>;
  onEquipFrame?: (frameId: AvatarFrameId) => Promise<void>;
}

export function WalletVipView({
  userProfile,
  allProfiles = [],
  transactions,
  onRequireAuth,
  onTopUp,
  onPurchaseVip,
  onConvertDiamonds,
  onTransferCoins,
  onClaimDailyReward,
  ownedInventoryKeys = new Set(),
  onBuyStoreItem,
  onEquipFrame,
}: WalletVipViewProps) {
  const [previewVehicle, setPreviewVehicle] = useState<{
    name: string;
    tierId: Exclude<VipTier, 'none'>;
    tierName: string;
  } | null>(null);
  const [convertAmount, setConvertAmount] = useState('500');
  const [transferRecipient, setTransferRecipient] = useState('');
  const [transferAmount, setTransferAmount] = useState('100');
  const [transferNote, setTransferNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState('');
  const [txFilter, setTxFilter] = useState<'all' | 'topup' | 'gift' | 'vip'>('all');

  const filteredTransactions =
    txFilter === 'all' ? transactions : transactions.filter((t) => t.type === txFilter);

  const handleTopUp = async (pack: CoinPackage) => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setStripeNotice('');
    setBusyId(pack.id);
    try {
      const res = await fetch('/api/stripe-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageId: pack.id,
          uid: userProfile.uid,
          origin: window.location.origin,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { url?: string };
        if (data.url) {
          window.location.href = data.url;
          return;
        }
      }
      const errBody = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
      setStripeNotice(errBody.error || `تعذر بدء الدفع عبر Stripe (${res.status}). يرجى المحاولة مجدداً.`);
    } catch {
      setStripeNotice('تعذر الاتصال ببوابة الدفع Stripe حالياً. يرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVip = async (tier: VipTierConfig) => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setBusyId(tier.id);
    try {
      await onPurchaseVip(tier);
    } finally {
      setBusyId(null);
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    const amt = Math.max(100, Math.floor(Number(convertAmount) || 0));
    setBusyId('convert');
    try {
      await onConvertDiamonds?.(amt);
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (!transferRecipient) return;
    const amt = Math.max(10, Math.floor(Number(transferAmount) || 0));
    setBusyId('transfer');
    try {
      await onTransferCoins?.(transferRecipient, amt, transferNote.trim());
      setTransferNote('');
    } finally {
      setBusyId(null);
    }
  };

  const handleDailyReward = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setBusyId('daily');
    try {
      await onClaimDailyReward?.();
    } finally {
      setBusyId(null);
    }
  };

  const transferCandidates = allProfiles.filter((p) => p.uid !== userProfile?.uid);

  const triggerPreview = (tier: VipTierConfig) => {
    setPreviewVehicle({ name: tier.vehicleName, tierId: tier.id, tierName: tier.name });
    window.setTimeout(() => setPreviewVehicle(null), 4000);
  };

  return (
    <section className="space-y-10 relative">
      {previewVehicle && (
        <div
          className={`fixed top-20 left-1/2 -translate-x-1/2 z-[100] animate-entrance-banner px-5 py-3 rounded-2xl flex items-center gap-3 max-w-[92vw] ${VIP_STYLES[previewVehicle.tierId].bannerClass}`}
        >
          <span className="w-9 h-9 rounded-full bg-black/25 flex items-center justify-center shrink-0">
            <CarFront className="w-5 h-5" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-[11px] font-semibold opacity-90">معاينة دخول {previewVehicle.tierName}</p>
            <p className="text-sm font-extrabold font-display truncate">{previewVehicle.name}</p>
          </div>
        </div>
      )}

      {/* Wallet Overview */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div className="space-y-0.5">
            <h1 className="text-xl md:text-2xl font-extrabold font-display text-white">
              المحفظة وعضويات VIP
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              اشحن رصيد العملات لإرسال الهدايا المتحركة وتفعيل مركبات الدخول الملكية والسوق.
            </p>
          </div>
          {!userProfile && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] hover:brightness-110 text-white text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap shadow-md shadow-[#F43F5E]/20"
            >
              تسجيل الدخول لعرض رصيدك
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4">
          <div className="p-5 rounded-2xl bg-gradient-to-b from-amber-500/10 to-[#0F121B] border border-amber-400/20 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-amber-200/80">
              <span>رصيد العملات</span>
              <Coins className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <p className="text-2xl md:text-3xl font-extrabold font-display text-white tabular-nums">
              {userProfile ? userProfile.coins.toLocaleString('en-US') : '0'}
            </p>
            <p className="text-[11px] text-slate-400">متاحة للهدايا والسوق و VIP</p>
          </div>

          <div className="p-5 rounded-2xl bg-gradient-to-b from-sky-500/10 to-[#0F121B] border border-sky-400/20 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-sky-200/80">
              <span>الماسات</span>
              <Diamond className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl md:text-3xl font-extrabold font-display text-white tabular-nums">
              {userProfile ? userProfile.diamonds.toLocaleString('en-US') : '0'}
            </p>
            <p className="text-[11px] text-slate-400">
              مجموع الماسات من الهدايا التي استلمتها.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#0F121B] border border-white/[0.07] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>المستوى الحالي</span>
              <Crown className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <p className="text-2xl md:text-3xl font-extrabold font-display text-white">
              {userProfile ? VIP_LABELS[userProfile.vipTier] : 'زائر'}
            </p>
            <p className="text-[11px] text-slate-400">يحصل الأعضاء الجدد على 2,500 عملة ترحيبية</p>
          </div>
        </div>
      </div>

      {/* Coin Packages */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold font-display text-white">شحن العملات عبر Stripe</h2>
          <p className="text-xs text-slate-400">
            ادفع بأمان بالبطاقة البنكية أو Apple Pay عبر Stripe لشراء العملات وإرسال الهدايا وتفعيل VIP.
          </p>
          {stripeNotice && (
            <p className="text-xs text-[#FCD34D] bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-xl px-3 py-2 mt-2">
              {stripeNotice}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          {COIN_PACKAGES.map((pack) => {
            const total = pack.coins + pack.bonusCoins;
            const anchorText =
              total >= 10000
                ? `≈ ${Math.floor(total / 5000)} قلاع ذهبية أو ${Math.floor(total / 2500)} طائرات`
                : total >= 5000
                  ? `≈ ${Math.floor(total / 2500)} طائرات خاصة أو قلعة ذهبية`
                  : total >= 2000
                    ? `≈ ${Math.floor(total / 500)} سيارات فاخرة أو تاجين`
                    : `≈ ${Math.floor(total / 20)} وردة أو سيارة فاخرة`;
            return (
            <div
              key={pack.id}
              className={`relative p-5 rounded-2xl flex flex-col justify-between gap-4 border transition-all hover:-translate-y-0.5 ${
                pack.featured
                  ? 'bg-gradient-to-b from-amber-500/12 via-[#151824] to-[#0F121B] border-[#F59E0B]/55 shadow-lg shadow-[#F59E0B]/10'
                  : 'bg-[#0F121B] border-white/[0.07] hover:border-white/15'
              }`}
            >
              {pack.featured && (
                <span className="absolute -top-2.5 left-4 px-2.5 py-0.5 rounded-full bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] text-white text-[10px] font-extrabold shadow">
                  الأكثر طلباً
                </span>
              )}
              <div className="space-y-1.5">
                <p className="text-xs text-slate-400">{pack.label}</p>
                <p className="text-2xl font-extrabold font-display text-white tabular-nums">
                  {pack.coins.toLocaleString('en-US')} عملة
                </p>
                <p className="text-xs font-semibold text-[#F59E0B] tabular-nums">
                  + {pack.bonusCoins.toLocaleString('en-US')} عملة إضافية مجاناً
                </p>
                <p className="text-[11px] text-slate-400 pt-1">{anchorText}</p>
              </div>
              <button
                type="button"
                disabled={busyId === pack.id}
                onClick={() => handleTopUp(pack)}
                className={`w-full py-2.5 min-h-[42px] rounded-xl text-sm font-bold transition-all cursor-pointer tabular-nums ${
                  pack.featured
                    ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 text-slate-950'
                    : 'bg-white/[0.07] hover:bg-white/[0.14] text-white'
                }`}
              >
                {busyId === pack.id ? 'جاري الشحن...' : `شحن الآن · $${pack.priceUsd.toFixed(2)}`}
              </button>
            </div>
            );
          })}
        </div>
      </div>

      {/* Store / Market (Frames, Entry Vehicles, Gifts) */}
      {onBuyStoreItem && (
        <StoreSection
          userProfile={userProfile}
          ownedKeys={ownedInventoryKeys}
          onRequireAuth={onRequireAuth}
          onBuyItem={onBuyStoreItem}
          onEquipFrame={onEquipFrame}
          onPreviewVehicle={(v) => {
            setPreviewVehicle({ name: v.name, tierId: v.styleTier, tierName: 'دخولية ملكية' });
            window.setTimeout(() => setPreviewVehicle(null), 4000);
          }}
        />
      )}

      {/* VIP Tiers */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold font-display text-white">عضويات VIP والغرف الخاصة</h2>
          <p className="text-xs text-slate-400">
            اشترك لفتح وإنشاء غرف خاصة بكبار المشتركين، إظهار مركبة دخولك الملكية، والتمتع بشارات وإطارات حصرية.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {VIP_TIERS.map((tier) => {
            const isCurrent = userProfile?.vipTier === tier.id;
            const style = VIP_STYLES[tier.id];
            return (
              <div
                key={tier.id}
                className={`p-5 rounded-3xl border flex flex-col justify-between gap-5 transition-all ${style.cardClass} ${style.glowShadow}`}
              >
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${style.badgeClass}`}>
                      <Crown className="w-3 h-3" />
                      <span>{tier.name}</span>
                    </span>
                    <h3 className={`text-xl font-extrabold font-display ${style.titleClass}`}>
                      {tier.name}
                    </h3>
                    <p className="text-sm text-white font-bold tabular-nums">
                      {tier.priceCoins.toLocaleString('en-US')} عملة
                    </p>
                    <p className="text-xs text-slate-300/90 inline-flex items-center gap-1.5">
                      <CarFront className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      <span>{tier.vehicleName}</span>
                    </p>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-200/90">
                    {tier.perks.map((perk) => (
                      <li key={perk} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#F59E0B]" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => triggerPreview(tier)}
                    className="w-full py-2.5 rounded-xl border border-white/15 bg-black/25 text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    معاينة تأثير الدخول الملكي
                  </button>
                  <button
                    type="button"
                    disabled={isCurrent || busyId === tier.id}
                    onClick={() => handleVip(tier)}
                    className={`w-full py-2.5 min-h-[42px] rounded-xl text-sm font-extrabold transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 cursor-default'
                        : style.buttonClass
                    }`}
                  >
                    {isCurrent
                      ? 'العضوية مفعلة ✓'
                      : busyId === tier.id
                        ? 'جاري التفعيل...'
                        : 'تفعيل العضوية الآن'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Instant Diamond -> Coin Converter */}
      <form
        onSubmit={handleConvertSubmit}
        className="p-5 md:p-6 rounded-3xl bg-gradient-to-l from-[#181623] via-[#11131B] to-[#0E1520] border border-sky-400/25 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-lg font-bold font-display text-white inline-flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-sky-400" />
              <span>تحويل الماسات إلى عملات فوراً</span>
            </h2>
            <p className="text-xs text-slate-400">
              حوّل أرباحك من الماسات إلى عملات لإرسال الهدايا أو تفعيل VIP (1 ماسة = 1 عملة · الحد الأدنى 100).
            </p>
          </div>
          {userProfile && (
            <span className="text-xs font-semibold text-sky-300 tabular-nums whitespace-nowrap">
              المتاح: {userProfile.diamonds.toLocaleString('en-US')} ماسة
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[100, 500, 1000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setConvertAmount(String(preset))}
                  className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer tabular-nums"
                >
                  {preset.toLocaleString('en-US')}
                </button>
              ))}
              {userProfile && userProfile.diamonds >= 100 && (
                <button
                  type="button"
                  onClick={() => setConvertAmount(String(userProfile.diamonds))}
                  className="px-3 py-1 rounded-full bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-semibold text-sky-300 cursor-pointer"
                >
                  تحويل الكل
                </button>
              )}
            </div>
            <input
              type="number"
              min={100}
              step={50}
              value={convertAmount}
              onChange={(e) => setConvertAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#090A0F] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-sky-400"
              placeholder="عدد الماسات للتحويل"
            />
          </div>
          <button
            type="submit"
            disabled={busyId === 'convert'}
            className="px-6 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-l from-sky-500 to-cyan-500 hover:brightness-110 disabled:opacity-60 text-slate-950 text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            {busyId === 'convert'
              ? 'جاري التحويل...'
              : `تحويل إلى ${Math.max(0, Math.floor(Number(convertAmount) || 0)).toLocaleString('en-US')} عملة`}
          </button>
        </div>
      </form>

      {/* Daily Check-In Reward */}
      {onClaimDailyReward && (
        <div className="p-5 rounded-3xl bg-gradient-to-l from-[#F59E0B]/20 via-[#15131B] to-[#0E131D] border border-[#F59E0B]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#F59E0B]/20 text-[#FCD34D] flex items-center justify-center shrink-0">
              <Gift className="w-6 h-6" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-base font-bold font-display text-white">مكافأة الدخول اليومي</h2>
              <p className="text-xs text-slate-300">
                استلم <strong className="text-[#FCD34D]">+150 عملة مجانية</strong> كل 20 ساعة لدعم أصدقائك.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyId === 'daily'}
            onClick={() => void handleDailyReward()}
            className="px-5 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap shrink-0"
          >
            {busyId === 'daily' ? 'جاري الاستلام...' : 'استلام المكافأة اليومية'}
          </button>
        </div>
      )}

      {/* Direct User-to-User Coin Transfer */}
      {onTransferCoins && (
        <form
          onSubmit={handleTransferSubmit}
          className="p-5 md:p-6 rounded-3xl bg-gradient-to-l from-[#1C1420] via-[#11131B] to-[#0F141D] border border-[#F43F5E]/25 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="text-lg font-bold font-display text-white inline-flex items-center gap-2">
              <Send className="w-5 h-5 text-[#F43F5E]" />
              <span>تحويل عملات مباشر إلى عضو</span>
            </h2>
            <p className="text-xs text-slate-400">
              تصل العملات إلى محفظة العضو المختار مباشرة وفوراً (الحد الأدنى 10 عملات).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              required
              value={transferRecipient}
              onChange={(e) => setTransferRecipient(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#090A0F] border border-white/10 text-xs sm:text-sm text-white focus:outline-none focus:border-[#F43F5E]"
            >
              <option value="">اختر العضو المستلم...</option>
              {transferCandidates.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.displayName} {p.username ? `(@${p.username})` : ''}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={10}
              step={10}
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder="عدد العملات"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#090A0F] border border-white/10 text-xs sm:text-sm text-white tabular-nums focus:outline-none focus:border-[#F43F5E]"
            />

            <input
              type="text"
              maxLength={80}
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="ملاحظة قصيرة (اختياري)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#090A0F] border border-white/10 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F43F5E]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[50, 100, 500, 1000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTransferAmount(String(preset))}
                  className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer tabular-nums"
                >
                  {preset.toLocaleString('en-US')}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={busyId === 'transfer' || !transferRecipient}
              className="px-6 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-l from-[#F43F5E] to-[#E11D48] hover:brightness-110 disabled:opacity-50 text-white text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              {busyId === 'transfer'
                ? 'جاري التحويل...'
                : `إرسال ${Math.max(0, Math.floor(Number(transferAmount) || 0)).toLocaleString('en-US')} عملة مباشرة`}
            </button>
          </div>
        </form>
      )}

      {/* Full-width Transaction History with Filter Pills */}
      <div className="rounded-3xl bg-[#0F121B] border border-white/[0.07] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold font-display text-white">سجل العمليات</h2>
              <span className="text-xs text-slate-400 tabular-nums">({filteredTransactions.length})</span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-black/30 border border-white/[0.06] self-start sm:self-auto">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'topup', label: 'شحن' },
                  { id: 'gift', label: 'هدايا' },
                  { id: 'vip', label: 'VIP' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTxFilter(f.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                    txFilter === f.id ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          {filteredTransactions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ArrowDownLeft className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">لا توجد عمليات مسجلة في هذا التصنيف</p>
              <p className="text-xs text-slate-500">
                ستظهر هنا جميع عمليات الشحن والهدايا وترقيات VIP الخاصة بحسابك.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-[#07090F]/60 text-xs text-slate-400 border-b border-white/[0.06]">
                  <tr>
                    <th className="px-5 py-3 font-medium">العملية</th>
                    <th className="px-5 py-3 font-medium">النوع</th>
                    <th className="px-5 py-3 font-medium">العملات</th>
                    <th className="px-5 py-3 font-medium">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3.5 text-slate-100">{tx.description}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-400">
                        {tx.type === 'topup'
                          ? 'شحن رصيد'
                          : tx.type === 'gift'
                            ? 'هدية'
                            : tx.type === 'vip'
                              ? 'VIP'
                              : 'سحب'}
                      </td>
                      <td
                        className={`px-5 py-3.5 font-mono text-xs tabular-nums ${
                          tx.amountCoins >= 0 ? 'text-emerald-400' : 'text-[#FB7185]'
                        }`}
                      >
                        {tx.amountCoins >= 0 ? '+' : ''}
                        {tx.amountCoins.toLocaleString('en-US')}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-300">
                        {tx.status === 'completed'
                          ? 'مكتمل'
                          : tx.status === 'approved'
                            ? 'معتمد'
                            : tx.status === 'rejected'
                              ? 'مرفوض'
                              : 'قيد المراجعة'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
    </section>
  );
}
