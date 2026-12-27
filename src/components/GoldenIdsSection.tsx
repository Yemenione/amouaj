import { useEffect, useState } from 'react';
import { Check, Coins, Crown, Hash, Sparkles } from 'lucide-react';
import { GOLDEN_IDS_CATALOG, GoldenIdItem, isShortOrGoldenId } from '../data/goldenIds';
import { getNumericId } from '../lib/chatUtils';
import { supabase } from '../lib/supabase';
import { UserProfile } from '../types';

interface GoldenIdsSectionProps {
  userProfile: UserProfile | null;
  onRequireAuth: () => void;
}

export function GoldenIdsSection({ userProfile, onRequireAuth }: GoldenIdsSectionProps) {
  const [items, setItems] = useState<GoldenIdItem[]>(GOLDEN_IDS_CATALOG);
  const [takenMap, setTakenMap] = useState<Map<string, string>>(new Map());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const myCurrentId = userProfile ? getNumericId(userProfile.uid, userProfile.numericId) : '';
  const hasVip = Boolean(userProfile && userProfile.vipTier && userProfile.vipTier !== 'none');

  const loadTaken = async () => {
    try {
      const res = await fetch('/api/buy-id');
      if (!res.ok) return;
      const json = (await res.json()) as {
        items?: Array<GoldenIdItem & { active?: boolean }>;
        taken?: Array<{ id: string; ownerName: string }>;
      };
      if (Array.isArray(json.items) && json.items.length > 0) {
        setItems(json.items.filter((x) => x.active !== false));
      }
      const map = new Map<string, string>();
      (json.taken || []).forEach((t) => map.set(t.id, t.ownerName));
      setTakenMap(map);
    } catch {
      // silent fallback
    }
  };

  useEffect(() => {
    void loadTaken();
  }, []);

  const handleBuyGoldenId = async (numericId: string) => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setBusyId(numericId);
    setFeedback('');
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setError('انتهت الجلسة. سجّل الدخول مجدداً.');
        return;
      }
      const res = await fetch('/api/buy-id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode: 'buy', numericId }),
      });
      const json = (await res.json()) as { purchased?: boolean; numericId?: string; error?: string };
      if (!res.ok || !json.purchased) {
        setError(json.error || 'تعذر إتمام شراء الرقم.');
        return;
      }
      setFeedback(`مبروك! أصبح رقمك المميز الجديد هو ID: ${numericId} — يتغير تلقائياً في ملفك وغرفتك والبحث.`);
      await loadTaken();
    } catch {
      setError('تعذر الاتصال بالخادم. حاول مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimVipShortId = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setBusyId('vip-assign');
    setFeedback('');
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setError('انتهت الجلسة. سجّل الدخول مجدداً.');
        return;
      }
      const res = await fetch('/api/buy-id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode: 'vip-assign' }),
      });
      const json = (await res.json()) as { assigned?: boolean; numericId?: string; error?: string };
      if (!res.ok || !json.assigned) {
        setError(json.error || 'تعذر تخصيص رقم VIP قصير.');
        return;
      }
      setFeedback(`تم تفعيل رقمك القصير المميز لمشتركي VIP: ID: ${json.numericId}!`);
      await loadTaken();
    } catch {
      setError('تعذر الاتصال بالخادم.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* VIP Free Short 5-Digit ID Banner */}
      <div className="rounded-3xl bg-gradient-to-l from-amber-500/18 via-[#151824] to-[#0F121B] border border-amber-400/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm font-extrabold text-[#FDE68A] inline-flex items-center gap-1.5">
            <Crown className="w-4 h-4 text-[#F59E0B]" />
            <span>رقم VIP قصير مجاني (5 أرقام)</span>
          </p>
          <p className="text-xs text-slate-300">
            {userProfile
              ? `رقمك الحالي: ID: ${myCurrentId}`
              : 'اشترك في أي عضوية VIP لتحصل تلقائياً على رقم مميز قصير من 5 أرقام.'}
          </p>
        </div>

        {hasVip && !isShortOrGoldenId(myCurrentId) && (
          <button
            type="button"
            disabled={busyId === 'vip-assign'}
            onClick={() => void handleClaimVipShortId()}
            className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0 inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{busyId === 'vip-assign' ? 'جاري التخصيص...' : 'احصل على رقمي القصير'}</span>
          </button>
        )}

        {hasVip && isShortOrGoldenId(myCurrentId) && (
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-xs font-bold inline-flex items-center gap-1 shrink-0">
            <Check className="w-3.5 h-3.5" />
            <span>لديك رقم مميز ✓</span>
          </span>
        )}
      </div>

      {feedback && (
        <p className="text-xs font-semibold text-emerald-300 bg-emerald-500/12 border border-emerald-400/30 rounded-xl px-3.5 py-2.5">
          {feedback}
        </p>
      )}
      {error && (
        <p className="text-xs font-semibold text-rose-300 bg-rose-500/12 border border-rose-400/30 rounded-xl px-3.5 py-2.5">
          {error}
        </p>
      )}

      {/* Golden & Royal IDs Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {items.map((item) => {
          const isMine = myCurrentId === item.id;
          const isTaken = takenMap.has(item.id) && !isMine;
          const isRoyal = item.tier === 'royal';
          return (
            <div
              key={item.id}
              className={`p-4 rounded-2xl border flex flex-col items-center text-center gap-2.5 transition-all ${
                isMine
                  ? 'bg-emerald-500/12 border-emerald-400/50'
                  : isRoyal
                    ? 'bg-gradient-to-b from-amber-500/15 via-[#161420] to-[#0F121B] border-amber-400/50 shadow-lg shadow-amber-500/10'
                    : 'bg-[#11131B] border-white/[0.08] hover:border-amber-400/35'
              }`}
            >
              <span
                className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold ${
                  isRoyal
                    ? 'bg-gradient-to-l from-rose-500/30 to-amber-500/30 border border-amber-300/60 text-amber-100'
                    : 'bg-amber-500/20 border border-amber-400/45 text-[#FDE68A]'
                }`}
              >
                {item.label}
              </span>

              <div className="flex items-center gap-1 font-mono text-2xl font-extrabold tracking-wider text-white tabular-nums">
                <Hash className="w-4 h-4 text-[#F59E0B]" />
                <span className={isRoyal ? 'bg-gradient-to-l from-[#FDE047] via-[#F59E0B] to-white bg-clip-text text-transparent' : ''}>
                  {item.id}
                </span>
              </div>

              {isMine ? (
                <div className="w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>رقمك الحالي</span>
                </div>
              ) : isTaken ? (
                <div className="w-full py-2 rounded-xl bg-white/[0.05] border border-white/10 text-slate-400 text-[11px] font-bold">
                  مملوك لعضو آخر
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleBuyGoldenId(item.id)}
                  className="w-full py-2 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer tabular-nums"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>{busyId === item.id ? '...' : item.priceCoins.toLocaleString('en-US')}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
