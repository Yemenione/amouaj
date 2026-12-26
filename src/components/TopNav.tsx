import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Mic, Phone, Plus, Radio, Tv, User, Users } from 'lucide-react';
import { NavTab, UserProfile } from '../types';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  userProfile: UserProfile | null;
  onPrimaryAction: () => void;
  onQuickCreateVoice?: () => void;
  onQuickCreateLive?: () => void;
  onQuickCreateMoment?: () => void;
  onQuickOpenCalls?: () => void;
  pendingFriendCount?: number;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof Tv }[] = [
  { id: 'live', label: 'الغرف', shortLabel: 'الغرف', icon: Tv },
  { id: 'voice', label: 'صوتي', shortLabel: 'صوتي', icon: Mic },
  { id: 'friends', label: 'الأصدقاء', shortLabel: 'الأصدقاء', icon: Users },
  { id: 'moments', label: 'الصور', shortLabel: 'الصور', icon: ImageIcon },
  { id: 'profile', label: 'حسابي', shortLabel: 'حسابي', icon: User },
];

export function TopNav({
  activeTab,
  onSelectTab,
  userProfile,
  onPrimaryAction,
  onQuickCreateVoice,
  onQuickCreateLive,
  onQuickCreateMoment,
  onQuickOpenCalls,
  pendingFriendCount = 0,
}: TopNavProps) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!createMenuOpen) return undefined;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [createMenuOpen]);

  const handleAddButton = () => {
    if (!userProfile) {
      onPrimaryAction();
      return;
    }
    setCreateMenuOpen((v) => !v);
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-[#090A0F]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark only */}
          <button
            type="button"
            onClick={() => onSelectTab('live')}
            className="font-display text-lg md:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer hover:text-[#F43F5E] transition-colors"
          >
            موج لايف
          </button>

          {/* Zone 2: 5 clean single-line consumer navigation links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="التنقل الرئيسي">
            {NAV_ITEMS.map((item) => {
              const isActive =
                activeTab === item.id || (item.id === 'friends' && activeTab === 'calls');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    isActive ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'friends' && pendingFriendCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#F59E0B] text-slate-950 text-[10px] font-bold tabular-nums leading-none">
                      {pendingFriendCount}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#F43F5E] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Quick Add / Create Menu (or Sign In for guests) */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={handleAddButton}
              aria-expanded={userProfile ? createMenuOpen : undefined}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E]/60"
            >
              {userProfile && (
                <Plus className={`w-4 h-4 transition-transform ${createMenuOpen ? 'rotate-45' : ''}`} />
              )}
              <span>{userProfile ? 'إضافة' : 'تسجيل الدخول'}</span>
            </button>

            {userProfile && createMenuOpen && (
              <div className="absolute left-0 top-[calc(100%+8px)] w-64 rounded-2xl bg-[#11131B]/98 border border-white/15 backdrop-blur-md shadow-2xl p-2 space-y-1 z-50">
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    (onQuickCreateVoice || onPrimaryAction)();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-[#8B5CF6]/20 text-[#C4B5FD] flex items-center justify-center shrink-0">
                    <Mic className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">غرفة صوتية جديدة</p>
                    <p className="text-[11px] text-slate-400">مضيف + 8 مقاعد · عامة أو VIP</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    (onQuickCreateLive || onPrimaryAction)();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-[#F43F5E]/20 text-[#FDA4AF] flex items-center justify-center shrink-0">
                    <Radio className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">غرفة تحدي PK / صور</p>
                    <p className="text-[11px] text-slate-400">انطلق بالتحدي والهدايا (20% ربح)</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    if (onQuickCreateMoment) onQuickCreateMoment();
                    else onSelectTab('moments');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-[#F59E0B]/20 text-[#FCD34D] flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">نشر صورة جديدة</p>
                    <p className="text-[11px] text-slate-400">ارفع صورة من جهازك (صور فقط)</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onSelectTab('friends');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">الأصدقاء والدردشة الخاصة</p>
                    <p className="text-[11px] text-slate-400">ابحث وأضف أصدقاء وراسلهم بأمان</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    if (onQuickOpenCalls) onQuickOpenCalls();
                    else onSelectTab('friends');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.08] text-right transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">مكالمة صوتية مباشرة</p>
                    <p className="text-[11px] text-slate-400">اتصل بأحد الأعضاء المتصلين الآن</p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="تنقل الجوال"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0B0D14]/95 backdrop-blur-md border-t border-white/[0.08] grid grid-cols-5 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id || (item.id === 'friends' && activeTab === 'calls');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                isActive ? 'text-[#F43F5E]' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              {item.id === 'friends' && pendingFriendCount > 0 && (
                <span className="absolute top-1.5 right-4 w-2 h-2 rounded-full bg-[#F59E0B]" />
              )}
              <span className="text-[11px] font-medium whitespace-nowrap truncate max-w-[68px]">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
