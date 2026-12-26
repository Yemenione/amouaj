import { AvatarFrameId, RoomThemeId, VipTier } from '../types';

export interface VipVisualStyle {
  id: Exclude<VipTier, 'none'>;
  bannerClass: string;
  cardClass: string;
  titleClass: string;
  badgeClass: string;
  buttonClass: string;
  glowShadow: string;
}

export const VIP_STYLES: Record<Exclude<VipTier, 'none'>, VipVisualStyle> = {
  knight: {
    id: 'knight',
    bannerClass:
      'bg-gradient-to-l from-slate-700 via-sky-600 to-cyan-500 border border-sky-300/60 text-white shadow-[0_12px_40px_rgba(56,189,248,0.45)]',
    cardClass:
      'bg-gradient-to-b from-sky-500/15 via-[#111520] to-[#0D1018] border-sky-400/35 hover:border-sky-300/70',
    titleClass:
      'bg-gradient-to-l from-slate-100 via-sky-200 to-cyan-300 bg-clip-text text-transparent',
    badgeClass: 'bg-sky-500/20 text-sky-200 border border-sky-400/40',
    buttonClass: 'bg-gradient-to-l from-sky-500 to-cyan-400 hover:brightness-110 text-slate-950',
    glowShadow: 'shadow-[0_0_24px_rgba(56,189,248,0.22)]',
  },
  prince: {
    id: 'prince',
    bannerClass:
      'bg-gradient-to-l from-indigo-900 via-purple-600 to-fuchsia-500 border border-purple-300/60 text-white shadow-[0_12px_40px_rgba(168,85,247,0.5)]',
    cardClass:
      'bg-gradient-to-b from-purple-500/15 via-[#151122] to-[#0E0C17] border-purple-400/40 hover:border-purple-300/75',
    titleClass:
      'bg-gradient-to-l from-purple-100 via-fuchsia-200 to-violet-300 bg-clip-text text-transparent',
    badgeClass: 'bg-purple-500/20 text-purple-200 border border-purple-400/45',
    buttonClass: 'bg-gradient-to-l from-violet-500 to-fuchsia-500 hover:brightness-110 text-white',
    glowShadow: 'shadow-[0_0_26px_rgba(168,85,247,0.26)]',
  },
  king: {
    id: 'king',
    bannerClass:
      'bg-gradient-to-l from-amber-800 via-amber-500 to-yellow-300 border border-yellow-200/80 text-slate-950 shadow-[0_12px_44px_rgba(245,158,11,0.55)]',
    cardClass:
      'bg-gradient-to-b from-amber-500/18 via-[#19140E] to-[#100D09] border-amber-400/45 hover:border-yellow-300/80',
    titleClass:
      'bg-gradient-to-l from-yellow-100 via-amber-300 to-yellow-500 bg-clip-text text-transparent',
    badgeClass: 'bg-amber-500/20 text-amber-200 border border-amber-400/50',
    buttonClass: 'bg-gradient-to-l from-amber-400 to-yellow-300 hover:brightness-110 text-slate-950',
    glowShadow: 'shadow-[0_0_30px_rgba(245,158,11,0.3)]',
  },
  emperor: {
    id: 'emperor',
    bannerClass:
      'bg-gradient-to-l from-rose-950 via-rose-600 to-amber-400 border border-amber-200/80 text-white shadow-[0_12px_48px_rgba(244,63,94,0.6)]',
    cardClass:
      'bg-gradient-to-b from-rose-500/20 via-[#1D1016] to-[#110B0E] border-rose-400/50 hover:border-amber-300/80',
    titleClass:
      'bg-gradient-to-l from-amber-200 via-rose-200 to-yellow-300 bg-clip-text text-transparent',
    badgeClass: 'bg-gradient-to-l from-rose-500/25 to-amber-500/25 text-amber-100 border border-amber-300/50',
    buttonClass: 'bg-gradient-to-l from-rose-600 via-rose-500 to-amber-400 hover:brightness-110 text-white',
    glowShadow: 'shadow-[0_0_32px_rgba(244,63,94,0.32)]',
  },
};

