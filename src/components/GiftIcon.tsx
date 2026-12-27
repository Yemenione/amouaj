import { Car, Castle, Coffee, Crown, Feather, Flame, Flower2, Gem, Lamp, Plane } from 'lucide-react';
import { VirtualGift } from '../types';

export const FLAG_EMOJI_MAP: Partial<Record<VirtualGift['iconKey'], string>> = {
  flag_sa: '🇸🇦',
  flag_ae: '🇦🇪',
  flag_ye: '🇾🇪',
  flag_eg: '🇪🇬',
  flag_kw: '🇰🇼',
  flag_qa: '🇶🇦',
  flag_iq: '🇮🇶',
  flag_ma: '🇲🇦',
};

interface GiftIconProps {
  iconKey: VirtualGift['iconKey'];
  className?: string;
  color?: string;
  animated?: boolean;
  gifUrl?: string;
}

export function GiftIcon({
  iconKey,
  className = 'w-5 h-5',
  color,
  animated = false,
  gifUrl,
}: GiftIconProps) {
  if (gifUrl) {
    return (
      <img
        src={gifUrl}
        alt={iconKey}
        className={`${className} object-contain select-none`}
      />
    );
  }
  const animClass = animated
    ? iconKey === 'gem' || iconKey === 'crown' || iconKey === 'castle' || iconKey === 'lion' || iconKey === 'lantern'
      ? 'animate-gift-pulse'
      : 'animate-gift-float'
    : '';
  const merged = `${className} ${animClass}`.trim();
  const style = color ? { color } : undefined;

  const flagEmoji = FLAG_EMOJI_MAP[iconKey];
  if (flagEmoji) {
    return (
      <span
        className={`inline-flex items-center justify-center leading-none select-none text-[1.45rem] ${animClass}`}
        role="img"
        aria-label={iconKey}
      >
        {flagEmoji}
      </span>
    );
  }

  switch (iconKey) {
    case 'rose':
      return <Flower2 className={merged} style={style} />;
    case 'dallah':
      return <Coffee className={merged} style={style} />;
    case 'gem':
      return <Gem className={merged} style={style} />;
    case 'lantern':
      return <Lamp className={merged} style={style} />;
    case 'car':
      return <Car className={merged} style={style} />;
    case 'crown':
      return <Crown className={merged} style={style} />;
    case 'falcon':
      return <Feather className={merged} style={style} />;
    case 'plane':
      return <Plane className={merged} style={style} />;
    case 'castle':
      return <Castle className={merged} style={style} />;
    case 'lion':
      return <Flame className={merged} style={style} />;
    default:
      return <Gem className={merged} style={style} />;
  }
}
