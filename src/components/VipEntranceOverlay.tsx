import { useEffect, useRef } from 'react';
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
  blendScreen?: boolean;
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
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  useEffect(() => {
    if (!entrance) return undefined;
    playVipEntranceSound(entrance.vipTier, Math.min(0.36, volumeRef.current * 0.55));
    const timer = window.setTimeout(() => onDoneRef.current(), 2800);
    return () => {
      window.clearTimeout(timer);
      stopActiveSfx();
    };
    // Depend only on entrance.id so parent re-renders never reset/hang the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrance?.id]);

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
            {entrance.blendScreen === false ? (
              <div className="rounded-3xl overflow-hidden border border-amber-300/50 bg-black/70 shadow-[0_20px_60px_rgba(245,158,11,0.55)]">
                <img
                  src={entrance.imageUrl}
                  alt={entrance.vehicleLabel}
                  className="w-[300px] sm:w-[440px] md:w-[540px] max-h-[260px] object-cover select-none"
                />
              </div>
            ) : (
              <img
                src={entrance.imageUrl}
                alt={entrance.vehicleLabel}
                className="w-[310px] sm:w-[450px] md:w-[550px] h-auto object-contain mix-blend-screen drop-shadow-[0_16px_46px_rgba(245,158,11,0.75)] select-none"
              />
            )}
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
          /* Real Seamless Floating Luxury Superyacht */
          <div className="animate-car-race relative flex items-center justify-center">
            <img
              src="/vehicles/luxury_yacht.jpg"
              alt="يخت الخليج الإمبراطوري"
              className="w-[320px] sm:w-[460px] md:w-[560px] h-auto object-contain mix-blend-screen drop-shadow-[0_18px_52px_rgba(244,63,94,0.75)] select-none"
            />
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
