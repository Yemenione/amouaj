/**
 * Shared social chat, username handle, mention parsing, and iframe-safe clipboard utilities.
 */

/**
 * Deterministic 6-digit numeric ID linked permanently to a user's UID (100000-999999),
 * or returns their purchased/assigned short Golden/VIP numeric ID when available.
 */
export function getNumericId(uid?: string, overrideNumericId?: string | null): string {
  const cleanOverride = (overrideNumericId || '').trim();
  if (/^\d{4,6}$/.test(cleanOverride)) return cleanOverride;
  const input = (uid || '0').trim();
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash >>> 0) % 900000) + 100000;
  return String(num);
}

/**
 * Calculates a live Room Heat / Flame ("شعلة") score from listeners, speakers, support, likes, and trending boost.
 */
export function calcRoomHeat(room: {
  viewerCount?: number;
  diamondsEarned?: number;
  likesCount?: number;
  trendingUntil?: unknown;
  seats?: Array<{ occupiedByUid?: string }>;
}): number {
  const viewers = Math.max(0, Number(room.viewerCount || 0));
  const diamonds = Math.max(0, Number(room.diamondsEarned || 0));
  const likes = Math.max(0, Number(room.likesCount || 0));
  const speakers = Array.isArray(room.seats)
    ? room.seats.filter((s) => Boolean(s.occupiedByUid)).length
    : 0;
  const trendBonus = getTrendingRemainingMinutes(room.trendingUntil) > 0 ? 5000 : 0;
  return viewers * 120 + speakers * 80 + diamonds * 2 + likes * 10 + trendBonus;
}

export function formatHeatScore(score: number): string {
  if (score >= 1_000_000) return `${(score / 1_000_000).toFixed(1)}M`;
  if (score >= 1_000) return `${(score / 1_000).toFixed(1)}K`;
  return String(Math.max(0, Math.round(score)));
}

/**
 * Returns remaining active trending minutes for a room (0 if not trending / expired).
 */
export function getTrendingRemainingMinutes(trendingUntil: unknown): number {
  if (!trendingUntil) return 0;
  let ms = 0;
  if (typeof trendingUntil === 'string') {
    ms = Date.parse(trendingUntil);
  } else if (typeof trendingUntil === 'number') {
    ms = trendingUntil;
  } else if (typeof trendingUntil === 'object' && trendingUntil !== null && 'toMillis' in trendingUntil) {
    const fn = (trendingUntil as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') ms = fn();
  }
  if (!Number.isFinite(ms) || ms <= Date.now()) return 0;
  return Math.max(1, Math.ceil((ms - Date.now()) / 60_000));
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export function deriveUsername(displayName?: string, uid?: string): string {
  const fromName = normalizeUsername(displayName || '');
  if (fromName.length >= 3) return fromName;
  const suffix = (uid || 'member').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 6) || 'user';
  return `mawj_${suffix}`;
}

export function formatHandle(username?: string, displayName?: string, uid?: string): string {
  const clean = normalizeUsername(username || '');
  if (clean.length >= 2) return `@${clean}`;
  return `@${deriveUsername(displayName, uid)}`;
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@[a-zA-Z0-9_\u0600-\u06FF]{2,30}/g);
  if (!matches) return [];
  const unique = Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
  return unique.slice(0, 10);
}

export interface MentionSegment {
  text: string;
  isMention: boolean;
  handle?: string;
}

export function splitTextByMentions(text: string): MentionSegment[] {
  const regex = /(@[a-zA-Z0-9_\u0600-\u06FF]{2,30})/g;
  const parts = text.split(regex);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => {
      if (part.startsWith('@') && part.length > 2) {
        return { text: part, isMention: true, handle: part.slice(1).toLowerCase() };
      }
      return { text: part, isMention: false };
    });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for iframe permissions restrictions
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export const VIP_RANK: Record<string, number> = {
  none: 0,
  knight: 1,
  prince: 2,
  king: 3,
  emperor: 4,
};

export function meetsVipTier(userTier?: string, minTier?: string): boolean {
  if (!minTier || minTier === 'none') return true;
  return (VIP_RANK[userTier || 'none'] || 0) >= (VIP_RANK[minTier] || 0);
}

export function pairThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function calcGiftEarning(totalCoins: number, rate = 0.2): number {
  const safe = Math.max(0, Math.floor(totalCoins));
  if (safe === 0) return 0;
  return Math.max(1, Math.round(safe * rate));
}

