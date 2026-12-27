import { useEffect, useRef, useState } from 'react';
import { Crown, Hand, ImagePlus, Lock, Mic, Swords, X } from 'lucide-react';
import { IMAGES } from '../data/catalog';
import { compressImageFile } from '../lib/imageUpload';
import { RoomCategory, RoomType, VipTier } from '../types';
import { MediaImage } from './MediaImage';

interface GoLiveModalProps {
  open: boolean;
  isVip?: boolean;
  initialRoomType?: RoomType;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    category: RoomCategory;
    roomType: RoomType;
    isPk: boolean;
    pkOpponentName?: string;
    coverUrl: string;
    notice?: string;
    isLocked: boolean;
    roomPin?: string;
    minVipTier: VipTier;
    allowFreeMic: boolean;
  }) => Promise<void>;
}

const COVER_OPTIONS = [
  { label: 'مجلس صوتي', url: IMAGES.voiceLounge },
  { label: 'استوديو', url: IMAGES.heroLiveStage },
  { label: 'PK ليلي', url: IMAGES.pkChallenger },
  { label: 'أمسية عود', url: IMAGES.musicHost },
  { label: 'سهرة', url: IMAGES.talkHost },
];

type AccessMode = 'public' | 'pin' | 'vip';

export function GoLiveModal({
  open,
  isVip = false,
  onClose,
  onSubmit,
}: GoLiveModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RoomCategory>('voice');
  const [isPk, setIsPk] = useState(false);
  const [pkOpponentName, setPkOpponentName] = useState('');
  const [coverUrl, setCoverUrl] = useState(IMAGES.voiceLounge);
  const [accessMode, setAccessMode] = useState<AccessMode>('public');
  const [roomPin, setRoomPin] = useState('');
  const [minVipTier, setMinVipTier] = useState<VipTier>('knight');
  const [allowFreeMic, setAllowFreeMic] = useState(true);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setCategory('voice');
    setIsPk(false);
    setCoverUrl(IMAGES.voiceLounge);
    setAccessMode('public');
    setRoomPin('');
    setMinVipTier('knight');
    setAllowFreeMic(true);
    setError('');
  }, [open]);

  if (!open) return null;

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isVip) {
      setError('رفع صورة مخصصة للغرفة متاح لمشتركي VIP فقط.');
      return;
    }
    setUploadingCover(true);
    setError('');
    try {
      const dataUrl = await compressImageFile(file, { maxSide: 1080, maxBytes: 220_000 });
      setCoverUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع صورة الغلاف.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = roomPin.trim();
    if (accessMode === 'pin' && cleanPin.length < 4) {
      setError('أدخل رمزاً سرياً من 4 أرقام على الأقل.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim() || 'مجلس صوتي',
        category: isPk ? 'pk' : category,
        roomType: 'voice',
        isPk: isPk || category === 'pk',
        pkOpponentName: isPk ? pkOpponentName.trim() || 'منافس صوتي' : undefined,
        coverUrl,
        notice: '',
        isLocked: accessMode === 'pin',
        roomPin: accessMode === 'pin' ? cleanPin.slice(0, 12) : '',
        minVipTier: accessMode === 'vip' ? minVipTier : 'none',
        allowFreeMic,
      });
      setTitle('');
      onClose();
    } catch {
      setError('تعذر بدء الغرفة الآن، حاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="go-live-title"
        className="w-full sm:max-w-sm bg-[#0F121B] border border-white/[0.1] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#F59E0B] to-[#F43F5E] flex items-center justify-center">
              <Mic className="w-3.5 h-3.5 text-white" />
            </span>
            <h2 id="go-live-title" className="text-sm font-bold font-display text-white">
              فتح غرفة صوتية
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.05] text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          {/* Optional unlimited-length title */}
          <input
            id="room-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="اسم الغرفة (اختياري — يمكنك تركه فارغاً)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090F] border border-white/10 text-white placeholder:text-slate-500 text-xs focus:outline-none focus:border-[#F59E0B]"
          />

          {/* Compact Cover Picker + VIP-Only Upload */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">خلفية الغرفة</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleUploadCover}
              />
              {isVip ? (
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#FCD34D] text-[10px] font-bold hover:bg-[#F59E0B]/25 cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-3 h-3" />
                  <span>{uploadingCover ? 'جاري الرفع...' : 'رفع صورتك'}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.04] border border-white/10 text-slate-400 text-[10px]">
                  <Crown className="w-3 h-3 text-[#F59E0B]" />
                  <span>رفع صورة لـ VIP فقط</span>
                </span>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {COVER_OPTIONS.map((opt) => (
                <button
                  key={opt.url}
                  type="button"
                  onClick={() => setCoverUrl(opt.url)}
                  title={opt.label}
                  className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                    coverUrl === opt.url ? 'border-[#F59E0B] scale-[1.03]' : 'border-white/10 opacity-75 hover:opacity-100'
                  }`}
                >
                  <MediaImage src={opt.url} alt={opt.label} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Mic Mode Quick Toggle (Direct vs Raise Hand) */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#07090F] border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setAllowFreeMic(true)}
              className={`py-2 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center justify-center gap-1 transition-colors ${
                allowFreeMic ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>صعود مباشر</span>
            </button>
            <button
              type="button"
              onClick={() => setAllowFreeMic(false)}
              className={`py-2 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center justify-center gap-1 transition-colors ${
                !allowFreeMic ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span>برفع اليد</span>
            </button>
          </div>

          {/* Compact Access Row + PK toggle */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'public', label: 'عامة' },
                { id: 'pin', label: 'بقفل', icon: Lock },
                { id: 'vip', label: 'VIP', icon: Crown },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAccessMode(m.id)}
                className={`py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer inline-flex items-center justify-center gap-1 ${
                  accessMode === m.id
                    ? 'bg-[#F59E0B]/20 border-[#F59E0B] text-[#FCD34D]'
                    : 'bg-[#07090F] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                {'icon' in m && <m.icon className="w-3 h-3" />}
                <span>{m.label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setIsPk((v) => !v)}
              className={`py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer inline-flex items-center justify-center gap-1 ${
                isPk
                  ? 'bg-[#F43F5E]/25 border-[#F43F5E] text-[#FDA4AF]'
                  : 'bg-[#07090F] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              <Swords className="w-3 h-3" />
              <span>PK</span>
            </button>
          </div>

          {accessMode === 'pin' && (
            <input
              type="text"
              dir="ltr"
              maxLength={12}
              value={roomPin}
              onChange={(e) => setRoomPin(e.target.value.replace(/\s/g, ''))}
              placeholder="الرمز السري (مثال: 1234)"
              className="w-full px-3 py-2 rounded-xl bg-[#07090F] border border-[#F59E0B]/40 text-white text-xs font-mono"
            />
          )}

          {accessMode === 'vip' && (
            <select
              value={minVipTier}
              onChange={(e) => setMinVipTier(e.target.value as VipTier)}
              className="w-full px-3 py-2 rounded-xl bg-[#07090F] border border-[#A78BFA]/40 text-white text-xs"
            >
              <option value="knight">فارس فأعلى</option>
              <option value="prince">أمير فأعلى</option>
              <option value="king">ملك فأعلى</option>
              <option value="emperor">إمبراطور فقط</option>
            </select>
          )}

          {isPk && (
            <input
              type="text"
              value={pkOpponentName}
              onChange={(e) => setPkOpponentName(e.target.value)}
              placeholder="اسم المنافس في PK (اختياري)"
              className="w-full px-3 py-2 rounded-xl bg-[#07090F] border border-[#F43F5E]/40 text-white text-xs"
            />
          )}

          {error && <p className="text-[11px] text-[#FB7185]">{error}</p>}

          <button
            type="submit"
            disabled={submitting || uploadingCover}
            className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] hover:brightness-110 disabled:opacity-60 text-white text-sm font-bold cursor-pointer shadow-lg shadow-[#F43F5E]/20"
          >
            {submitting ? 'جاري الفتح...' : 'ابدأ الغرفة الآن'}
          </button>
        </form>
      </div>
    </div>
  );
}
