import { Crown } from 'lucide-react';
import { getAvatarFrame } from '../lib/royalThemes';
import { AvatarFrameId } from '../types';
import { MediaImage } from './MediaImage';

interface FramedAvatarProps {
  src?: string;
  name: string;
  frame?: AvatarFrameId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showCrown?: boolean;
  speakingLevel?: number;
  isMe?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<FramedAvatarProps['size']>, string> = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-14 h-14 text-base',
  lg: 'w-16 h-16 md:w-[74px] md:h-[74px] text-lg',
  xl: 'w-24 h-24 md:w-28 md:h-28 text-3xl',
};

export function FramedAvatar({
  src,
  name,
  frame = 'none',
  size = 'md',
  showCrown = false,
  speakingLevel = 0,
  isMe = false,
  className = '',
}: FramedAvatarProps) {
  const frameCfg = getAvatarFrame(frame);
  const isSpeaking = speakingLevel > 8;
  const ringScale = isSpeaking ? 1 + Math.min(speakingLevel, 100) / 420 : 1;

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {/* Real-time speaking aura ring */}
      {isSpeaking && (
        <span
          aria-hidden="true"
          className={`absolute -inset-2 rounded-full border-2 transition-transform duration-100 ${
            isMe ? 'border-[#FCD34D]/90' : 'border-emerald-400/90'
          }`}
          style={{ transform: `scale(${ringScale})` }}
        />
      )}

      {/* Ornamental gold corner ticks for luxury frames */}
      {frame !== 'none' && (size === 'lg' || size === 'xl') && (
        <span
          aria-hidden="true"
          className={`absolute -inset-1 rounded-full border ${frameCfg.outerClass} opacity-45 pointer-events-none`}
        />
      )}

      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden bg-[#151822] flex items-center justify-center font-bold text-white ${frameCfg.ringClass}`}
      >
        {src ? (
          <MediaImage
            src={src}
            alt={name}
            fallbackTitle={name}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{(name || 'م').slice(0, 1)}</span>
        )}
      </div>

      {showCrown && (
        <span
          aria-label="المضيف"
          className="absolute -top-2.5 right-0 w-6 h-6 rounded-full bg-gradient-to-br from-[#FCD34D] to-[#D97706] text-slate-950 flex items-center justify-center shadow-md"
        >
          <Crown className="w-3.5 h-3.5" />
        </span>
      )}
    </div>
  );
}
