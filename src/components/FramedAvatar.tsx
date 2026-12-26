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

const SIZE_MAP: Record<NonNullable<FramedAvatarProps['size']>, { box: string; pad: string; gem: string }> = {
  xs: { box: 'w-7 h-7', pad: 'p-[2px]', gem: 'w-2.5 h-2.5 -top-1' },
  sm: { box: 'w-9 h-9', pad: 'p-[2.5px]', gem: 'w-3 h-3 -top-1' },
  md: { box: 'w-12 h-12', pad: 'p-[3px]', gem: 'w-3.5 h-3.5 -top-1.5' },
  lg: { box: 'w-16 h-16', pad: 'p-[3.5px]', gem: 'w-4 h-4 -top-2' },
  xl: { box: 'w-24 h-24 md:w-28 md:h-28', pad: 'p-[4.5px]', gem: 'w-5 h-5 -top-2.5' },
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

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${sz.box} ${className}`}>
      {/* Animated rotating luxury conic-gradient ring */}
      <div
        className={`absolute inset-0 rounded-full ${cfg.animated ? 'animate-frame-spin' : ''}`}
        style={{
          background: cfg.gradientCss,
          boxShadow: cfg.glowCss,
        }}
        aria-hidden="true"
      />

      {/* Inner separator bevel + real avatar */}
      <div className={`relative w-full h-full rounded-full ${sz.pad}`}>
        <div className="w-full h-full rounded-full overflow-hidden bg-[#090A0F] p-[2px]">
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

      {/* Top royal crown or jewel spark */}
      {showCrown ? (
        <span
          className={`absolute ${sz.gem} left-1/2 -translate-x-1/2 inline-flex items-center justify-center drop-shadow-[0_2px_8px_rgba(245,158,11,0.9)] z-10`}
          aria-hidden="true"
        >
          <Crown className="w-full h-full text-[#FDE047] fill-[#F59E0B]" />
        </span>
      ) : (
        isPremium && (
          <span
            className={`absolute ${sz.gem} left-1/2 -translate-x-1/2 inline-flex items-center justify-center rounded-full bg-[#090A0F] p-[1.5px] shadow-md z-10`}
            aria-hidden="true"
          >
            <Sparkles className="w-full h-full" style={{ color: cfg.gemColor }} />
          </span>
        )
      )}
    </div>
  );
}
