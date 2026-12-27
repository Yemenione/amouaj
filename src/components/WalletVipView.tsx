import { useState } from 'react';
import {
  CarFront,
  Check,
  Coins,
  Crown,
  Diamond,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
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
import { StripeCheckoutModal } from './StripeCheckoutModal';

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
  onBackToProfile?: () => void;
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
  onRequireAuth,
  onBackToProfile,
  onPurchaseVip,
  ownedInventoryKeys = new Set(),
  onBuyStoreItem,
  onEquipFrame,
}: WalletVipViewProps) {
  const [activeTab, setActiveTab] = useState<'recharge' | 'store' | 'vip'>('recharge');
  const [selectedPackId, setSelectedPackId] = useState<string>(
    () => COIN_PACKAGES.find((p) => p.featured)?.id || COIN_PACKAGES[0]?.id || '',
  );
  const [previewVehicle, setPreviewVehicle] = useState<{
    name: string;
    tierId: Exclude<VipTier, 'none'>;
    tierName: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState('');
  const [checkoutSecret, setCheckoutSecret] = useState<string | null>(null);
  const [checkoutPack, setCheckoutPack] = useState<CoinPackage | null>(null);

  const selectedPack =
    COIN_PACKAGES.find((p) => p.id === selectedPackId) || COIN_PACKAGES[0];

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
          embedded: true,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { clientSecret?: string; url?: string };
        if (data.clientSecret) {
          setCheckoutPack(pack);
          setCheckoutSecret(data.clientSecret);
          return;
        }
        if (data.url) {
          window.location.href = data.url;
          return;
        }
      }
      const errBody = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
      setStripeNotice(errBody.error || `تعذر بدء الدفع (${res.status}). حاول مجدداً.`);
    } catch {
      setStripeNotice('تعذر الاتصال ببوابة الدفع حالياً. حاول مجدداً.');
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

  const triggerPreview = (tier: VipTierConfig) => {
    setPreviewVehicle({ name: tier.vehicleName, tierId: tier.id, tierName: tier.name });
    window.setTimeout(() => setPreviewVehicle(null), 4000);
  };

  return (
    <section className="max-w-3xl mx-auto space-y-5 relative pb-8">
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

      {/* Compact Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToProfile && (
            <button
              type="button"
              onClick={onBackToProfile}
              aria-label="العودة إلى حسابي"
              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-sm font-bold text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
            >
              →
            </button>
          )}
          <h1 className="text-lg sm:text-xl font-extrabold font-display text-white truncate">
            المحفظة
          </h1>
        </div>

        {!userProfile ? (
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-4 py-2 rounded-full bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            تسجيل الدخول
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-[11px] font-bold text-[#FCD34D] shrink-0">
            <Crown className="w-3.5 h-3.5" />
            <span>{VIP_LABELS[userProfile.vipTier]}</span>
          </span>
        )}
      </div>

      {/* Sleek Unified Balance Card (TikTok / Bigo style) */}
      <div className="rounded-3xl bg-gradient-to-l from-[#1C160C] via-[#121520] to-[#0E1624] border border-amber-400/25 p-5 flex items-center justify-between gap-4 shadow-xl shadow-black/30">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] text-amber-200/80 inline-flex items-center gap-1.5 font-semibold">
            <Coins className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>رصيد العملات</span>
          </p>
          <p className="text-3xl sm:text-4xl font-extrabold font-display text-white tabular-nums tracking-tight">
            {userProfile ? userProfile.coins.toLocaleString('en-US') : '0'}
          </p>
        </div>

        <div className="h-12 w-px bg-white/10 shrink-0" />

        <div className="space-y-1 text-left shrink-0">
          <p className="text-[11px] text-sky-200/80 inline-flex items-center gap-1.5 font-semibold">
            <Diamond className="w-3.5 h-3.5 text-sky-400" />
            <span>الماسات</span>
          </p>
          <p className="text-xl sm:text-2xl font-extrabold font-display text-sky-100 tabular-nums">
            {userProfile ? userProfile.diamonds.toLocaleString('en-US') : '0'}
          </p>
        </div>
      </div>

      {/* Segmented App-Style Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#0F121B] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setActiveTab('recharge')}
          className={`py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            activeTab === 'recharge'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Coins className="w-3.5 h-3.5" />
          <span>شحن</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('store')}
          className={`py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            activeTab === 'store'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>المتجر</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('vip')}
          className={`py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            activeTab === 'vip'
              ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Crown className="w-3.5 h-3.5" />
          <span>VIP</span>
        </button>
      </div>

      {/* TAB 1: SLEEK RECHARGE SHEET */}
      {activeTab === 'recharge' && (
        <div className="rounded-3xl bg-[#0F121B] border border-white/[0.08] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-white inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F59E0B]" />
              <span>اختر باقة الشحن</span>
            </h2>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300/90">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>دفع آمن</span>
            </span>
          </div>

          {stripeNotice && (
            <p className="text-xs text-[#FCD34D] bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-xl px-3 py-2">
              {stripeNotice}
            </p>
          )}

          {/* Compact 2-Column Mobile Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {COIN_PACKAGES.map((pack) => {
              const isSelected = selectedPack?.id === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => setSelectedPackId(pack.id)}
                  className={`relative p-3.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-b from-amber-500/20 to-[#151824] border-[#F59E0B] ring-2 ring-[#F59E0B]/35 scale-[1.01]'
                      : 'bg-black/35 border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  {pack.featured && (
                    <span className="absolute -top-2 px-2 py-0.5 rounded-full bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] text-white text-[9px] font-extrabold shadow">
                      الأشهر
                    </span>
                  )}
                  <div className="w-9 h-9 rounded-full bg-amber-500/15 flex items-center justify-center">
                    <Coins className="w-5 h-5 text-[#FCD34D]" />
                  </div>
                  <p className="text-base sm:text-lg font-extrabold font-display text-white tabular-nums leading-tight">
                    {pack.coins.toLocaleString('en-US')}
                  </p>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-bold tabular-nums">
                    +{pack.bonusCoins.toLocaleString('en-US')} هدية
                  </span>
                  <p className="text-xs font-extrabold text-[#FCD34D] tabular-nums pt-0.5">
                    ${pack.priceUsd.toFixed(2)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Primary Instant Checkout Button */}
          {selectedPack && (
            <button
              type="button"
              disabled={busyId === selectedPack.id}
              onClick={() => void handleTopUp(selectedPack)}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-l from-[#F59E0B] via-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-sm font-extrabold cursor-pointer shadow-lg shadow-[#F59E0B]/20 flex items-center justify-center gap-2 tabular-nums"
            >
              <Coins className="w-4 h-4" />
              <span>
                {busyId === selectedPack.id
                  ? 'جاري فتح بوابة الدفع الآمنة...'
                  : `شحن ${(selectedPack.coins + selectedPack.bonusCoins).toLocaleString('en-US')} عملة · $${selectedPack.priceUsd.toFixed(2)}`}
              </span>
            </button>
          )}

          <p className="text-[10px] text-center text-slate-500">
            يدعم البطاقات البنكية و Apple Pay و Google Pay · تُضاف العملات لحسابك تلقائياً فور الدفع.
          </p>
        </div>
      )}

      {/* TAB 2: STORE / MARKET */}
      {activeTab === 'store' && onBuyStoreItem && (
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

      {/* TAB 3: VIP TIERS */}
      {activeTab === 'vip' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {VIP_TIERS.map((tier) => {
            const isCurrent = userProfile?.vipTier === tier.id;
            const style = VIP_STYLES[tier.id];
            return (
              <div
                key={tier.id}
                className={`p-4 sm:p-5 rounded-3xl border flex flex-col justify-between gap-4 transition-all ${style.cardClass} ${style.glowShadow}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${style.badgeClass}`}>
                      <Crown className="w-3 h-3" />
                      <span>{tier.name}</span>
                    </span>
                    <span className="text-xs font-extrabold text-white tabular-nums">
                      {tier.priceCoins.toLocaleString('en-US')} عملة
                    </span>
                  </div>
                  <p className="text-xs text-slate-200/90 inline-flex items-center gap-1.5">
                    <CarFront className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span>{tier.vehicleName}</span>
                  </p>
                  <ul className="space-y-1.5 text-[11px] text-slate-200/85">
                    {tier.perks.slice(0, 3).map((perk) => (
                      <li key={perk} className="flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#F59E0B]" />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => triggerPreview(tier)}
                    className="py-2 rounded-xl border border-white/15 bg-black/25 text-[11px] font-semibold text-white hover:bg-white/10 cursor-pointer"
                  >
                    معاينة
                  </button>
                  <button
                    type="button"
                    disabled={isCurrent || busyId === tier.id}
                    onClick={() => void handleVip(tier)}
                    className={`py-2 rounded-xl text-[11px] font-extrabold cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 cursor-default'
                        : style.buttonClass
                    }`}
                  >
                    {isCurrent
                      ? 'مفعّل ✓'
                      : busyId === tier.id
                        ? '...'
                        : 'تفعيل'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {/* In-App Embedded Stripe Checkout Sheet */}
      <StripeCheckoutModal
        clientSecret={checkoutSecret}
        pack={checkoutPack}
        onClose={() => {
          setCheckoutSecret(null);
          setCheckoutPack(null);
        }}
      />
    </section>
  );
}
