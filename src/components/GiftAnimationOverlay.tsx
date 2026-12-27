import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { playGiftAnimationSound, stopActiveSfx } from '../lib/audioEngine';
import { VirtualGift } from '../types';
import { FLAG_EMOJI_MAP } from './GiftIcon';

export interface ActiveGiftAnimation {
  id: string;
  gift: VirtualGift;
  senderName: string;
  recipientLabel: string;
  quantity: number;
}

interface GiftAnimationOverlayProps {
  animation: ActiveGiftAnimation | null;
  onDone: () => void;
  /** Render inside a modal/room container (absolute) or viewport (fixed) */
  fixed?: boolean;
}

const DURATION_MAP: Record<VirtualGift['iconKey'], number> = {
  plane: 2600,
  falcon: 2400,
  lion: 2600,
  car: 2400,
  castle: 2500,
  crown: 2300,
  lantern: 2200,
  dallah: 2200,
  gem: 2100,
  rose: 2200,
  flag_sa: 2100,
  flag_ae: 2100,
  flag_ye: 2100,
  flag_eg: 2100,
  flag_kw: 2100,
  flag_qa: 2100,
  flag_iq: 2100,
  flag_ma: 2100,
};

export function GiftAnimationOverlay({
  animation,
  onDone,
  fixed = false,
}: GiftAnimationOverlayProps) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!animation) return undefined;
    playGiftAnimationSound(animation.gift.iconKey, 0.32);
    const ms = DURATION_MAP[animation.gift.iconKey] || 2300;
    const timer = window.setTimeout(() => onDoneRef.current(), ms);
    return () => {
      window.clearTimeout(timer);
      stopActiveSfx();
    };
    // Depend only on animation.id so parent re-renders never reset/hang the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animation?.id]);

  if (!animation) return null;
  const { gift, senderName, recipientLabel, quantity } = animation;
  const wrapperPos = fixed ? 'fixed inset-0 z-[120]' : 'absolute inset-0 z-40';

  return (
    <div
      key={animation.id}
      className={`${wrapperPos} pointer-events-none overflow-hidden flex items-center justify-center`}
      aria-hidden="true"
    >
      {/* Subtle cinematic vignette flash */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at center, ${gift.accent}22 0%, rgba(5,6,12,0.45) 70%, rgba(5,6,12,0.68) 100%)`,
        }}
      />

      {/* 0. CUSTOM TRANSPARENT ANIMATED GIF / WEBP GIFT */}
      {gift.gifUrl ? (
        <div className="relative w-full h-full flex items-center justify-center">
          <div
            className="absolute w-72 h-72 rounded-full blur-3xl animate-pulse opacity-35"
            style={{ backgroundColor: gift.accent }}
          />
          <img
            src={gift.gifUrl}
            alt={gift.name}
            className="relative z-10 w-[260px] sm:w-[340px] md:w-[420px] max-h-[60vh] object-contain select-none drop-shadow-[0_18px_46px_rgba(0,0,0,0.6)]"
          />
        </div>
      ) : (
        <>
      {/* 1. LUXURY PRIVATE JET (طائرة خاصة) */}
      {gift.iconKey === 'plane' && (
        <div className="relative w-full h-full flex items-center justify-center">
          {/* Drifting cloud glow */}
          <div className="absolute top-1/4 right-1/4 w-64 h-24 rounded-full bg-white/10 blur-3xl animate-pulse" />
          <div className="absolute bottom-1/3 left-1/4 w-72 h-28 rounded-full bg-rose-400/15 blur-3xl animate-pulse" />

          <div className="animate-plane-fly relative flex items-center justify-center">
            <img
              src="/vehicles/private_jet.jpg"
              alt="طائرة خاصة"
              className="w-[300px] sm:w-[440px] md:w-[540px] h-auto object-contain mix-blend-screen drop-shadow-[0_18px_46px_rgba(245,158,11,0.75)] select-none"
            />
            <Sparkles className="absolute -left-4 -top-4 w-8 h-8 text-amber-300 animate-ping" />
          </div>
        </div>
      )}

      {/* 2. LUXURY SPORTS CAR (سيارة فاخرة) */}
      {gift.iconKey === 'car' && (
        <div className="relative w-full h-full flex items-end justify-center pb-24 sm:pb-28">
          <div className="animate-car-race relative flex items-center justify-center">
            <img
              src="/vehicles/rolls_royce.jpg"
              alt="سيارة فاخرة"
              className="w-[300px] sm:w-[440px] md:w-[540px] h-auto object-contain mix-blend-screen drop-shadow-[0_16px_44px_rgba(245,158,11,0.75)] select-none"
            />
          </div>
        </div>
      )}

      {/* 3. GOLDEN ROYAL CASTLE (قلعة ذهبية) */}
      {gift.iconKey === 'castle' && (
        <div className="relative flex flex-col items-center justify-center">
          {/* Fireworks */}
          <div className="absolute -top-20 -right-24 w-28 h-28 rounded-full border-2 border-amber-300/70 animate-firework" />
          <div className="absolute -top-12 -left-28 w-24 h-24 rounded-full border-2 border-rose-400/70 animate-firework" style={{ animationDelay: '0.4s' }} />
          <div className="absolute top-6 -right-32 w-20 h-20 rounded-full border-2 border-sky-300/70 animate-firework" style={{ animationDelay: '0.8s' }} />

          <div className="animate-castle-rise flex flex-col items-center">
            <svg
              viewBox="0 0 220 180"
              className="w-52 sm:w-64 h-auto drop-shadow-[0_20px_50px_rgba(245,158,11,0.75)]"
              fill="none"
            >
              <defs>
                <linearGradient id="castleGold" x1="20" y1="10" x2="200" y2="170" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FEF08A" />
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#92400E" />
                </linearGradient>
              </defs>
              {/* Side towers */}
              <rect x="26" y="74" width="34" height="90" rx="4" fill="url(#castleGold)" stroke="#FEF9C3" strokeWidth="1.5" />
              <path d="M20 74 L43 32 L66 74 Z" fill="#F43F5E" stroke="#FEF08A" strokeWidth="1.5" />
              <rect x="160" y="74" width="34" height="90" rx="4" fill="url(#castleGold)" stroke="#FEF9C3" strokeWidth="1.5" />
              <path d="M154 74 L177 32 L200 74 Z" fill="#F43F5E" stroke="#FEF08A" strokeWidth="1.5" />
              {/* Center tower */}
              <rect x="74" y="48" width="72" height="116" rx="4" fill="url(#castleGold)" stroke="#FEF9C3" strokeWidth="1.8" />
              <path d="M68 50 L110 8 L152 50 Z" fill="#E11D48" stroke="#FEF08A" strokeWidth="1.8" />
              {/* Crown peak */}
              <circle cx="110" cy="8" r="5" fill="#FEF08A" />
              {/* Grand gate */}
              <path d="M90 164 V122 C90 106, 130 106, 130 122 V164 Z" fill="#1E1B4B" stroke="#FEF08A" strokeWidth="2" />
              {/* Glowing windows */}
              {[
                { x: 96, y: 70 },
                { x: 116, y: 70 },
                { x: 38, y: 96 },
                { x: 172, y: 96 },
              ].map((w) => (
                <rect key={`${w.x}-${w.y}`} x={w.x} y={w.y} width="10" height="18" rx="5" fill="#FEF9C3" />
              ))}
            </svg>
          </div>
        </div>
      )}

      {/* 4. ROYAL CROWN (تاج ملكي) */}
      {gift.iconKey === 'crown' && (
        <div className="relative flex flex-col items-center justify-center">
          <div className="absolute w-72 h-72 rounded-full bg-amber-400/25 blur-3xl animate-pulse" />
          <div className="animate-crown-drop flex flex-col items-center">
            <svg
              viewBox="0 0 180 120"
              className="w-44 sm:w-56 h-auto drop-shadow-[0_18px_45px_rgba(234,179,8,0.85)]"
              fill="none"
            >
              <defs>
                <linearGradient id="crownGold" x1="10" y1="10" x2="170" y2="110" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FEF9C3" />
                  <stop offset="48%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#B45309" />
                </linearGradient>
              </defs>
              <path
                d="M18 94 L10 34 L56 64 L90 14 L124 64 L170 34 L162 94 Z"
                fill="url(#crownGold)"
                stroke="#FFFBEB"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <rect x="18" y="92" width="144" height="16" rx="6" fill="#D97706" stroke="#FEF08A" strokeWidth="1.8" />
              <circle cx="90" cy="14" r="7" fill="#FEF08A" />
              <circle cx="10" cy="34" r="6" fill="#FEF08A" />
              <circle cx="170" cy="34" r="6" fill="#FEF08A" />
              <circle cx="90" cy="76" r="9" fill="#F43F5E" stroke="#FEF9C3" strokeWidth="2" />
              <circle cx="52" cy="80" r="6" fill="#38BDF8" stroke="#FEF9C3" strokeWidth="1.5" />
              <circle cx="128" cy="80" r="6" fill="#38BDF8" stroke="#FEF9C3" strokeWidth="1.5" />
            </svg>
          </div>
        </div>
      )}

      {/* 5. DIAMOND HEART (قلب ماسي) */}
      {gift.iconKey === 'gem' && (
        <div className="relative flex items-center justify-center">
          <div className="absolute w-64 h-64 rounded-full bg-sky-400/30 blur-3xl animate-pulse" />
          <div className="animate-castle-rise">
            <svg
              viewBox="0 0 140 130"
              className="w-36 sm:w-48 h-auto drop-shadow-[0_14px_40px_rgba(56,189,248,0.9)]"
              fill="none"
            >
              <defs>
                <linearGradient id="gemBlue" x1="0" y1="0" x2="140" y2="130" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#E0F2FE" />
                  <stop offset="45%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#1D4ED8" />
                </linearGradient>
              </defs>
              <path
                d="M70 116 L16 60 C4 42, 16 14, 42 14 C56 14, 66 24, 70 32 C74 24, 84 14, 98 14 C124 14, 136 42, 124 60 Z"
                fill="url(#gemBlue)"
                stroke="#F0F9FF"
                strokeWidth="2.5"
              />
              <path d="M70 32 L46 62 L70 114 L94 62 Z" fill="#7DD3FC" opacity="0.45" />
            </svg>
          </div>
        </div>
      )}

      {/* 6. ROSE PETALS CASCADE (وردة حمراء) */}
      {gift.iconKey === 'rose' && (
        <div className="relative w-full h-full flex items-center justify-center">
          {[12, 26, 40, 55, 68, 82].map((leftPct, idx) => (
            <span
              key={leftPct}
              className="absolute top-12 text-3xl sm:text-4xl animate-petal-fall"
              style={{ left: `${leftPct}%`, animationDelay: `${idx * 0.14}s` }}
            >
              {idx % 2 === 0 ? '🌹' : '🌸'}
            </span>
          ))}
          <div className="animate-castle-rise text-7xl sm:text-8xl drop-shadow-[0_12px_32px_rgba(244,63,94,0.85)]">
            🌹
          </div>
        </div>
      )}

      {/* 7. GOLDEN FALCON (صقر ذهبي) */}
      {gift.iconKey === 'falcon' && (
        <div className="relative w-full h-full flex items-center justify-center">
          <div className="animate-plane-fly relative flex flex-col items-center">
            <span className="text-[96px] sm:text-[128px] leading-none drop-shadow-[0_18px_42px_rgba(245,158,11,0.9)]">
              🦅
            </span>
            <div className="mt-1 h-2 w-40 rounded-full bg-gradient-to-l from-amber-300 via-yellow-400/70 to-transparent blur-[2px]" />
          </div>
        </div>
      )}

      {/* 8. ROYAL GULF LION (أسد الخليج الملكي) */}
      {gift.iconKey === 'lion' && (
        <div className="relative flex flex-col items-center justify-center">
          <div className="absolute w-72 h-72 rounded-full bg-gradient-to-r from-rose-500/35 to-amber-400/35 blur-3xl animate-pulse" />
          <div className="animate-castle-rise flex flex-col items-center gap-2">
            <span className="text-[110px] sm:text-[145px] leading-none drop-shadow-[0_22px_54px_rgba(244,63,94,0.9)]">
              🦁
            </span>
            <span className="px-4 py-1 rounded-full bg-gradient-to-l from-rose-600 to-amber-500 text-white text-xs font-extrabold shadow-lg">
              أسد الخليج الملكي
            </span>
          </div>
        </div>
      )}

      {/* 9. ARABIAN COFFEE DALLAH (دلة قهوة عربية) */}
      {gift.iconKey === 'dallah' && (
        <div className="relative flex flex-col items-center justify-center">
          <div className="absolute w-56 h-56 rounded-full bg-amber-500/25 blur-3xl animate-pulse" />
          <div className="animate-castle-rise flex flex-col items-center gap-2">
            <span className="text-[88px] sm:text-[112px] leading-none drop-shadow-[0_16px_38px_rgba(217,119,6,0.85)]">
              ☕
            </span>
            <span className="px-3.5 py-1 rounded-full bg-amber-500/25 border border-amber-300/60 text-[#FDE68A] text-xs font-bold">
              كرم الضيافة العربية
            </span>
          </div>
        </div>
      )}

      {/* 10. ROYAL LANTERN (فانوس ملكي) */}
      {gift.iconKey === 'lantern' && (
        <div className="relative flex flex-col items-center justify-center">
          <div className="absolute w-64 h-64 rounded-full bg-yellow-400/30 blur-3xl animate-pulse" />
          <div className="animate-crown-drop flex flex-col items-center gap-2">
            <span className="text-[88px] sm:text-[112px] leading-none drop-shadow-[0_16px_42px_rgba(251,191,36,0.95)]">
              🏮
            </span>
            <span className="px-3.5 py-1 rounded-full bg-yellow-400/25 border border-yellow-200/60 text-yellow-100 text-xs font-bold">
              نور الأمسية الملكي
            </span>
          </div>
        </div>
      )}

      {/* 11. WAVING ARAB COUNTRY FLAG GIFTS */}
      {FLAG_EMOJI_MAP[gift.iconKey] && (
        <div className="relative w-full h-full flex flex-col items-center justify-center gap-3">
          <div
            className="absolute w-72 h-72 rounded-full blur-3xl animate-pulse opacity-40"
            style={{ backgroundColor: gift.accent }}
          />
          <div className="animate-castle-rise flex flex-col items-center gap-3">
            <span className="text-[110px] sm:text-[148px] leading-none drop-shadow-[0_18px_42px_rgba(0,0,0,0.65)]">
              {FLAG_EMOJI_MAP[gift.iconKey]}
            </span>
            <span
              className="px-5 py-1.5 rounded-full text-sm font-extrabold text-white shadow-xl border border-white/30"
              style={{ backgroundColor: `${gift.accent}D9` }}
            >
              {gift.name} · {gift.tagline}
            </span>
          </div>
          {[14, 28, 72, 86].map((leftPct, i) => (
            <span
              key={leftPct}
              className="absolute top-14 text-3xl animate-petal-fall"
              style={{ left: `${leftPct}%`, animationDelay: `${i * 0.16}s` }}
            >
              {FLAG_EMOJI_MAP[gift.iconKey]}
            </span>
          ))}
        </div>
      )}
        </>
      )}

      {/* Celebration Sender -> Recipient Banner */}
      <div className="absolute bottom-14 sm:bottom-16 inset-x-4 flex justify-center">
        <div
          className="animate-gift-banner-pop inline-flex items-center gap-3 px-5 py-2.5 rounded-full bg-[#0D0F18]/92 border backdrop-blur-md shadow-2xl max-w-full"
          style={{ borderColor: `${gift.accent}80`, boxShadow: `0 12px 36px ${gift.accent}44` }}
        >
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: gift.accent }} />
          <p className="text-xs sm:text-sm font-bold text-white truncate">
            <span>{senderName}</span>{' '}
            <span className="font-normal text-slate-300">أرسل</span>{' '}
            <span style={{ color: gift.accent }}>{gift.name}</span>
            {quantity > 1 && (
              <span className="font-mono text-[#FCD34D] mx-1">×{quantity}</span>
            )}{' '}
            <span className="font-normal text-slate-300">إلى</span>{' '}
            <span className="text-[#FDE047]">{recipientLabel}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