export interface RoomThemeConfig {
  id: RoomThemeId;
  name: string;
  subtitle: string;
  bgClass: string;
  scrimClass: string;
  panelBgClass: string;
  accentHex: string;
  accentTextClass: string;
  micActiveClass: string;
  hostPillClass: string;
  hostRingClass: string;
  waveBarClass: string;
  waveStroke: string;
  orbPrimaryStyle: string;
  orbSecondaryStyle: string;
  swatchClass: string;
  borderClass: string;
  glowStyle: string;
}

export const ROOM_THEMES: RoomThemeConfig[] = [
  {
    id: 'royal_violet',
    name: 'الأمسية البنفسجية',
    subtitle: 'نيلي عميق وبنفسجي هادئ متناغم',
    bgClass: 'bg-[#120D29]',
    scrimClass:
      'bg-[linear-gradient(180deg,rgba(43,28,99,0.88)_0%,rgba(22,16,52,0.92)_48%,rgba(16,12,38,0.98)_100%)]',
    panelBgClass: 'bg-[#100C26]/70',
    accentHex: '#9D6BFF',
    accentTextClass: 'text-[#C4A8FF]',
    micActiveClass: 'bg-gradient-to-br from-[#A975FF] to-[#7C3AED] text-white shadow-[0_0_12px_rgba(139,92,246,0.5)]',
    hostPillClass: 'bg-gradient-to-l from-[#9D6BFF] to-[#7C3AED] text-white shadow-[0_4px_14px_rgba(124,58,237,0.45)]',
    hostRingClass: 'ring-[3px] ring-[#A975FF] shadow-[0_0_28px_rgba(139,92,246,0.42)]',
    waveBarClass: 'from-[#A975FF] via-[#8B5CF6] to-[#5B21B6]',
    waveStroke: '#A975FF',
    orbPrimaryStyle: 'radial-gradient(circle, rgba(124,58,237,0.34) 0%, transparent 68%)',
    orbSecondaryStyle: 'radial-gradient(circle, rgba(99,102,241,0.28) 0%, transparent 68%)',
    swatchClass: 'from-[#1B1340] via-[#2B1C63] to-[#9D6BFF]',
    borderClass: 'border-[#A975FF]/35',
    glowStyle: 'radial-gradient(circle, rgba(139,92,246,0.26) 0%, transparent 70%)',
  },
  {
    id: 'royal_gold',
    name: 'القصر الملكي',
    subtitle: 'أسود سبجي بذهب متوهج',
    bgClass: 'bg-[#0A090E]',
    scrimClass:
      'bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.18)_0%,rgba(10,9,14,0.88)_55%,rgba(8,8,12,0.98)_100%)]',
    panelBgClass: 'bg-[#09080C]/75',
    accentHex: '#F59E0B',
    accentTextClass: 'text-[#FCD34D]',
    micActiveClass: 'bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.45)]',
    hostPillClass: 'bg-gradient-to-l from-[#FBBF24] to-[#D97706] text-slate-950 shadow-[0_4px_14px_rgba(245,158,11,0.38)]',
    hostRingClass: 'ring-[3px] ring-[#FBBF24] shadow-[0_0_26px_rgba(245,158,11,0.38)]',
    waveBarClass: 'from-[#FCD34D] via-[#F59E0B] to-[#92400E]',
    waveStroke: '#FBBF24',
    orbPrimaryStyle: 'radial-gradient(circle, rgba(245,158,11,0.24) 0%, transparent 68%)',
    orbSecondaryStyle: 'radial-gradient(circle, rgba(217,119,6,0.16) 0%, transparent 68%)',
    swatchClass: 'from-[#1F1607] via-[#0F0C08] to-[#F59E0B]/80',
    borderClass: 'border-[#F59E0B]/30',
    glowStyle: 'radial-gradient(circle, rgba(245,158,11,0.22) 0%, transparent 70%)',
  },
  {
    id: 'amber_night',
    name: 'ليلة كهرمان',
    subtitle: 'عنبر دافئ ولمسات برونزية',
    bgClass: 'bg-[#0C0806]',
    scrimClass:
      'bg-[radial-gradient(ellipse_at_top,rgba(217,119,6,0.22)_0%,rgba(16,10,6,0.88)_58%,rgba(9,6,4,0.98)_100%)]',
    panelBgClass: 'bg-[#0B0705]/75',
    accentHex: '#D97706',
    accentTextClass: 'text-amber-300',
    micActiveClass: 'bg-gradient-to-br from-[#F59E0B] to-[#B45309] text-slate-950 shadow-[0_0_12px_rgba(217,119,6,0.45)]',
    hostPillClass: 'bg-gradient-to-l from-[#F59E0B] to-[#B45309] text-slate-950 shadow-[0_4px_14px_rgba(217,119,6,0.38)]',
    hostRingClass: 'ring-[3px] ring-[#F59E0B] shadow-[0_0_26px_rgba(217,119,6,0.38)]',
    waveBarClass: 'from-[#FBBF24] via-[#D97706] to-[#78350F]',
    waveStroke: '#F59E0B',
    orbPrimaryStyle: 'radial-gradient(circle, rgba(217,119,6,0.26) 0%, transparent 68%)',
    orbSecondaryStyle: 'radial-gradient(circle, rgba(180,83,9,0.2) 0%, transparent 68%)',
    swatchClass: 'from-[#2A1508] via-[#130B06] to-[#D97706]/80',
    borderClass: 'border-amber-600/35',
    glowStyle: 'radial-gradient(circle, rgba(217,119,6,0.24) 0%, transparent 70%)',
  },
  {
    id: 'sapphire_palace',
    name: 'ياقوت الليل',
    subtitle: 'كحلي ملكي عميق وإضاءة هادئة',
    bgClass: 'bg-[#070B16]',
    scrimClass:
      'bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.18)_0%,rgba(8,14,28,0.9)_56%,rgba(5,9,18,0.98)_100%)]',
    panelBgClass: 'bg-[#060914]/75',
    accentHex: '#38BDF8',
    accentTextClass: 'text-sky-300',
    micActiveClass: 'bg-gradient-to-br from-[#38BDF8] to-[#0284C7] text-white shadow-[0_0_12px_rgba(56,189,248,0.45)]',
    hostPillClass: 'bg-gradient-to-l from-[#38BDF8] to-[#0284C7] text-white shadow-[0_4px_14px_rgba(14,165,233,0.4)]',
    hostRingClass: 'ring-[3px] ring-[#38BDF8] shadow-[0_0_26px_rgba(56,189,248,0.38)]',
    waveBarClass: 'from-[#7DD3FC] via-[#38BDF8] to-[#0369A1]',
    waveStroke: '#38BDF8',
    orbPrimaryStyle: 'radial-gradient(circle, rgba(56,189,248,0.22) 0%, transparent 68%)',
    orbSecondaryStyle: 'radial-gradient(circle, rgba(37,99,235,0.22) 0%, transparent 68%)',
    swatchClass: 'from-[#0B1E3D] via-[#070B18] to-[#38BDF8]/80',
    borderClass: 'border-sky-400/30',
    glowStyle: 'radial-gradient(circle, rgba(56,189,248,0.2) 0%, transparent 70%)',
  },
  {
    id: 'emerald_majlis',
    name: 'زمرد الشرق',
    subtitle: 'أخضر ليلي فاخر ومريح للعين',
    bgClass: 'bg-[#060D0B]',
    scrimClass:
      'bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.2)_0%,rgba(6,14,11,0.9)_58%,rgba(4,9,7,0.98)_100%)]',
    panelBgClass: 'bg-[#050A09]/75',
    accentHex: '#10B981',
    accentTextClass: 'text-emerald-300',
    micActiveClass: 'bg-gradient-to-br from-[#34D399] to-[#059669] text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.45)]',
    hostPillClass: 'bg-gradient-to-l from-[#34D399] to-[#059669] text-slate-950 shadow-[0_4px_14px_rgba(16,185,129,0.38)]',
    hostRingClass: 'ring-[3px] ring-[#34D399] shadow-[0_0_26px_rgba(16,185,129,0.38)]',
    waveBarClass: 'from-[#6EE7B7] via-[#10B981] to-[#065F46]',
    waveStroke: '#34D399',
    orbPrimaryStyle: 'radial-gradient(circle, rgba(16,185,129,0.24) 0%, transparent 68%)',
    orbSecondaryStyle: 'radial-gradient(circle, rgba(5,150,105,0.2) 0%, transparent 68%)',
    swatchClass: 'from-[#072B20] via-[#05120E] to-[#10B981]/80',
    borderClass: 'border-emerald-400/30',
    glowStyle: 'radial-gradient(circle, rgba(16,185,129,0.2) 0%, transparent 70%)',
  },
];

