import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  CarFront,
  Check,
  Coins,
  Crown,
  Diamond,
} from 'lucide-react';
import { COIN_PACKAGES, VIP_LABELS, VIP_TIERS } from '../data/catalog';
import { CoinPackage, UserProfile, VipTierConfig, WalletTransaction } from '../types';

interface WalletVipViewProps {
  userProfile: UserProfile | null;
  transactions: WalletTransaction[];
  onRequireAuth: () => void;
  onTopUp: (pack: CoinPackage) => Promise<void>;
  onPurchaseVip: (tier: VipTierConfig) => Promise<void>;
  onRequestPayout: (payload: {
    diamondsAmount: number;
    method: string;
  }) => Promise<void>;
  onConvertDiamonds?: (diamondsAmount: number) => Promise<void>;
}

export function WalletVipView({
  userProfile,
  transactions,
  onRequireAuth,
  onTopUp,
  onPurchaseVip,
  onRequestPayout,
  onConvertDiamonds,
}: WalletVipViewProps) {
  const [previewVehicle, setPreviewVehicle] = useState<string | null>(null);
  const [payoutDiamonds, setPayoutDiamonds] = useState('10000');
  const [payoutMethod, setPayoutMethod] = useState('تحويل بنكي');
  const [convertAmount, setConvertAmount] = useState('500');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [stripeNotice, setStripeNotice] = useState('');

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
      if (errBody.code === 'STRIPE_NOT_CONFIGURED' || res.status === 404 || res.status === 503) {
        setStripeNotice('بوابة Stripe جاهزة وتنتظر إضافة STRIPE_SECRET_KEY في Vercel — تم تنفيذ الشحن التجريبي مؤقتاً.');
        await onTopUp(pack);
        return;
      }
      setStripeNotice(errBody.error || 'تعذر بدء الدفع عبر Stripe.');
    } catch {
      await onTopUp(pack);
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

  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    const amt = Math.max(1000, Math.floor(Number(payoutDiamonds) || 0));
    setBusyId('payout');
    try {
      await onRequestPayout({ diamondsAmount: amt, method: payoutMethod });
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

  const triggerPreview = (vehicleName: string) => {
    setPreviewVehicle(vehicleName);
    window.setTimeout(() => setPreviewVehicle(null), 3800);
  };

  return (
    <section className="space-y-12 relative">
      {previewVehicle && (
        <div className="fixed top-20 right-6 z-50 animate-entrance-banner bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 px-5 py-3 rounded-xl flex items-center gap-3 shadow-xl">
          <CarFront className="w-5 h-5 shrink-0" />
          <span className="text-sm font-bold whitespace-nowrap">
            معاينة دخول VIP: {previewVehicle}
          </span>
        </div>
      )}

      {/* Wallet Overview */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-bold font-display text-white">
              المحفظة وعضويات VIP
            </h1>
            <p className="text-sm text-slate-400">
              اشحن رصيد العملات لإرسال الهدايا، فعّل مركبات الدخول الملكية، أو اسحب أرباح الماسات.
            </p>
          </div>
          {!userProfile && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-4 py-2.5 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              تسجيل الدخول لعرض رصيدك
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-[#11131B] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>رصيد العملات</span>
              <Coins className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <p className="text-3xl font-bold font-display text-white tabular-nums">
              {userProfile ? userProfile.coins.toLocaleString('en-US') : '0'}
            </p>
            <p className="text-xs text-slate-400">متاحة لإرسال الهدايا وتفعيل VIP</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#11131B] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>أرباح الماسات</span>
              <Diamond className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-3xl font-bold font-display text-white tabular-nums">
              {userProfile ? userProfile.diamonds.toLocaleString('en-US') : '0'}
            </p>
            <p className="text-xs text-slate-400">
              تربح <strong className="text-emerald-300">20%</strong> من قيمة كل هدية تستلمها · تعادل تقريباً $
              {userProfile ? (userProfile.diamonds * 0.005).toFixed(2) : '0.00'}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#11131B] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>المستوى الحالي</span>
              <Crown className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <p className="text-3xl font-bold font-display text-white">
              {userProfile ? VIP_LABELS[userProfile.vipTier] : 'زائر'}
            </p>
            <p className="text-xs text-slate-400">يحصل الأعضاء الجدد على 2,500 عملة ترحيبية</p>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {COIN_PACKAGES.map((pack) => (
            <div
              key={pack.id}
              className={`p-5 rounded-2xl flex flex-col justify-between gap-5 border ${
                pack.featured
                  ? 'bg-[#171A24] border-[#F59E0B]/50'
                  : 'bg-[#11131B] border-white/[0.08]'
              }`}
            >
              <div className="space-y-2">
                <p className="text-xs text-slate-400">{pack.label}</p>
                <p className="text-2xl font-bold font-display text-white tabular-nums">
                  {pack.coins.toLocaleString('en-US')} عملة
                </p>
                <p className="text-xs text-[#F59E0B] tabular-nums">
                  + {pack.bonusCoins.toLocaleString('en-US')} عملة إضافية مجاناً
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === pack.id}
                onClick={() => handleTopUp(pack)}
                className={`w-full py-2.5 min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer tabular-nums ${
                  pack.featured
                    ? 'bg-[#F59E0B] hover:bg-[#D97706] text-slate-950'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white'
                }`}
              >
                {busyId === pack.id ? 'جاري الشحن...' : `شحن الآن · $${pack.priceUsd.toFixed(2)}`}
              </button>
            </div>
          ))}
        </div>
      </div>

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
            return (
              <div
                key={tier.id}
                className="p-5 rounded-2xl bg-[#11131B] border border-white/[0.08] flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold font-display" style={{ color: tier.badgeColor }}>
                      {tier.name}
                    </h3>
                    <p className="text-sm text-white font-semibold tabular-nums">
                      {tier.priceCoins.toLocaleString('en-US')} عملة
                    </p>
                    <p className="text-xs text-slate-400">المركبة: {tier.vehicleName}</p>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-300">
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
                    onClick={() => triggerPreview(tier.vehicleName)}
                    className="w-full py-2 rounded-lg border border-white/10 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    معاينة تأثير الدخول
                  </button>
                  <button
                    type="button"
                    disabled={isCurrent || busyId === tier.id}
                    onClick={() => handleVip(tier)}
                    className={`w-full py-2.5 min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-emerald-500/15 text-emerald-300 cursor-default'
                        : 'bg-[#F43F5E] hover:bg-[#E11D48] text-white'
                    }`}
                  >
                    {isCurrent
                      ? 'العضوية مفعلة'
                      : busyId === tier.id
                        ? 'جاري التفعيل...'
                        : 'تفعيل العضوية'}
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

      {/* Payout Request + Transaction History */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
        <form
          onSubmit={handlePayoutSubmit}
          className="p-5 rounded-2xl bg-[#11131B] border border-white/[0.08] space-y-4 h-fit"
        >
          <div className="space-y-1">
            <h2 className="text-lg font-bold font-display text-white">طلب سحب أرباح المضيفين</h2>
            <p className="text-xs text-slate-400">
              يتم إرسال الطلب مباشرة إلى لوحة الإدارة للمراجعة والاعتماد.
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="payout-diamonds" className="text-xs text-slate-300 block">
              عدد الماسات (الحد الأدنى 1,000)
            </label>
            <input
              id="payout-diamonds"
              type="number"
              min={1000}
              step={500}
              value={payoutDiamonds}
              onChange={(e) => setPayoutDiamonds(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#090A0F] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-[#F59E0B]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="payout-method" className="text-xs text-slate-300 block">
              وسيلة التحويل
            </label>
            <select
              id="payout-method"
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#090A0F] border border-white/10 text-sm text-white"
            >
              <option value="تحويل بنكي">تحويل بنكي</option>
              <option value="STC Pay">STC Pay</option>
              <option value="USDT (TRC20)">USDT (TRC20)</option>
              <option value="PayPal">PayPal</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={busyId === 'payout'}
            className="w-full py-2.5 min-h-[42px] rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
          >
            {busyId === 'payout' ? 'جاري الإرسال...' : 'إرسال طلب السحب'}
          </button>
        </form>

        <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="text-lg font-bold font-display text-white">سجل العمليات المالية</h2>
            <span className="text-xs text-slate-400 tabular-nums">{transactions.length} حركة</span>
          </div>
          {transactions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <ArrowDownLeft className="w-6 h-6 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">لا توجد عمليات مسجلة بعد</p>
              <p className="text-xs text-slate-500">
                ستظهر هنا جميع عمليات الشحن والهدايا وترقيات VIP الخاصة بحسابك.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-[#090A0F]/60 text-xs text-slate-400 border-b border-white/[0.06]">
                  <tr>
                    <th className="px-5 py-3 font-medium">العملية</th>
                    <th className="px-5 py-3 font-medium">النوع</th>
                    <th className="px-5 py-3 font-medium">العملات</th>
                    <th className="px-5 py-3 font-medium">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {transactions.map((tx) => (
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
      </div>
    </section>
  );
}
