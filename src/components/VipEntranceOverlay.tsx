import { useEffect } from 'react';
import { Crown, Sparkles } from 'lucide-react';
import { playVipEntranceSound, stopActiveSfx } from '../lib/audioEngine';
import { VIP_STYLES } from '../lib/royalThemes';
import { VipTier } from '../types';

export interface ActiveVipEntrance {
  id: string;
  vipTier: Exclude<VipTier, 'none'>;
  userName: string;
  vehicleLabel: string;
  message?: string;
}

export const VIP_VEHICLE_LABELS: Record<Exclude<VipTier, 'none'>, string> = {
  knight: 'BMW M8 Competition',
  prince: 'Mercedes-Maybach S680',
  king: 'Rolls-Royce Phantom الذهبية',
  emperor: 'يخت الخليج الإمبراطوري',
};

interface VipEntranceOverlayProps {
  entrance: ActiveVipEntrance | null;
  onDone: () => void;
  volume?: number;
  fixed?: boolean;
}

export function VipEntranceOverlay({
  entrance,
  onDone,
  volume = 0.65,
  fixed = false,
}: VipEntranceOverlayProps) {
  useEffect(() => {
    if (!entrance) return undefined;
    playVipEntranceSound(entrance.vipTier, Math.min(0.36, volume * 0.55));
    const timer = window.setTimeout(onDone, 3600);
    return () => {
      window.clearTimeout(timer);
      stopActiveSfx();
    };
  }, [entrance, onDone, volume]);

  if (!entrance) return null;
  const style = VIP_STYLES[entrance.vipTier];
  const wrapperPos = fixed ? 'fixed inset-0 z-[125]' : 'absolute inset-0 z-40';

  return (
    <div
      key={entrance.id}
      className={`${wrapperPos} pointer-events-none overflow-hidden flex flex-col items-center justify-center`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

      {/* Top Royal Banner */}
      <div
        className={`relative z-10 mb-6 px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold font-display flex items-center gap-2.5 animate-entrance-banner max-w-[92vw] ${style.bannerClass}`}
      >
        <span className="w-7 h-7 rounded-full bg-black/25 flex items-center justify-center shrink-0">
          <Crown className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate">{entrance.message || `دخل ${entrance.userName} على متن ${entrance.vehicleLabel}`}</p>
        </div>
      </div>

      {/* Animated Luxury Vehicle Showcase */}
      <div className="relative w-full flex items-center justify-center">
        {entrance.vipTier === 'knight' && (
          /* BMW M8 Competition (Metallic Sapphire + Angel Eyes) */
          <div className="animate-car-race relative flex items-center">
            <div className="w-44 sm:w-64 h-14 -mr-6 bg-gradient-to-l from-sky-300/85 via-sky-400/25 to-transparent blur-md rounded-l-full" />
            <svg viewBox="0 0 280 112" className="w-64 sm:w-80 md:w-[410px] h-auto drop-shadow-[0_18px_40px_rgba(56,189,248,0.75)]">
              <defs>
                <linearGradient id="bmwPaint" x1="0" y1="18" x2="280" y2="90" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#E0F2FE" />
                  <stop offset="35%" stopColor="#0284C7" />
                  <stop offset="75%" stopColor="#1E3A8A" />
                  <stop offset="100%" stopColor="#0F172A" />
                </linearGradient>
              </defs>
              <ellipse cx="140" cy="94" rx="118" ry="9" fill="#000" opacity="0.6" />
              <path
                d="M14 74 C22 56, 56 48, 86 45 L122 24 C144 16, 188 18, 214 32 L242 48 C260 52, 266 64, 264 78 L248 82 L22 82 Z"
                fill="url(#bmwPaint)"
                stroke="#7DD3FC"
                strokeWidth="1.8"
              />
              {/* M Motorsport triple stripe */}
              <path d="M98 62 L145 58 L149 62 L102 66 Z" fill="#38BDF8" />
              <path d="M108 66 L155 62 L159 66 L112 70 Z" fill="#1D4ED8" />
              <path d="M118 70 L165 66 L169 70 L122 74 Z" fill="#EF4444" />
              {/* Cabin glass */}
              <path d="M104 44 L130 28 C148 22, 184 24, 200 34 L218 46 Z" fill="#0B1120" stroke="#BAE6FD" strokeWidth="1.2" />
              {/* Angel-Eye laser headlight */}
              <ellipse cx="26" cy="61" rx="11" ry="4.5" fill="#E0F2FE" />
              <rect x="248" y="54" width="14" height="5" rx="2" fill="#F43F5E" />
              {[72, 212].map((cx) => (
                <g key={cx}>
                  <circle cx={cx} cy="80" r="19" fill="#090A0F" stroke="#38BDF8" strokeWidth="2.5" />
                  <circle cx={cx} cy="80" r="10" fill="#CBD5E1" />
                  <circle cx={cx} cy="80" r="4.5" fill="#0F172A" />
                </g>
              ))}
            </svg>
          </div>
        )}

        {entrance.vipTier === 'prince' && (
          /* Mercedes-Maybach S680 (Obsidian + Violet VIP Glow) */
          <div className="animate-car-race relative flex items-center">
            <div className="w-44 sm:w-64 h-16 -mr-6 bg-gradient-to-l from-fuchsia-200/80 via-purple-400/25 to-transparent blur-md rounded-l-full" />
            <svg viewBox="0 0 300 112" className="w-64 sm:w-96 md:w-[440px] h-auto drop-shadow-[0_18px_44px_rgba(168,85,247,0.8)]">
              <defs>
                <linearGradient id="maybachTop" x1="0" y1="20" x2="300" y2="60" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#F5D0FE" />
                  <stop offset="50%" stopColor="#9333EA" />
                  <stop offset="100%" stopColor="#3B0764" />
                </linearGradient>
              </defs>
              <ellipse cx="150" cy="95" rx="130" ry="9" fill="#000" opacity="0.6" />
              <path
                d="M12 74 C16 54, 46 46, 86 44 L120 22 C148 16, 206 16, 232 28 L256 46 C276 50, 286 60, 286 78 L268 82 L22 82 Z"
                fill="#11131B"
                stroke="#E879F9"
                strokeWidth="1.8"
              />
              <path
                d="M84 44 L120 22 C148 16, 206 16, 232 28 L256 46 Z"
                fill="url(#maybachTop)"
                opacity="0.85"
              />
              <path d="M104 44 L128 28 H212 L236 44 Z" fill="#0B1120" stroke="#F0ABFC" strokeWidth="1" />
              <line x1="16" y1="62" x2="280" y2="62" stroke="#E879F9" strokeWidth="1.8" />
              <ellipse cx="24" cy="60" rx="12" ry="4.5" fill="#FAF5FF" />
              <rect x="268" y="54" width="14" height="5" rx="2.5" fill="#F43F5E" />
              {[72, 232].map((cx) => (
                <g key={cx}>
                  <circle cx={cx} cy="80" r="19" fill="#090A0F" stroke="#E879F9" strokeWidth="2.5" />
                  <circle cx={cx} cy="80" r="12" fill="#E9D5FF" />
                  <circle cx={cx} cy="80" r="5" fill="#1E1B4B" />
                </g>
              ))}
            </svg>
          </div>
        )}

        {entrance.vipTier === 'king' && (
          /* Rolls-Royce Phantom (Royal Gold & Obsidian + Starlight) */
          <div className="animate-car-race relative flex items-center">
            <div className="w-48 sm:w-72 h-16 -mr-6 bg-gradient-to-l from-yellow-200/90 via-amber-400/30 to-transparent blur-md rounded-l-full" />
            <svg viewBox="0 0 310 116" className="w-72 sm:w-96 md:w-[460px] h-auto drop-shadow-[0_20px_50px_rgba(245,158,11,0.9)]">
              <defs>
                <linearGradient id="rrGold" x1="0" y1="15" x2="310" y2="95" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FEF9C3" />
                  <stop offset="36%" stopColor="#F59E0B" />
                  <stop offset="72%" stopColor="#78350F" />
                  <stop offset="100%" stopColor="#090A0F" />
                </linearGradient>
              </defs>
              <ellipse cx="155" cy="98" rx="136" ry="10" fill="#000" opacity="0.65" />
              {/* Iconic flat Rolls-Royce hood & noble silhouette */}
              <path
                d="M14 78 L14 48 C18 44, 48 44, 96 44 L126 22 C152 16, 224 16, 250 28 L272 46 C288 48, 296 58, 296 78 L276 84 L24 84 Z"
                fill="url(#rrGold)"
                stroke="#FEF08A"
                strokeWidth="2"
              />
              {/* Pantheon illuminated vertical grille */}
              <rect x="14" y="49" width="10" height="27" rx="2" fill="#FEF08A" stroke="#78350F" strokeWidth="1.2" />
              {/* Spirit of Ecstasy golden spark */}
              <circle cx="19" cy="41" r="3" fill="#FEF9C3" />
              {/* Long royal cabin */}
              <path d="M108 44 L134 26 H232 L254 44 Z" fill="#0A0B12" stroke="#FCD34D" strokeWidth="1.4" />
              <line x1="176" y1="26" x2="176" y2="44" stroke="#FCD34D" strokeWidth="2.5" />
              <ellipse cx="32" cy="56" rx="10" ry="4" fill="#FFFBEB" />
              <rect x="280" y="54" width="14" height="6" rx="2" fill="#E11D48" />
              {[76, 240].map((cx) => (
                <g key={cx}>
                  <circle cx={cx} cy="83" r="20" fill="#090A0F" stroke="#FCD34D" strokeWidth="2.8" />
                  <circle cx={cx} cy="83" r="12" fill="#FDE68A" />
                  <text x={cx} y={87} textAnchor="middle" fill="#090A0F" fontSize="9" fontWeight="900">RR</text>
                </g>
              ))}
            </svg>
            <Sparkles className="absolute -top-6 right-12 w-7 h-7 text-amber-200 animate-ping" />
          </div>
        )}

        {entrance.vipTier === 'emperor' && (
          /* Imperial Gulf Superyacht */
          <div className="animate-car-race relative flex items-center">
            <svg viewBox="0 0 320 130" className="w-72 sm:w-96 md:w-[460px] h-auto drop-shadow-[0_20px_52px_rgba(244,63,94,0.85)]">
              <defs>
                <linearGradient id="yachtHull" x1="0" y1="40" x2="320" y2="110" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FFFBEB" />
                  <stop offset="48%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#BE123C" />
                </linearGradient>
              </defs>
              {/* Neon waves */}
              <path d="M12 106 Q72 96 132 106 T252 106 T310 106" stroke="#38BDF8" strokeWidth="4" fill="none" opacity="0.7" />
              <path d="M24 114 Q84 104 144 114 T264 114" stroke="#FCD34D" strokeWidth="2.5" fill="none" opacity="0.55" />
              {/* Lower hull */}
              <path d="M16 74 L292 70 L308 98 L44 100 Z" fill="url(#yachtHull)" stroke="#FEF08A" strokeWidth="2" />
              {/* Upper decks */}
              <path d="M84 72 L112 46 H244 L268 70 Z" fill="#0F172A" stroke="#FCD34D" strokeWidth="1.6" />
              <path d="M128 46 L146 28 H218 L234 46 Z" fill="#FFFBEB" stroke="#F43F5E" strokeWidth="1.5" />
              {/* Glowing cabin windows */}
              {[118, 144, 170, 196, 222].map((x) => (
                <rect key={x} x={x} y={54} width="18" height="9" rx="3" fill="#FDE047" />
              ))}
              {/* Flag */}
              <line x1="176" y1="28" x2="176" y2="8" stroke="#FEF08A" strokeWidth="2.5" />
              <path d="M176 8 L206 14 L176 20 Z" fill="#F43F5E" />
            </svg>
            <Sparkles className="absolute -top-6 left-12 w-8 h-8 text-amber-300 animate-ping" />
          </div>
        )}
      </div>

      {/* Nameplate */}
      <div className="mt-5 px-5 py-1.5 rounded-full bg-black/65 border border-white/20 backdrop-blur-md text-[11px] font-bold text-white flex items-center gap-2">
        <Sparkles className="w-3.5 h-3.5 text-[#FCD34D]" />
        <span>{entrance.vehicleLabel}</span>
      </div>
    </div>
  );
}