export function getRoomTheme(themeId?: RoomThemeId): RoomThemeConfig {
  return ROOM_THEMES.find((t) => t.id === themeId) || ROOM_THEMES[0];
}

export interface AvatarFrameConfig {
  id: AvatarFrameId;
  name: string;
  ringClass: string;
  outerClass: string;
  gradientCss: string;
  glowCss: string;
  gemColor: string;
  animated: boolean;
  badgeColor: string;
}

export const AVATAR_FRAMES: AvatarFrameConfig[] = [
  {
    id: 'none',
    name: 'كلاسيكي',
    ringClass: 'ring-1 ring-white/20',
    outerClass: 'border-white/15',
    gradientCss: 'linear-gradient(135deg, rgba(255,255,255,0.28), rgba(255,255,255,0.06))',
    glowCss: 'none',
    gemColor: '#94A3B8',
    animated: false,
    badgeColor: '#94A3B8',
  },
  {
    id: 'silver',
    name: 'البلاتين اللامع',
    ringClass: 'ring-2 ring-slate-200 shadow-[0_0_20px_rgba(226,232,240,0.45)]',
    outerClass: 'border-slate-200',
    gradientCss: 'conic-gradient(from 0deg, #f8fafc, #94a3b8, #e2e8f0, #475569, #ffffff, #f8fafc)',
    glowCss: '0 0 18px rgba(226,232,240,0.45), inset 0 0 8px rgba(255,255,255,0.35)',
    gemColor: '#E2E8F0',
    animated: true,
    badgeColor: '#E2E8F0',
  },
  {
    id: 'sapphire',
    name: 'الياقوت الملكي',
    ringClass: 'ring-2 ring-sky-400 shadow-[0_0_22px_rgba(56,189,248,0.55)]',
    outerClass: 'border-sky-300',
    gradientCss: 'conic-gradient(from 0deg, #0ea5e9, #7dd3fc, #1d4ed8, #38bdf8, #bae6fd, #0ea5e9)',
    glowCss: '0 0 22px rgba(56,189,248,0.55), inset 0 0 8px rgba(125,211,252,0.4)',
    gemColor: '#38BDF8',
    animated: true,
    badgeColor: '#38BDF8',
  },
  {
    id: 'emerald',
    name: 'الزمرد الفاخر',
    ringClass: 'ring-2 ring-emerald-400 shadow-[0_0_22px_rgba(16,185,129,0.55)]',
    outerClass: 'border-emerald-300',
    gradientCss: 'conic-gradient(from 0deg, #10b981, #a7f3d0, #047857, #34d399, #d1fae5, #10b981)',
    glowCss: '0 0 22px rgba(16,185,129,0.55), inset 0 0 8px rgba(110,231,183,0.4)',
    gemColor: '#10B981',
    animated: true,
    badgeColor: '#10B981',
  },
  {
    id: 'crimson',
    name: 'القرمزي النبيل',
    ringClass: 'ring-2 ring-[#F43F5E] shadow-[0_0_24px_rgba(244,63,94,0.65)]',
    outerClass: 'border-[#FDA4AF]',
    gradientCss: 'conic-gradient(from 0deg, #f43f5e, #fbbf24, #9f1239, #fb7185, #fde047, #f43f5e)',
    glowCss: '0 0 24px rgba(244,63,94,0.62), inset 0 0 10px rgba(251,113,133,0.45)',
    gemColor: '#F43F5E',
    animated: true,
    badgeColor: '#F43F5E',
  },
  {
    id: 'gold',
    name: 'التاج الذهبي',
    ringClass: 'ring-2 ring-[#F59E0B] shadow-[0_0_26px_rgba(245,158,11,0.7)]',
    outerClass: 'border-[#FCD34D]',
    gradientCss: 'conic-gradient(from 0deg, #f59e0b, #fef08a, #b45309, #fbbf24, #fffbeb, #d97706, #f59e0b)',
    glowCss: '0 0 26px rgba(245,158,11,0.7), inset 0 0 10px rgba(254,240,138,0.5)',
    gemColor: '#FBBF24',
    animated: true,
    badgeColor: '#F59E0B',
  },
];

