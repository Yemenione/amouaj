import { useEffect, useRef, useState } from 'react';
import { Bell, Image as ImageIcon, Mic, Phone, Plus, Radio, Trash2, User, Users, Wallet, X } from 'lucide-react';
import { PROFILE_COVER_PRESETS } from '../lib/royalThemes';
import { NavTab, UserProfile } from '../types';
import { MediaImage } from './MediaImage';

export interface TopNotificationItem {
  id: string;
  text: string;
  subtitle?: string;
  badge?: string;
  coverUrl?: string;
  isLive?: boolean;
  tab: NavTab;
  onAction?: () => void;
}

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  userProfile: UserProfile | null;
  onPrimaryAction: () => void;
  onQuickCreateVoice?: () => void;
  onQuickCreateMoment?: () => void;
  onQuickOpenCalls?: () => void;
  pendingFriendCount?: number;
  notifications?: TopNotificationItem[];
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof Mic }[] = [
  { id: 'voice', label: 'صوتي', shortLabel: 'صوتي', icon: Mic },
  { id: 'friends', label: 'الدردشة', shortLabel: 'الدردشة', icon: Users },
  { id: 'moments', label: 'اللحظات', shortLabel: 'اللحظات', icon: ImageIcon },
  { id: 'wallet', label: 'المحفظة', shortLabel: 'المحفظة', icon: Wallet },
  { id: 'profile', label: 'حسابي', shortLabel: 'حسابي', icon: User },
];

