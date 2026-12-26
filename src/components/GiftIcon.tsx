import { Car, Castle, Crown, Flower2, Gem, Plane } from 'lucide-react';
import { VirtualGift } from '../types';

interface GiftIconProps {
  iconKey: VirtualGift['iconKey'];
  className?: string;
  color?: string;
  animated?: boolean;
}

export function GiftIcon({
  iconKey,
  className = 'w-5 h-5',
  color,
  animated = false,
}: GiftIconProps) {
  const animClass = animated
    ? iconKey === 'gem' || iconKey === 'crown' || iconKey === 'castle'
      ? 'animate-gift-pulse'
      : 'animate-gift-float'
    : '';
  const merged = `${className} ${animClass}`.trim();
  const style = color ? { color } : undefined;
  switch (iconKey) {
    case 'rose':
      return <Flower2 className={merged} style={style} />;
    case 'gem':
      return <Gem className={merged} style={style} />;
    case 'car':
      return <Car className={merged} style={style} />;
    case 'crown':
      return <Crown className={merged} style={style} />;
    case 'plane':
      return <Plane className={merged} style={style} />;
    case 'castle':
      return <Castle className={merged} style={style} />;
    default:
      return <Gem className={merged} style={style} />;
  }
}
