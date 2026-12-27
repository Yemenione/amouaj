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
  imageUrl?: string;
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
        {entrance.imageUrl ? (
          <div className="animate-car-race relative flex items-center justify-center">
            <img
              src={entrance.imageUrl}
              alt={entrance.vehicleLabel}
              className="w-[310px] sm:w-[450px] md:w-[550px] h-auto object-contain mix-blend-screen drop-shadow-[0_16px_46px_rgba(245,158,11,0.75)] select-none"
            />
            <Sparkles className="absolute -top-4 right-10 w-7 h-7 text-amber-200 animate-ping" />
          </div>
        ) : entrance.vipTier === 'knight' ? (
          /* Real Photorealistic BMW M8 Competition */
          <div className="animate-car-race relative flex items-center justify-center">
            <img
              src="/vehicles/bmw_m8.jpg"
              alt="BMW M8 Competition"
              className="w-[300px] sm:w-[440px] md:w-[540px] h-auto object-contain mix-blend-screen drop-shadow-[0_14px_40px_rgba(56,189,248,0.65)] select-none"
            />
          </div>
        ) : entrance.vipTier === 'prince' ? (
          /* Real Photorealistic Mercedes-Maybach S680 */
          <div className="animate-car-race relative flex items-center justify-center">
            <img
              src="/vehicles/maybach_s680.jpg"
              alt="Mercedes-Maybach S680"
              className="w-[300px] sm:w-[450px] md:w-[550px] h-auto object-contain mix-blend-screen drop-shadow-[0_14px_44px_rgba(168,85,247,0.7)] select-none"
            />
          </div>
        ) : entrance.vipTier === 'king' ? (
          /* Real Photorealistic Rolls-Royce Phantom */
          <div className="animate-car-race relative flex items-center justify-center">
            <img
              src="/vehicles/rolls_royce.jpg"
              alt="Rolls-Royce Phantom"
              className="w-[320px] sm:w-[460px] md:w-[560px] h-auto object-contain mix-blend-screen drop-shadow-[0_16px_48px_rgba(245,158,11,0.8)] select-none"
            />
            <Sparkles className="absolute -top-4 right-10 w-7 h-7 text-amber-200 animate-ping" />
          </div>
        ) : (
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
