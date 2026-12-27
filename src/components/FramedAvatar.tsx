import { Crown, Sparkles } from 'lucide-react';
import { getAvatarFrame } from '../lib/royalThemes';
import { AvatarFrameId } from '../types';
import { MediaImage } from './MediaImage';

interface FramedAvatarProps {
  src?: string;
  name: string;
  frame?: AvatarFrameId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showCrown?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<FramedAvatarProps['size']>, { box: string; pad: string; gem: string; wing: string }> = {
  xs: { box: 'w-7 h-7', pad: 'p-[2px]', gem: 'w-2.5 h-2.5 -top-1', wing: 'hidden' },
  sm: { box: 'w-9 h-9', pad: 'p-[2.5px]', gem: 'w-3.5 h-3.5 -top-1.5', wing: 'hidden' },
  md: { box: 'w-12 h-12', pad: 'p-[3px]', gem: 'w-4 h-4 -top-2', wing: 'w-[140%] h-[140%]' },
  lg: { box: 'w-16 h-16', pad: 'p-[3.5px]', gem: 'w-5 h-5 -top-2.5', wing: 'w-[148%] h-[148%]' },
  xl: { box: 'w-24 h-24 md:w-28 md:h-28', pad: 'p-[4.5px]', gem: 'w-6 h-6 -top-3', wing: 'w-[152%] h-[152%]' },
};

export function FramedAvatar({
  src,
  name,
  frame = 'none',
  size = 'md',
  showCrown = false,
  className = '',
}: FramedAvatarProps) {
  const cfg = getAvatarFrame(frame);
  const sz = SIZE_MAP[size];
  const isPremium = frame !== 'none';
  const showOrnateWings =
    isPremium && (size === 'md' || size === 'lg' || size === 'xl');

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${sz.box} ${className}`}>
      {/* Outer soft glow aura */}
      {isPremium && (
        <div
          className="absolute -inset-1 rounded-full blur-[6px] opacity-65 pointer-events-none"
          style={{ background: cfg.gradientCss }}
          aria-hidden="true"
        />
      )}

      {/* Ornate luxury side wings & jeweled arcs (Yalla / SoulChill / Bigo style) */}
      {showOrnateWings && (
        <svg
          viewBox="0 0 120 120"
          className={`absolute pointer-events-none z-10 ${sz.wing}`}
          fill="none"
          aria-hidden="true"
        >
          {/* Left sculpted wing */}
          <path
            d="M22 66 C8 60, 4 46, 12 36 C14 48, 22 52, 26 52"
            fill={cfg.gemColor}
            fillOpacity="0.92"
            stroke="#FFFBEB"
            strokeWidth="1.2"
          />
          <path
            d="M24 76 C10 74, 6 62, 10 54 C14 63, 21 66, 26 67"
            fill={cfg.badgeColor}
            fillOpacity="0.82"
            stroke="#FFFBEB"
            strokeWidth="0.9"
          />
          {/* Right sculpted wing */}
          <path
            d="M98 66 C112 60, 116 46, 108 36 C106 48, 98 52, 94 52"
            fill={cfg.gemColor}
            fillOpacity="0.92"
            stroke="#FFFBEB"
            strokeWidth="1.2"
          />
          <path
            d="M96 76 C110 74, 114 62, 110 54 C106 63, 99 66, 94 67"
            fill={cfg.badgeColor}
            fillOpacity="0.82"
            stroke="#FFFBEB"
            strokeWidth="0.9"
          />
          {/* Bottom diamond crest */}
          <path
            d="M60 109 L52 101 L60 96 L68 101 Z"
            fill={cfg.gemColor}
            stroke="#FFFBEB"
            strokeWidth="1.2"
          />
        </svg>
      )}

      {/* Animated rotating metallic conic-gradient ring */}
      <div
        className={`absolute inset-0 rounded-full ${cfg.animated ? 'animate-frame-spin' : ''}`}
        style={{
          background: cfg.gradientCss,
          boxShadow: cfg.glowCss,
        }}
        aria-hidden="true"
      />

      {/* Secondary fine inner golden/metallic rim */}
      {isPremium && (
        <div
          className="absolute inset-[1.5px] rounded-full border border-white/40 pointer-events-none"
          aria-hidden="true"
        />
      )}

      {/* Inner separator bevel + real avatar */}
      <div className={`relative w-full h-full rounded-full ${sz.pad}`}>
        <div className="w-full h-full rounded-full overflow-hidden bg-[#07090F] p-[2px]">
          <div className="w-full h-full rounded-full overflow-hidden bg-[#171A24] flex items-center justify-center">
            {src ? (
              <MediaImage
                src={src}
                alt={name}
                fallbackTitle={name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-bold text-white text-xs sm:text-sm select-none">
                {(name || 'م').slice(0, 1)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Top royal crown or jeweled crest */}
      {showCrown ? (
        <span
          className={`absolute ${sz.gem} left-1/2 -translate-x-1/2 inline-flex items-center justify-center drop-shadow-[0_2px_10px_rgba(245,158,11,0.95)] z-20`}
          aria-hidden="true"
        >
          <Crown className="w-full h-full text-[#FEF08A] fill-[#F59E0B]" />
        </span>
      ) : (
        isPremium && (
          <span
            className={`absolute ${sz.gem} left-1/2 -translate-x-1/2 inline-flex items-center justify-center rounded-full bg-[#07090F] border border-white/30 p-[2px] shadow-md z-20`}
            aria-hidden="true"
          >
            <Sparkles className="w-full h-full" style={{ color: cfg.gemColor }} />
          </span>
        )
      )}
    </div>
  );
}