export function getAvatarFrame(frameId?: AvatarFrameId): AvatarFrameConfig {
  return AVATAR_FRAMES.find((f) => f.id === frameId) || AVATAR_FRAMES[0];
}

export const PROFILE_COVER_PRESETS: { id: string; label: string; url: string; previewClass: string }[] = [
  {
    id: 'gold_stage',
    label: 'قاعة ذهبية',
    url: 'preset:gold_stage',
    previewClass: 'bg-[radial-gradient(ellipse_at_top_right,#78350F_0%,#1C1308_45%,#08090E_100%)]',
  },
  {
    id: 'sapphire_night',
    label: 'ليل ياقوتي',
    url: 'preset:sapphire_night',
    previewClass: 'bg-[radial-gradient(ellipse_at_top_left,#0C4A6E_0%,#0A1226_50%,#07090F_100%)]',
  },
  {
    id: 'emerald_velvet',
    label: 'مخمل زمردي',
    url: 'preset:emerald_velvet',
    previewClass: 'bg-[radial-gradient(ellipse_at_top,#065F46_0%,#081915_50%,#060A09_100%)]',
  },
  {
    id: 'crimson_royal',
    label: 'قرمزي ملكي',
    url: 'preset:crimson_royal',
    previewClass: 'bg-[radial-gradient(ellipse_at_top_right,#881337_0%,#1F0B13_50%,#08090E_100%)]',
  },
  {
    id: 'voice_lounge',
    label: 'مجلس صوتي',
    url: '/src/assets/images/voice_room_lounge_1798277282102.jpg',
    previewClass: 'bg-[#11131B]',
  },
  {
    id: 'city_night',
    label: 'أضواء المدينة',
    url: '/src/assets/images/moment_city_night_1798277283358.jpg',
    previewClass: 'bg-[#11131B]',
  },
];

export const ROOM_REACTION_EMOJIS = ['🔥', '👏', '❤️', '👑', '💎', '✨', '🌹', '🎵'];

export const ARAB_COUNTRIES = [
  'السعودية',
  'الإمارات',
  'مصر',
  'الكويت',
  'قطر',
  'البحرين',
  'عُمان',
  'الأردن',
  'العراق',
  'لبنان',
  'فلسطين',
  'المغرب',
  'الجزائر',
  'تونس',
  'اليمن',
  'السودان',
];
