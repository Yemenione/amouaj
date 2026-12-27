import { useEffect, useState } from 'react';
import {
  Award,
  BadgeCheck,
  Check,
  Copy,
  Crown,
  Diamond,
  Flag,
  Gift,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  Shield,
  ShieldOff,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { db, doc, getDoc } from '../lib/db';
import { VIP_LABELS } from '../data/catalog';
import { calcCharmLevel, calcWealthLevel } from '../lib/audioEngine';
import { copyToClipboard, formatHandle, getNumericId } from '../lib/chatUtils';
import { PROFILE_COVER_PRESETS } from '../lib/royalThemes';
import { AvatarFrameId, PublicProfile, VirtualGift, VipTier } from '../types';
import { FramedAvatar } from './FramedAvatar';
import { GiftIcon } from './GiftIcon';
import { MediaImage } from './MediaImage';

export interface ProfileModalTarget {
  uid: string;
  username?: string;
  displayName: string;
  photoURL?: string;
  vipTier?: VipTier;
  avatarFrame?: AvatarFrameId;
  seatIndex?: number;
  isSeated?: boolean;
  isHostMuted?: boolean;
  isMuted?: boolean;
  isModerator?: boolean;
  isHost?: boolean;
}

export interface RoomModerationActions {
  canModerate: boolean;
  canAssignModerator: boolean;
  isPeerMutedLocally?: boolean;
  onToggleLocalMute?: () => void;
  onForceMute?: (targetUid: string, nextMuted: boolean) => void;
  onRemoveFromSeat?: (targetUid: string) => void;
  onToggleModerator?: (targetUid: string, nextIsMod: boolean) => void;
  onKickBan?: (targetUid: string, targetName: string) => void;
  onSendQuickGift?: (targetName: string) => void;
}

interface PublicProfileModalProps {
  target: ProfileModalTarget;
  myUid?: string;
  giftCatalog: VirtualGift[];
  isFollowing: boolean;
  followLoading?: boolean;
  roomMod?: RoomModerationActions;
  onClose: () => void;
  onToggleFollow: (targetUid: string) => void;
  onDirectCall?: (target: ProfileModalTarget) => void;
  onAddFriend?: (target: PublicProfile) => void;
  onOpenDm?: (target: PublicProfile) => void;
  friendStatus?: 'none' | 'pending_out' | 'pending_in' | 'friend';
  onReportUser?: (targetUid: string, targetName: string) => void;
}

function renderCover(coverUrl?: string) {
  if (!coverUrl || coverUrl.startsWith('preset:')) {
    const preset = PROFILE_COVER_PRESETS.find((p) => p.url === coverUrl) || PROFILE_COVER_PRESETS[0];
    return <div className={`w-full h-full ${preset.previewClass}`} />;
  }
  return <MediaImage src={coverUrl} alt="غلاف الملف" className="w-full h-full object-cover" />;
}

export function PublicProfileModal({
  target,
  myUid,
  giftCatalog,
  isFollowing,
  followLoading = false,
  roomMod,
  onClose,
  onToggleFollow,
  onDirectCall,
  onAddFriend,
  onOpenDm,
  friendStatus = 'none',
  onReportUser,
}: PublicProfileModalProps) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedHandle, setCopiedHandle] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void getDoc(doc(db, 'publicProfiles', target.uid))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          setProfile(snap.data() as PublicProfile);
        } else {
          setProfile(null);
        }
      })
      .catch(() => {
        if (active) setProfile(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [target.uid]);

  const isSelf = myUid === target.uid;
  const displayName = profile?.displayName || target.displayName;
  const photoURL = profile?.photoURL || target.photoURL;
  const vipTier = profile?.vipTier || target.vipTier || 'none';
  const frame = profile?.avatarFrame || target.avatarFrame || 'none';
  const wealth = calcWealthLevel(profile?.spentCoins || 0);
  const charm = calcCharmLevel(profile?.diamonds || 0);
  const followers = profile?.followersCount || 0;
  const following = profile?.followingCount || 0;
  const likes = profile?.likesReceived || 0;
  const receivedMap = profile?.receivedGifts || {};
  const giftEntries = giftCatalog
    .map((g) => ({ gift: g, count: Number(receivedMap[g.id] || 0) }))
    .filter((x) => x.count > 0)
    .slice(0, 6);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`ملف ${displayName}`}
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#0D0F16] border border-[#F59E0B]/25 overflow-hidden shadow-2xl royal-gold-shadow max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 bg-[#0D0F16]">
          <span className="w-10 h-1.5 rounded-full bg-white/15" />
        </div>

        {/* Cover Banner */}
        <div className="relative h-32 md:h-36 overflow-hidden">
          {renderCover(profile?.coverUrl)}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F16] via-black/35 to-black/20" />
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/55 backdrop-blur-sm text-white hover:bg-black/75 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          {onReportUser && !isSelf && (
            <button
              type="button"
              onClick={() => onReportUser(target.uid, displayName)}
              aria-label="إبلاغ عن المستخدم"
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/55 backdrop-blur-sm text-slate-300 hover:text-[#FDA4AF] flex items-center justify-center cursor-pointer"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Profile identity */}
        <div className="px-5 pb-6 -mt-12 relative space-y-5">
          <div className="flex items-end justify-between gap-4">
            <FramedAvatar
              src={photoURL}
              name={displayName}
              frame={frame}
              size="xl"
              showCrown={target.isHost || vipTier === 'emperor' || vipTier === 'king'}
            />

            {!isSelf && (
              <div className="flex items-center gap-2 pb-1">
                <button
                  type="button"
                  disabled={followLoading}
                  onClick={() => onToggleFollow(target.uid)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isFollowing
                      ? 'bg-white/10 text-slate-100 hover:bg-white/15'
                      : 'bg-gradient-to-l from-[#F43F5E] to-[#E11D48] text-white hover:opacity-95'
                  }`}
                >
                  {isFollowing ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                  <span>{isFollowing ? 'متابَع' : 'متابعة'}</span>
                </button>
                {onOpenDm && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDm(
                        profile || {
                          uid: target.uid,
                          displayName,
                          username: target.username,
                          photoURL: photoURL || '',
                          vipTier,
                          avatarFrame: frame,
                          dmPrivacy: 'friends',
                        },
                      );
                    }}
                    aria-label="دردشة خاصة"
                    className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 flex items-center justify-center cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                )}
                {onAddFriend && friendStatus === 'none' && (
                  <button
                    type="button"
                    onClick={() =>
                      onAddFriend(
                        profile || {
                          uid: target.uid,
                          displayName,
                          username: target.username,
                          photoURL: photoURL || '',
                          vipTier,
                          avatarFrame: frame,
                          dmPrivacy: 'friends',
                        },
                      )
                    }
                    aria-label="إضافة صديق"
                    className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/25 flex items-center justify-center cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                )}
                {onDirectCall && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onDirectCall(target);
                    }}
                    aria-label="اتصال صوتي مباشر"
                    className="w-10 h-10 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D] hover:bg-[#F59E0B]/25 flex items-center justify-center cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold font-display text-white inline-flex items-center gap-1.5">
                <span>{displayName}</span>
                {profile?.isVerified && (
                  <BadgeCheck className="w-5 h-5 text-sky-400 shrink-0" aria-label="حساب موثق" />
                )}
              </h2>
              {target.isHost && (
                <span className="text-xs font-semibold text-[#FCD34D]">· مضيف الغرفة</span>
              )}
              {!target.isHost && target.isModerator && (
                <span className="text-xs font-semibold text-sky-300">· مشرف</span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const handle = formatHandle(profile?.username || target.username, displayName, target.uid);
                  void copyToClipboard(handle).then((ok) => {
                    if (ok) {
                      setCopiedHandle(true);
                      window.setTimeout(() => setCopiedHandle(false), 1800);
                    }
                  });
                }}
                dir="ltr"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-mono text-sky-300 cursor-pointer transition-colors"
              >
                <span>{formatHandle(profile?.username || target.username, displayName, target.uid)}</span>
                {copiedHandle ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3 text-slate-400" />
                )}
              </button>
              <button
                type="button"
                dir="ltr"
                onClick={() => void copyToClipboard(getNumericId(target.uid, profile?.numericId))}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums cursor-pointer transition-colors ${
                  getNumericId(target.uid, profile?.numericId).length <= 5
                    ? 'bg-gradient-to-l from-amber-500/30 to-rose-500/25 border border-amber-300/60 text-[#FDE047]'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-[#FDE68A]'
                }`}
                title="انسخ رقم ID العضو"
              >
                ID: {getNumericId(target.uid, profile?.numericId)}
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400">
              <span className="text-[#F59E0B] font-medium inline-flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" />
                {VIP_LABELS[vipTier]}
              </span>
              <span aria-hidden="true">·</span>
              <span>الثراء Lv.{wealth.level}</span>
              <span aria-hidden="true">·</span>
              <span>الجاذبية Lv.{charm.level}</span>
              {profile?.country && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {profile.country}
                  </span>
                </>
              )}
            </div>

            <p className="text-sm text-slate-300 leading-relaxed pt-1">
              {loading
                ? 'جاري تحميل بيانات الملف الشخصي...'
                : profile?.bio || 'عضو في مجتمع موج لايف.'}
            </p>
          </div>

          {/* Unboxed Social Counters */}
          <div className="grid grid-cols-3 py-3 border-y border-white/[0.08] text-center">
            <div>
              <p className="text-lg font-bold font-display text-white tabular-nums">
                {followers.toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-400">متابعون</p>
            </div>
            <div className="border-x border-white/[0.08]">
              <p className="text-lg font-bold font-display text-white tabular-nums">
                {following.toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-400">يتابع</p>
            </div>
            <div>
              <p className="text-lg font-bold font-display text-[#F59E0B] tabular-nums">
                {likes.toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-400">إعجابات</p>
            </div>
          </div>

          {/* Compact XP Bars */}
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-[#F59E0B]" />
                  الثراء
                </span>
                <span className="font-mono tabular-nums text-[#FCD34D]">Lv.{wealth.level}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                <div className="h-full bg-[#F59E0B]" style={{ width: `${wealth.progressPct}%` }} />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <Diamond className="w-3.5 h-3.5 text-sky-400" />
                  الجاذبية
                </span>
                <span className="font-mono tabular-nums text-sky-300">Lv.{charm.level}</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                <div className="h-full bg-sky-400" style={{ width: `${charm.progressPct}%` }} />
              </div>
            </div>
          </div>

          {/* Gift Wall Preview */}
          {giftEntries.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-300">معرض الهدايا المستلمة</h3>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {giftEntries.map(({ gift, count }) => (
                  <div
                    key={gift.id}
                    className="flex flex-col items-center gap-1 p-2 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                  >
                    <GiftIcon iconKey={gift.iconKey} className="w-5 h-5" color={gift.accent} />
                    <span className="text-[11px] font-mono tabular-nums text-[#FCD34D]">×{count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick in-room member actions */}
          {roomMod && !isSelf && (
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <div className="grid grid-cols-2 gap-2">
                {roomMod.onSendQuickGift && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      roomMod.onSendQuickGift?.(displayName);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-[#F43F5E]/15 border border-[#F43F5E]/35 text-[#FDA4AF] text-xs font-semibold hover:bg-[#F43F5E]/25 cursor-pointer"
                  >
                    <Gift className="w-4 h-4" />
                    <span>إرسال هدية</span>
                  </button>
                )}
                {roomMod.onToggleLocalMute && target.isSeated && (
                  <button
                    type="button"
                    onClick={roomMod.onToggleLocalMute}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-white/[0.05] border border-white/10 text-slate-200 text-xs font-medium hover:bg-white/10 cursor-pointer"
                  >
                    {roomMod.isPeerMutedLocally ? (
                      <>
                        <Volume2 className="w-4 h-4 text-emerald-400" />
                        <span>تشغيل صوته عندي</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-4 h-4 text-slate-400" />
                        <span>كتم صوته عندي</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Host & Moderator Management Controls */}
              {roomMod.canModerate && !target.isHost && (
                <div className="space-y-2 pt-2 border-t border-[#F59E0B]/15">
                  <p className="text-[11px] font-semibold text-[#F59E0B]">
                    إدارة العضو داخل الغرفة
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {target.isSeated && roomMod.onForceMute && (
                      <button
                        type="button"
                        onClick={() => {
                          roomMod.onForceMute?.(target.uid, !target.isHostMuted);
                          onClose();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#FCD34D] text-xs font-semibold hover:bg-[#F59E0B]/25 cursor-pointer"
                      >
                        {target.isHostMuted ? (
                          <>
                            <Mic className="w-4 h-4" />
                            <span>فك الكتم الإجباري</span>
                          </>
                        ) : (
                          <>
                            <MicOff className="w-4 h-4" />
                            <span>كتم المايك إجبارياً</span>
                          </>
                        )}
                      </button>
                    )}

                    {target.isSeated && roomMod.onRemoveFromSeat && (
                      <button
                        type="button"
                        onClick={() => {
                          roomMod.onRemoveFromSeat?.(target.uid);
                          onClose();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-white/[0.06] border border-white/15 text-slate-100 text-xs font-semibold hover:bg-white/10 cursor-pointer"
                      >
                        <UserMinus className="w-4 h-4" />
                        <span>إنزال من المقعد</span>
                      </button>
                    )}

                    {roomMod.canAssignModerator && roomMod.onToggleModerator && (
                      <button
                        type="button"
                        onClick={() => {
                          roomMod.onToggleModerator?.(target.uid, !target.isModerator);
                          onClose();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 text-xs font-semibold hover:bg-sky-500/25 cursor-pointer"
                      >
                        {target.isModerator ? (
                          <>
                            <ShieldOff className="w-4 h-4" />
                            <span>إزالة الإشراف</span>
                          </>
                        ) : (
                          <>
                            <Shield className="w-4 h-4" />
                            <span>تعيين مشرف</span>
                          </>
                        )}
                      </button>
                    )}

                    {roomMod.onKickBan && (
                      <button
                        type="button"
                        onClick={() => {
                          roomMod.onKickBan?.(target.uid, displayName);
                          onClose();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[42px] rounded-xl bg-[#2A1016] border border-[#F43F5E]/50 text-[#FDA4AF] text-xs font-semibold hover:bg-[#3A141D] cursor-pointer"
                      >
                        <UserX className="w-4 h-4" />
                        <span>طرد وحظر</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
