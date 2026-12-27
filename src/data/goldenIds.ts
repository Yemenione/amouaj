export interface GoldenIdItem {
  id: string;
  priceCoins: number;
  tier: 'royal' | 'golden';
  label: string;
}

export const GOLDEN_IDS_CATALOG: GoldenIdItem[] = [
  // 4-Digit Royal IDs
  { id: '7777', priceCoins: 12000, tier: 'royal', label: 'ملكي نادر جداً' },
  { id: '9999', priceCoins: 10000, tier: 'royal', label: 'ملكي رباعي' },
  { id: '8888', priceCoins: 9500, tier: 'royal', label: 'ملكي الحظ' },
  { id: '1111', priceCoins: 9000, tier: 'royal', label: 'ملكي موحّد' },
  { id: '5555', priceCoins: 7500, tier: 'royal', label: 'ملكي مميز' },
  { id: '2222', priceCoins: 6500, tier: 'royal', label: 'ملكي أنيق' },
  { id: '1000', priceCoins: 5500, tier: 'royal', label: 'ملكي كلاسيك' },

  // 5-Digit Golden IDs
  { id: '99999', priceCoins: 4200, tier: 'golden', label: 'ذهبي فخم' },
  { id: '77777', priceCoins: 3900, tier: 'golden', label: 'ذهبي الحظ' },
  { id: '12345', priceCoins: 3200, tier: 'golden', label: 'ذهبي متسلسل' },
  { id: '50505', priceCoins: 2400, tier: 'golden', label: 'ذهبي متناظر' },
  { id: '80808', priceCoins: 2200, tier: 'golden', label: 'ذهبي إيقاعي' },
  { id: '10000', priceCoins: 1800, tier: 'golden', label: 'ذهبي بداية' },
];

export function isShortOrGoldenId(numericId?: string): boolean {
  if (!numericId) return false;
  return numericId.length > 0 && numericId.length <= 5;
}
