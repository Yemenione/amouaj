import { useMemo, useState } from 'react';
import { Award, BadgeCheck, Crown, Diamond, Flame, Swords, Trophy } from 'lucide-react';
import { VIP_LABELS } from '../data/catalog';
import { calcCharmLevel, calcWealthLevel } from '../lib/audioEngine';
import { LeaderboardEntry, LiveRoom, PublicProfile, UserProfile } from '../types';
import { MediaImage } from './MediaImage';

interface RankingsViewProps {
  userProfile: UserProfile | null;
  allProfiles?: PublicProfile[];
  allRooms?: LiveRoom[];
  onRequireAuth: () => void;
  onUpdateProfile: (payload: { displayName: string }) => Promise<void>;
}

type BoardType = 'creators' | 'wealth' | 'pk';
type Period = 'daily' | 'weekly' | 'all';

export function RankingsView({
  userProfile,
  allProfiles = [],
  allRooms = [],
  onRequireAuth,
  onUpdateProfile,
}: RankingsViewProps) {
  const [board, setBoard] = useState<BoardType>('creators');
  const [period, setPeriod] = useState<Period>('weekly');
  const [editName, setEditName] = useState(userProfile?.displayName || '');
  const [saving, setSaving] = useState(false);

  const entries = useMemo<LeaderboardEntry[]>(() => {
    if (board === 'creators') {
      return [...allProfiles]
        .filter((p) => (p.diamonds || 0) > 0)
        .sort((a, b) => (b.diamonds || 0) - (a.diamonds || 0))
        .slice(0, 20)
        .map((p, idx) => ({
          rank: idx + 1,
          id: p.uid,
          name: p.displayName,
          avatar: p.photoURL || '',
          vipTier: p.vipTier || 'none',
          isVerified: Boolean(p.isVerified),
          score: p.diamonds || 0,
          level: calcCharmLevel(p.diamonds || 0).level,
          subtitle: p.username ? `@${p.username}` : 'مضيف صوتي',
        }));
    }

    if (board === 'wealth') {
      return [...allProfiles]
        .filter((p) => (p.spentCoins || 0) > 0)
        .sort((a, b) => (b.spentCoins || 0) - (a.spentCoins || 0))
        .slice(0, 20)
        .map((p, idx) => ({
          rank: idx + 1,
          id: p.uid,
          name: p.displayName,
          avatar: p.photoURL || '',
          vipTier: p.vipTier || 'none',
          isVerified: Boolean(p.isVerified),
          score: p.spentCoins || 0,
          level: calcWealthLevel(p.spentCoins || 0).level,
          subtitle: p.vipTier && p.vipTier !== 'none' ? VIP_LABELS[p.vipTier] : 'داعم نشط',
        }));
    }

    return [...allRooms]
      .filter((r) => r.isPk || r.pkHostScore > 0 || r.diamondsEarned > 0)
      .sort((a, b) => (b.pkHostScore + b.pkOpponentScore + b.diamondsEarned) - (a.pkHostScore + a.pkOpponentScore + a.diamondsEarned))
      .slice(0, 20)
      .map((r, idx) => ({
        rank: idx + 1,
        id: r.id,
        name: r.hostName,
        avatar: r.hostAvatar || r.coverUrl || '',
        vipTier: 'none',
        score: r.pkHostScore + r.pkOpponentScore + r.diamondsEarned,
        level: calcCharmLevel(r.diamondsEarned).level,
        subtitle: r.title,
      }));
  }, [allProfiles, allRooms, board]);

  const wealthXp = calcWealthLevel(userProfile?.spentCoins || 0);
  const charmXp = calcCharmLevel(userProfile?.diamonds || 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setSaving(true);
    try {
      await onUpdateProfile({
        displayName: (editName.trim() || userProfile.displayName).slice(0, 80),
      });
    } finally {
      setSaving(false);
    }
  };

  const scoreUnit = board === 'creators' ? 'ماسة' : board === 'wealth' ? 'عملة دعم' : 'نقطة PK';

  return (
    <section className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl md:text-3xl font-bold font-display text-white">
            المتصدرون والمستويات
          </h1>
          <p className="text-sm text-slate-400">
            قوائم الشرف اليومية والأسبوعية لأفضل المضيفين، كبار الداعمين، وأبطال تحديات PK.
          </p>
        </div>

        {/* Period segmented control */}
        <div className="flex items-center gap-1 p-1 bg-[#11131B] rounded-xl border border-white/[0.06]">
          {(['daily', 'weekly', 'all'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                period === p ? 'bg-[#F43F5E] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {p === 'daily' ? 'يومي' : p === 'weekly' ? 'أسبوعي' : 'الكل'}
            </button>
          ))}
        </div>
      </div>

      {/* Board Type Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setBoard('creators')}
          className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
            board === 'creators'
              ? 'bg-[#171A24] border-[#F59E0B]/60 text-white'
              : 'bg-[#11131B] border-white/[0.08] text-slate-400 hover:text-white'
          }`}
        >
          <Diamond className="w-4 h-4 text-[#F59E0B]" />
          <span>أفضل المضيفين</span>
        </button>
        <button
          type="button"
          onClick={() => setBoard('wealth')}
          className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
            board === 'wealth'
              ? 'bg-[#171A24] border-sky-500/60 text-white'
              : 'bg-[#11131B] border-white/[0.08] text-slate-400 hover:text-white'
          }`}
        >
          <Crown className="w-4 h-4 text-sky-400" />
          <span>كبار الداعمين</span>
        </button>
        <button
          type="button"
          onClick={() => setBoard('pk')}
          className={`flex items-center justify-center gap-2 py-3 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
            board === 'pk'
              ? 'bg-[#171A24] border-[#F43F5E]/60 text-white'
              : 'bg-[#11131B] border-white/[0.08] text-slate-400 hover:text-white'
          }`}
        >
          <Swords className="w-4 h-4 text-[#F43F5E]" />
          <span>أبطال تحديات PK</span>
        </button>
      </div>

      {/* Main Split: Leaderboard + Personal Level & Profile Card */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
        <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] overflow-hidden">
          {/* Top 3 podium row */}
          <div className="grid grid-cols-3 gap-3 p-5 border-b border-white/[0.08] bg-[#0D0F16]">
            {entries.slice(0, 3).map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col items-center text-center gap-2 p-3 rounded-xl bg-[#11131B] border border-white/[0.06]"
              >
                <div className="relative">
                  <div
                    className={`w-16 h-16 rounded-full overflow-hidden border-2 ${
                      entry.rank === 1
                        ? 'border-[#F59E0B]'
                        : entry.rank === 2
                          ? 'border-slate-300'
                          : 'border-amber-700'
                    }`}
                  >
                    <MediaImage
                      src={entry.avatar}
                      alt={entry.name}
                      fallbackTitle={entry.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <span
                    className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center tabular-nums ${
                      entry.rank === 1
                        ? 'bg-[#F59E0B] text-slate-950'
                        : entry.rank === 2
                          ? 'bg-slate-200 text-slate-950'
                          : 'bg-amber-700 text-white'
                    }`}
                  >
                    {entry.rank}
                  </span>
                </div>
                <div className="min-w-0 w-full">
                  <p className="text-sm font-bold text-white truncate inline-flex items-center justify-center gap-1 max-w-full">
                    <span className="truncate">{entry.name}</span>
                    {entry.isVerified && (
                      <BadgeCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-label="حساب موثق" />
                    )}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    Lv.{entry.level} · {VIP_LABELS[entry.vipTier]}
                  </p>
                  <p className="text-xs font-semibold text-[#F59E0B] tabular-nums mt-1">
                    {entry.score.toLocaleString('en-US')} {scoreUnit}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Remaining ranked list */}
          <div className="divide-y divide-white/[0.05]">
            {entries.slice(3).map((entry) => (
              <div
                key={entry.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 text-center text-sm font-mono font-semibold text-slate-400 tabular-nums shrink-0">
                    {entry.rank}
                  </span>
                  <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-[#171A24]">
                    <MediaImage
                      src={entry.avatar}
                      alt={entry.name}
                      fallbackTitle={entry.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{entry.name}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {entry.subtitle} · Lv.{entry.level} · {VIP_LABELS[entry.vipTier]}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono font-semibold text-[#F59E0B] tabular-nums whitespace-nowrap">
                  {entry.score.toLocaleString('en-US')} {scoreUnit}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* User Levels & Profile Panel */}
        <aside className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-5 space-y-6">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#F59E0B]" />
            <h2 className="text-base font-bold font-display text-white">تقدم المستويات والملف الشخصي</h2>
          </div>

          {/* Wealth XP bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
                <Award className="w-4 h-4 text-[#F59E0B]" />
                مستوى الثراء (الدعم)
              </span>
              <span className="text-[#F59E0B] font-mono tabular-nums">Lv.{wealthXp.level}</span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#F59E0B] transition-all duration-300"
                style={{ width: `${wealthXp.progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-400 tabular-nums">
              أنفقت {(userProfile?.spentCoins || 0).toLocaleString('en-US')} /{' '}
              {wealthXp.nextAt.toLocaleString('en-US')} عملة للوصول للمستوى التالي
            </p>
          </div>

          {/* Charm XP bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-200 font-medium">
                <Flame className="w-4 h-4 text-[#F43F5E]" />
                مستوى الجاذبية (البث)
              </span>
              <span className="text-[#FDA4AF] font-mono tabular-nums">Lv.{charmXp.level}</span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#F43F5E] transition-all duration-300"
                style={{ width: `${charmXp.progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-400 tabular-nums">
              جمعت {(userProfile?.diamonds || 0).toLocaleString('en-US')} /{' '}
              {charmXp.nextAt.toLocaleString('en-US')} ماسة كمضيف
            </p>
          </div>

          {/* Profile Form */}
          <form onSubmit={handleSave} className="pt-4 border-t border-white/[0.08] space-y-3">
            <div className="space-y-1">
              <label htmlFor="prof-name" className="text-xs text-slate-300 block">
                الاسم الظاهر
              </label>
              <input
                id="prof-name"
                type="text"
                maxLength={80}
                value={editName || userProfile?.displayName || ''}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="سجّل الدخول لتعديل الملف"
                disabled={!userProfile}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/10 text-sm text-white disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 min-h-[40px] rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {!userProfile ? 'تسجيل الدخول' : saving ? 'جاري الحفظ...' : 'حفظ بيانات الملف'}
            </button>
          </form>
        </aside>
      </div>
    </section>
  );
}
