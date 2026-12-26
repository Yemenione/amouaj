import { Car, Castle, Crown, Flower2, Gem, Plane } from 'lucide-react';
import { VirtualGift } from '../types';

interface GiftIconProps {
  iconKey: VirtualGift['iconKey'];
  className?: string;
  color?: string;
}

export function GiftIcon({ iconKey, className = 'w-5 h-5', color }: GiftIconProps) {
  const style = color ? { color } : undefined;
  switch (iconKey) {
    case 'rose':
      return <Flower2 className={className} style={style} />;
    case 'gem':
      return <Gem className={className} style={style} />;
    case 'car':
      return <Car className={className} style={style} />;
    case 'crown':
      return <Crown className={className} style={style} />;
    case 'plane':
      return <Plane className={className} style={style} />;
    case 'castle':
      return <Castle className={className} style={style} />;
    default:
      return <Gem className={className} style={style} />;
  }
}
