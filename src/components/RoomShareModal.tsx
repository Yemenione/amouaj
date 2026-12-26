import { useState } from 'react';
import { Check, Copy, ExternalLink, Mic, Radio, Send, Share2, Sparkles, Users, X } from 'lucide-react';
import { LiveRoom } from '../types';
import { copyToClipboard } from '../lib/chatUtils';
import { MediaImage } from './MediaImage';

export interface ShareFriendOption {
  uid: string;
  displayName: string;
  photoURL?: string;
}

interface RoomShareModalProps {
  room: LiveRoom;
  open: boolean;
  onClose: () => void;
  friends?: ShareFriendOption[];
  onShareToFriend?: (friend: ShareFriendOption) => Promise<void>;
  onShareToMoments?: () => Promise<void>;
}

export function RoomShareModal({
  room,
  open,
  onClose,
  friends = [],
  onShareToFriend,
  onShareToMoments,
}: RoomShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [sentFriendIds, setSentFriendIds] = useState<Set<string>>(() => new Set());
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [momentShared, setMomentShared] = useState(false);
  const [momentBusy, setMomentBusy] = useState(false);

  if (!open) return null;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.maoouj.space';
  const shareUrl = `${origin}/r/${encodeURIComponent(room.id)}`;
  const shareText = `🎙️ انضم الآن إلى غرفة "${room.title}" بضيافة ${room.hostName} على موج لايف!`;
  const encUrl = encodeURIComponent(shareUrl);
  const encText = encodeURIComponent(shareText);

  const handleCopy = async () => {
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleSendFriend = async (friend: ShareFriendOption) => {
    if (!onShareToFriend || sentFriendIds.has(friend.uid) || sendingId) return;
    setSendingId(friend.uid);
    try {
      await onShareToFriend(friend);
      setSentFriendIds((prev) => new Set(prev).add(friend.uid));
    } finally {
      setSendingId(null);
    }
  };

  const handleShareMoment = async () => {
    if (!onShareToMoments || momentShared || momentBusy) return;
    setMomentBusy(true);
    try {
      await onShareToMoments();
      setMomentShared(true);
    } finally {
      setMomentBusy(false);
    }
  };

  const handleNativeShare = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator
        .share({
          title: `مباشر: ${room.title} | موج لايف`,
          text: shareText,
          url: shareUrl,
        })
        .catch(() => {});
    } else {
      void handleCopy();
    }
  };

  const channels = [
    {
      id: 'whatsapp',
      label: 'واتساب',
      href: `https://wa.me/?text=${encText}%20${encUrl}`,
      cls: 'bg-[#25D366]/18 border-[#25D366]/40 text-[#4ADE80] hover:bg-[#25D366]/28',
    },
    {
      id: 'telegram',
      label: 'تيليجرام',
      href: `https://t.me/share/url?url=${encUrl}&text=${encText}`,
      cls: 'bg-[#229ED9]/18 border-[#229ED9]/40 text-[#7DD3FC] hover:bg-[#229ED9]/28',
    },
    {
      id: 'x',
      label: 'X / تويتر',
      href: `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`,
      cls: 'bg-white/[0.08] border-white/25 text-white hover:bg-white/[0.15]',
    },
    {
      id: 'facebook',
      label: 'فيسبوك',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`,
      cls: 'bg-[#1877F2]/18 border-[#1877F2]/40 text-[#93C5FD] hover:bg-[#1877F2]/28',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#11131B] border border-white/[0.12] p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#F59E0B] to-[#F43F5E] flex items-center justify-center">
              <Share2 className="w-4 h-4 text-white" />
            </span>
            <div>
              <h3 className="text-base font-bold font-display text-white">مشاركة الغرفة</h3>
              <p className="text-[11px] text-slate-400">للأصدقاء داخل التطبيق، اللحظات، أو الشبكات</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Social Link Preview Card */}
        <div className="rounded-2xl overflow-hidden bg-[#090A0F] border border-white/[0.1]">
          <div className="relative h-28 bg-black">
            <MediaImage
              src={room.coverUrl}
              alt={room.title}
              fallbackTitle={room.hostName}
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090A0F] via-[#090A0F]/40 to-transparent" />
            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F43F5E] text-white text-[10px] font-bold">
              <Radio className="w-3 h-3 animate-pulse" />
              مباشر
            </span>
            <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-semibold tabular-nums">
              <Users className="w-3 h-3" />
              {room.viewerCount.toLocaleString('en-US')}
            </span>
          </div>
          <div className="p-3 space-y-0.5">
            <p className="text-sm font-bold text-white line-clamp-1">{room.title}</p>
            <p className="text-[11px] text-slate-400 inline-flex items-center gap-1">
              <Mic className="w-3 h-3 text-[#F59E0B]" />
              <span>بضيافة {room.hostName}</span>
            </p>
          </div>
        </div>

        {/* In-App Share: Publish to Moments */}
        {onShareToMoments && (
          <button
            type="button"
            disabled={momentShared || momentBusy}
            onClick={() => void handleShareMoment()}
            className={`w-full py-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              momentShared
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                : 'bg-[#F59E0B]/18 border-[#F59E0B]/45 hover:bg-[#F59E0B]/28 text-[#FDE68A]'
            }`}
          >
            {momentShared ? (
              <>
                <Check className="w-4 h-4" />
                <span>تم نشر دعوة الغرفة في اللحظات ✓</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{momentBusy ? 'جاري النشر...' : 'نشر الغرفة في «اللحظات» (تظهر مباشرة)'}</span>
              </>
            )}
          </button>
        )}

        {/* In-App Share: Send Direct to Added Friends */}
        {onShareToFriend && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>إرسال دعوة للأصدقاء المضافين</span>
            </p>
            {friends.length === 0 ? (
              <p className="text-[11px] text-slate-400 bg-black/30 rounded-xl p-3 text-center">
                أضف أصدقاء من تبويب الدردشة لتتمكن من دعوتهم بضغطة واحدة.
              </p>
            ) : (
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {friends.map((f) => {
                  const sent = sentFriendIds.has(f.uid);
                  const busy = sendingId === f.uid;
                  return (
                    <button
                      key={f.uid}
                      type="button"
                      disabled={sent || busy}
                      onClick={() => void handleSendFriend(f)}
                      className="flex flex-col items-center gap-1 shrink-0 w-16 cursor-pointer disabled:cursor-default group"
                    >
                      <div className="relative w-11 h-11 rounded-full overflow-hidden border border-white/15 bg-[#171A24] group-hover:border-[#F59E0B]">
                        <MediaImage
                          src={f.photoURL}
                          alt={f.displayName}
                          fallbackTitle={f.displayName}
                          className="w-full h-full object-cover"
                        />
                        {sent && (
                          <div className="absolute inset-0 bg-emerald-500/80 flex items-center justify-center">
                            <Check className="w-5 h-5 text-white" />
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-200 truncate w-full text-center">
                        {sent ? 'أُرسلت' : busy ? '...' : f.displayName}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Copyable URL Box */}
        <div className="flex items-center gap-2 p-1.5 pr-3 rounded-xl bg-[#090A0F] border border-white/10">
          <span className="flex-1 text-xs font-mono text-slate-300 truncate" dir="ltr">
            {shareUrl}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
              copied
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-[#F59E0B] hover:brightness-110 text-slate-950'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
          </button>
        </div>

        {/* 1-Tap Social Channels */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {channels.map((ch) => (
            <a
              key={ch.id}
              href={ch.href}
              target="_blank"
              rel="noopener noreferrer"
              className={`py-2 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition-colors ${ch.cls}`}
            >
              <span>{ch.label}</span>
              <ExternalLink className="w-3 h-3 opacity-70" />
            </a>
          ))}
        </div>

        {/* Native Device Share Sheet */}
        <button
          type="button"
          onClick={handleNativeShare}
          className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] hover:brightness-110 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          <span>مشاركة عبر تطبيقات الجهاز (تيك توك، سناب...)</span>
        </button>
      </div>
    </div>
  );
}
