import { useEffect, useRef, useState } from 'react';
import { Bell, Dices, Image as ImageIcon, Mic, Phone, Plus, Radio, Trash2, User, Users, X } from 'lucide-react';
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
  onClearAllNotifications?: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof Mic }[] = [
  { id: 'voice', label: 'صوتي', shortLabel: 'صوتي', icon: Mic },
  { id: 'moments', label: 'اللحظات', shortLabel: 'اللحظات', icon: ImageIcon },
  { id: 'ludo', label: 'لودو', shortLabel: 'لودو', icon: Dices },
  { id: 'friends', label: 'الدردشة', shortLabel: 'الدردشة', icon: Users },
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
  onClearAllNotifications,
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
    // Cap stored IDs to last 80 so browser memory stays super light forever
    const trimmed = new Set(Array.from(next).slice(-80));
    setDismissedIds(trimmed);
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
      <header className="sticky top-0 z-40 pt-[env(safe-area-inset-top)] bg-[#07090F]/92 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-[1360px] mx-auto h-14 md:h-16 px-4 md:px-6 flex items-center justify-between gap-4 md:gap-8">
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
                        onClearAllNotifications?.();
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

      {/* Mobile Bottom Dock — Symmetrical 5-slot TikTok / Bigo / Yalla style */}
      <nav
        aria-label="تنقل الجوال"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)] bg-[#090B12]/95 backdrop-blur-2xl border-t border-white/[0.08] shadow-[0_-10px_30px_rgba(0,0,0,0.45)]"
      >
        <div className="h-[64px] px-2 grid grid-cols-5 items-center max-w-md mx-auto">
          {NAV_ITEMS.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  className={`w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
                    isActive ? 'bg-[#F43F5E]/20 text-[#FB7185]' : ''
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.4 : 1.9} />
                </span>
                <span className={`text-[10px] leading-none whitespace-nowrap ${isActive ? 'font-bold text-white' : 'font-medium'}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          {/* Center Featured Tab: Ludo Game */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => onSelectTab('ludo')}
              aria-label="لعبة لودو"
              className={`flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-transform ${
                activeTab === 'ludo' ? 'text-[#FDE047]' : 'text-slate-300'
              }`}
            >
              <span
                className={`w-12 h-10 -mt-3 rounded-2xl bg-gradient-to-tr from-[#F59E0B] via-[#F43F5E] to-[#E11D48] text-white shadow-[0_6px_22px_rgba(244,63,94,0.45)] border flex items-center justify-center ${
                  activeTab === 'ludo' ? 'border-yellow-200 scale-105' : 'border-white/25'
                }`}
              >
                <Dices className="w-5 h-5" />
              </span>
              <span className="text-[9px] font-extrabold leading-none">لودو</span>
            </button>
          </div>

          {NAV_ITEMS.slice(3).map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id || (item.id === 'friends' && activeTab === 'calls');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  className={`relative w-10 h-6 rounded-full flex items-center justify-center transition-colors ${
                    isActive ? 'bg-[#F43F5E]/20 text-[#FB7185]' : ''
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.4 : 1.9} />
                  {item.id === 'friends' && pendingFriendCount > 0 && (
                    <span className="absolute -top-0.5 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#F59E0B] text-slate-950 text-[9px] font-extrabold flex items-center justify-center tabular-nums">
                      {pendingFriendCount > 9 ? '9+' : pendingFriendCount}
                    </span>
                  )}
                </span>
                <span className={`text-[10px] leading-none whitespace-nowrap ${isActive ? 'font-bold text-white' : 'font-medium'}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
