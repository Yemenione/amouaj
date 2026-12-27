import { useEffect, useState } from 'react';
import { CalendarCheck, Check, Coins, Flame, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface CheckinState {
  claimedToday: boolean;
  streak: number;
  todayReward: number;
  rewards: number[];
}

const DEFAULT_REWARDS = [10, 15, 20, 25, 35, 50, 100];

export function DailyCheckinCard({ uid }: { uid: string }) {
  const [state, setState] = useState<CheckinState>({
    claimedToday: false,
    streak: 0,
    todayReward: 10,
    rewards: DEFAULT_REWARDS,
  });
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch('/api/daily-checkin', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const json = (await res.json()) as Partial<CheckinState>;
        if (active) {
          setState({
            claimedToday: Boolean(json.claimedToday),
            streak: Number(json.streak || 0),
            todayReward: Number(json.todayReward || 10),
            rewards: Array.isArray(json.rewards) && json.rewards.length === 7 ? json.rewards : DEFAULT_REWARDS,
          });
        }
      } catch {
        // Silent fallback on network hiccup
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  const handleClaim = async () => {
    if (claiming || state.claimedToday) return;
    setClaiming(true);
    setFeedback('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setFeedback('انتهت الجلسة. سجّل الدخول مجدداً.');
        return;
      }
      const res = await fetch('/api/daily-checkin', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as {
        claimed?: boolean;
        alreadyClaimed?: boolean;
        streak?: number;
        rewardCoins?: number;
        todayReward?: number;
        rewards?: number[];
        error?: string;
      };
      if (!res.ok) {
        setFeedback(json.error || 'تعذر استلام المكافأة الآن.');
        return;
      }
      setState({
        claimedToday: true,
        streak: Number(json.streak || state.streak + 1),
        todayReward: Number(json.todayReward || state.todayReward),
        rewards: Array.isArray(json.rewards) && json.rewards.length === 7 ? json.rewards : state.rewards,
      });
      if (json.claimed && json.rewardCoins) {
        setFeedback(`مبروك! تمت إضافة +${json.rewardCoins} عملة إلى رصيدك.`);
      } else {
        setFeedback('لقد استلمت مكافأة اليوم بالفعل.');
      }
    } catch {
      setFeedback('تعذر الاتصال بالخادم.');
    } finally {
      setClaiming(false);
    }
  };

  if (loading) return null;

  return (
    <div className="rounded-3xl bg-[#0F121B] border border-[#F59E0B]/25 p-4 md:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold font-display text-white inline-flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>مكافأة الدخول اليومي</span>
            {state.streak > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-[#FCD34D] tabular-nums">
                <Flame className="w-3 h-3" />
                {state.streak} يوم
              </span>
            )}
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            سجّل دخولك يومياً لجمع عملات مجانية متصاعدة حتى 100 عملة في اليوم السابع.
          </p>
        </div>

        <button
          type="button"
          disabled={state.claimedToday || claiming}
          onClick={() => void handleClaim()}
          className={`shrink-0 px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer tabular-nums ${
            state.claimedToday
              ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 cursor-default'
              : 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 text-slate-950 shadow-lg shadow-[#F59E0B]/20'
          }`}
        >
          {state.claimedToday ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>تم الاستلام</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>{claiming ? '...' : `استلم +${state.todayReward}`}</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {state.rewards.map((amount, idx) => {
          const dayNum = idx + 1;
          const completed = dayNum <= state.streak;
          const isNext = !state.claimedToday && dayNum === (state.streak % 7) + 1;
          return (
            <div
              key={dayNum}
              className={`rounded-xl py-2 px-1 border flex flex-col items-center justify-center gap-1 text-center transition-all ${
                completed
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : isNext
                    ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#FDE68A] ring-1 ring-[#F59E0B]/30'
                    : 'bg-black/35 border-white/[0.07] text-slate-400'
              }`}
            >
              <span className="text-[9px] sm:text-[10px] font-bold">ي{dayNum}</span>
              {completed ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <Coins className={`w-3.5 h-3.5 ${isNext ? 'text-[#FCD34D]' : 'text-slate-500'}`} />
              )}
              <span className="text-[10px] sm:text-[11px] font-extrabold tabular-nums">+{amount}</span>
            </div>
          );
        })}
      </div>

      {feedback && (
        <p className="text-[11px] font-semibold text-[#FDE68A]">{feedback}</p>
      )}
    </div>
  );
}