export function TopNav({
  activeTab,
  onSelectTab,
  userProfile,
  onPrimaryAction,
  onQuickCreateVoice,
  onQuickCreateMoment,
  onQuickOpenCalls,
  pendingFriendCount = 0,
  notifications = [],
}: TopNavProps) {
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();
    try {
      const raw = window.localStorage.getItem('mawj_dismissed_notifs');
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });
  const menuRef = useRef<HTMLDivElement | null>(null);

  const visibleNotifications = notifications.filter((n) => !dismissedIds.has(n.id));

  const persistDismissed = (next: Set<string>) => {
    setDismissedIds(next);
    try {
      window.localStorage.setItem('mawj_dismissed_notifs', JSON.stringify(Array.from(next).slice(-100)));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!createMenuOpen && !notifOpen) return undefined;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [createMenuOpen, notifOpen]);

  const handleAddButton = () => {
    if (!userProfile) {
      onPrimaryAction();
      return;
    }
    setCreateMenuOpen((v) => !v);
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 md:h-16 bg-[#07090F]/85 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-[1360px] mx-auto h-full px-4 md:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Luxury Brand Logo + Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('voice')}
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <img
              src="/logo-sm.jpg"
              alt="شعار موج لايف"
              width={40}
              height={40}
              decoding="async"
              className="w-9 h-9 md:w-10 md:h-10 rounded-xl object-cover border border-[#F59E0B]/40 shadow-[0_0_16px_rgba(245,158,11,0.3)] group-hover:scale-105 transition-transform"
            />
            <span className="font-display text-lg md:text-xl font-extrabold tracking-tight bg-gradient-to-l from-[#FDE047] via-[#F59E0B] to-white bg-clip-text text-transparent">
              موج لايف
            </span>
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

          {/* Zone 3: Notifications bell + compact Quick Create (+) when signed in; Profile icon for guests */}
          <div className="relative flex items-center gap-2" ref={menuRef}>
            {userProfile ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setCreateMenuOpen(false);
                  }}
                  aria-label="الإشعارات"
                  className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {visibleNotifications.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#F43F5E] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {visibleNotifications.length > 9 ? '9+' : visibleNotifications.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleAddButton();
                    setNotifOpen(false);
                  }}
                  aria-expanded={createMenuOpen}
                  aria-label="إضافة جديد"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-gradient-to-l from-[#F43F5E] to-[#E11D48] hover:brightness-110 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer shadow-md shadow-[#F43F5E]/20"
                >
                  <Plus className={`w-4 h-4 transition-transform ${createMenuOpen ? 'rotate-45' : ''}`} />
                  <span className="hidden sm:inline">إضافة</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onSelectTab('profile')}
                aria-label="حسابي"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 transition-colors cursor-pointer"
              >
                <User className="w-4 h-4" />
              </button>
            )}

            {userProfile && notifOpen && (
              <div className="absolute left-0 top-[calc(100%+8px)] w-80 max-w-[92vw] rounded-2xl bg-[#0F121B]/98 border border-white/[0.1] backdrop-blur-xl shadow-2xl p-2 space-y-1 z-50">
                <div className="px-3 py-1.5 flex items-center justify-between border-b border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-[#FCD34D]">الإشعارات</p>
                    {visibleNotifications.length > 0 && (
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        ({visibleNotifications.length})
                      </span>
                    )}
                  </div>
                  {visibleNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = new Set(dismissedIds);
                        visibleNotifications.forEach((n) => next.add(n.id));
                        persistDismissed(next);
                      }}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-300 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>مسح الكل</span>
                    </button>
                  )}
                </div>
                {visibleNotifications.length === 0 ? (
                  <p className="px-3 py-5 text-center text-xs text-slate-400">
                    لا توجد إشعارات جديدة حالياً.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto space-y-1">
                    {visibleNotifications.slice(0, 8).map((item) => {
                      const preset = item.coverUrl?.startsWith('preset:')
                        ? PROFILE_COVER_PRESETS.find((p) => p.url === item.coverUrl)
                        : null;
                      return (
                        <div
                          key={item.id}
                          className={`w-full px-2 py-1.5 rounded-xl flex items-center gap-1.5 transition-colors ${
                            item.isLive
                              ? 'bg-[#F43F5E]/12 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/25'
                              : 'hover:bg-white/[0.08]'
                          }`}
                        >
                        <button
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (item.onAction) item.onAction();
                            else onSelectTab(item.tab);
                          }}
                          className="flex-1 min-w-0 text-right flex items-center gap-2.5 cursor-pointer"
                        >
                          {item.coverUrl && (
                            <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 border border-white/15 bg-black">
                              {preset ? (
                                <div className={`w-full h-full ${preset.previewClass}`} />
                              ) : (
                                <MediaImage
                                  src={item.coverUrl}
                                  alt={item.text}
                                  fallbackTitle={item.text}
                                  className="w-full h-full object-cover"
                                />
                              )}
                              {item.isLive && (
                                <span className="absolute bottom-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-[#F43F5E] border border-[#11131B] animate-pulse" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="text-xs font-semibold text-white leading-snug line-clamp-1">
                              {item.text}
                            </p>
                            {item.subtitle && (
                              <p className="text-[11px] text-slate-400 truncate">
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                          {item.badge && (
                            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F43F5E]/20 border border-[#F43F5E]/40 text-[#FDA4AF] text-[10px] font-bold tabular-nums">
                              {item.isLive && <Radio className="w-2.5 h-2.5 animate-pulse" />}
                              {item.badge}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const next = new Set(dismissedIds);
                            next.add(item.id);
                            persistDismissed(next);
                          }}
                          aria-label="حذف الإشعار"
                          title="حذف"
                          className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {userProfile && createMenuOpen && (
              <div className="absolute left-0 top-[calc(100%+8px)] w-64 rounded-2xl bg-[#0F121B]/98 border border-white/[0.1] backdrop-blur-xl shadow-2xl p-2 space-y-1 z-50">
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
                    <p className="text-[11px] text-slate-400">مضيف + 8 مقاعد · عامة أو PK أو VIP</p>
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
        className="md:hidden fixed bottom-0 inset-x-0 z-40 min-h-[64px] pb-[env(safe-area-inset-bottom)] bg-[#0B0D14]/95 backdrop-blur-md border-t border-white/[0.08] grid grid-cols-5 items-center"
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
