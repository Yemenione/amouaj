import { useEffect, useRef, useState } from 'react';
import { Crown, ImagePlus, Lock, Mic, Radio, Swords, X } from 'lucide-react';
import { IMAGES } from '../data/catalog';
import { compressImageFile } from '../lib/imageUpload';
import { RoomCategory, RoomType, VipTier } from '../types';
import { MediaImage } from './MediaImage';

interface GoLiveModalProps {
  open: boolean;
  initialRoomType?: RoomType;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    category: RoomCategory;
    roomType: RoomType;
    isPk: boolean;
    pkOpponentName?: string;
    coverUrl: string;
    isLocked: boolean;
    roomPin?: string;
    minVipTier: VipTier;
  }) => Promise<void>;
}

const COVER_OPTIONS = [
  { label: 'استوديو موسيقى', url: IMAGES.heroLiveStage },
  { label: 'تحدي PK ليلي', url: IMAGES.pkChallenger },
  { label: 'أمسية عود', url: IMAGES.musicHost },
  { label: 'سهرة حوارية', url: IMAGES.talkHost },
  { label: 'مجلس صوتي', url: IMAGES.voiceLounge },
];

type AccessMode = 'public' | 'pin' | 'vip';

export function GoLiveModal({
  open,
  initialRoomType = 'live',
  onClose,
  onSubmit,
}: GoLiveModalProps) {
  const [title, setTitle] = useState('');
  const [roomType, setRoomType] = useState<RoomType>(initialRoomType);
  const [category, setCategory] = useState<RoomCategory>(initialRoomType === 'voice' ? 'voice' : 'pk');
  const [isPk, setIsPk] = useState(initialRoomType !== 'voice');
  const [pkOpponentName, setPkOpponentName] = useState('خالد المنصوري');
  const [coverUrl, setCoverUrl] = useState(initialRoomType === 'voice' ? IMAGES.voiceLounge : IMAGES.heroLiveStage);
  const [accessMode, setAccessMode] = useState<AccessMode>('public');
  const [roomPin, setRoomPin] = useState('');
  const [minVipTier, setMinVipTier] = useState<VipTier>('knight');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setRoomType(initialRoomType);
    setCategory(initialRoomType === 'voice' ? 'voice' : 'pk');
    setIsPk(initialRoomType !== 'voice');
    setCoverUrl(initialRoomType === 'voice' ? IMAGES.voiceLounge : IMAGES.heroLiveStage);
    setAccessMode('public');
    setRoomPin('');
    setMinVipTier('knight');
    setError('');
  }, [open, initialRoomType]);

  if (!open) return null;

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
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
    const trimmed = title.trim();
    if (trimmed.length < 4) {
      setError('يرجى كتابة عنوان واضح للغرفة (4 أحرف على الأقل).');
      return;
    }
    const cleanPin = roomPin.trim();
    if (accessMode === 'pin' && cleanPin.length < 4) {
      setError('يرجى إدخال رمز سري مكون من 4 إلى 8 أرقام أو أحرف.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        title: trimmed.slice(0, 120),
        category: roomType === 'voice' ? 'voice' : category,
        roomType,
        isPk: roomType === 'live' && (isPk || category === 'pk'),
        pkOpponentName: roomType === 'live' && isPk ? pkOpponentName.trim() || 'منافس مباشر' : undefined,
        coverUrl,
        isLocked: accessMode === 'pin',
        roomPin: accessMode === 'pin' ? cleanPin.slice(0, 12) : '',
        minVipTier: accessMode === 'vip' ? minVipTier : 'none',
      });
      setTitle('');
      onClose();
    } catch {
      setError('تعذر بدء الغرفة الآن، يرجى المحاولة مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="go-live-title"
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-[#11131B] border border-white/10 rounded-2xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] sticky top-0 bg-[#11131B] z-10">
          <h2 id="go-live-title" className="text-lg font-bold font-display text-white">
            إنشاء غرفة جديدة
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Room type segmented control */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-300">نوع الغرفة</label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#090A0F] rounded-xl border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setRoomType('live');
                  setCategory('pk');
                }}
                className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  roomType === 'live'
                    ? 'bg-[#171A24] text-white border border-white/10'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Radio className="w-4 h-4 text-[#F43F5E]" />
                <span>غرفة مباشرة / PK (صور)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoomType('voice');
                  setIsPk(false);
                }}
                className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  roomType === 'voice'
                    ? 'bg-[#171A24] text-white border border-white/10'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Mic className="w-4 h-4 text-[#F59E0B]" />
                <span>غرفة صوتية (8 مقاعد)</span>
              </button>
            </div>
          </div>

          {/* Title */}
          <div className="space-y-2">
            <label htmlFor="room-title-input" className="block text-sm font-medium text-slate-300">
              عنوان الغرفة
            </label>
            <input
              id="room-title-input"
              type="text"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                roomType === 'voice'
                  ? 'مثال: سهرة دردشة وشعر مفتوحة للجميع'
                  : 'مثال: تحدي PK المسائي — دعم مباشر'
              }
              className="w-full px-4 py-2.5 rounded-lg bg-[#090A0F] border border-white/10 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#F43F5E]"
            />
          </div>

          {/* Cover Photo Picker + Upload */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-300">صورة الغلاف (صور فقط)</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleUploadCover}
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/35 text-[#FCD34D] text-xs font-semibold hover:bg-[#F59E0B]/25 cursor-pointer disabled:opacity-60"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'جاري الرفع...' : 'رفع صورة من جهازك'}</span>
              </button>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-20 h-14 rounded-xl overflow-hidden border border-white/15 bg-black shrink-0">
                <MediaImage src={coverUrl} alt="معاينة الغلاف" className="w-full h-full object-cover" />
              </div>
              <select
                id="room-cover"
                value={COVER_OPTIONS.some((o) => o.url === coverUrl) ? coverUrl : ''}
                onChange={(e) => {
                  if (e.target.value) setCoverUrl(e.target.value);
                }}
                className="flex-1 px-3 py-2.5 rounded-lg bg-[#090A0F] border border-white/10 text-white text-sm focus:outline-none focus:border-[#F43F5E]"
              >
                {!COVER_OPTIONS.some((o) => o.url === coverUrl) && (
                  <option value="">صورة مرفوعة من جهازك</option>
                )}
                {COVER_OPTIONS.map((opt) => (
                  <option key={opt.url} value={opt.url}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {roomType === 'live' && (
            <>
              <div className="space-y-2">
                <label htmlFor="room-category" className="block text-sm font-medium text-slate-300">
                  التصنيف
                </label>
                <select
                  id="room-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as RoomCategory)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#090A0F] border border-white/10 text-white text-sm focus:outline-none focus:border-[#F43F5E]"
                >
                  <option value="pk">تحدي PK</option>
                  <option value="music">طرب وموسيقى</option>
                  <option value="gaming">ألعاب</option>
                  <option value="talk">حوار وسوالف</option>
                </select>
              </div>

              <div className="p-3.5 rounded-xl bg-[#090A0F] border border-white/[0.06] space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="flex items-center gap-2 text-sm text-white font-medium">
                    <Swords className="w-4 h-4 text-[#F43F5E]" />
                    تفعيل جولة تحدي PK مباشرة
                  </span>
                  <input
                    type="checkbox"
                    checked={isPk}
                    onChange={(e) => setIsPk(e.target.checked)}
                    className="w-4 h-4 accent-[#F43F5E]"
                  />
                </label>
                {isPk && (
                  <input
                    type="text"
                    value={pkOpponentName}
                    maxLength={80}
                    onChange={(e) => setPkOpponentName(e.target.value)}
                    placeholder="اسم المضيف المنافس"
                    className="w-full px-3 py-2 rounded-lg bg-[#11131B] border border-white/10 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#F43F5E]"
                  />
                )}
              </div>
            </>
          )}

          {/* Privacy / Access Gate: Public, PIN Lock, or VIP-only */}
          <div className="p-4 rounded-xl bg-[#090A0F] border border-white/[0.08] space-y-3">
            <label className="block text-sm font-medium text-slate-200">
              خصوصية الدخول إلى الغرفة
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setAccessMode('public')}
                className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                  accessMode === 'public'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#11131B] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                عامة للجميع
              </button>
              <button
                type="button"
                onClick={() => setAccessMode('pin')}
                className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors inline-flex items-center justify-center gap-1 ${
                  accessMode === 'pin'
                    ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#FCD34D]'
                    : 'bg-[#11131B] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>مقفلة برمز</span>
              </button>
              <button
                type="button"
                onClick={() => setAccessMode('vip')}
                className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors inline-flex items-center justify-center gap-1 ${
                  accessMode === 'vip'
                    ? 'bg-[#8B5CF6]/20 border-[#A78BFA] text-[#DDD6FE]'
                    : 'bg-[#11131B] border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span>VIP فقط</span>
              </button>
            </div>

            {accessMode === 'pin' && (
              <div className="space-y-1">
                <input
                  type="text"
                  dir="ltr"
                  maxLength={12}
                  value={roomPin}
                  onChange={(e) => setRoomPin(e.target.value.replace(/\s/g, ''))}
                  placeholder="مثال: 1234"
                  className="w-full px-3 py-2 rounded-lg bg-[#11131B] border border-[#F59E0B]/40 text-white text-sm font-mono tracking-widest placeholder:text-slate-500 focus:outline-none focus:border-[#F59E0B]"
                />
                <p className="text-[11px] text-slate-400">
                  لن يتمكن الأعضاء من دخول الغرفة إلا بعد إدخال الرمز السري.
                </p>
              </div>
            )}

            {accessMode === 'vip' && (
              <div className="space-y-1">
                <select
                  value={minVipTier}
                  onChange={(e) => setMinVipTier(e.target.value as VipTier)}
                  className="w-full px-3 py-2 rounded-lg bg-[#11131B] border border-[#A78BFA]/40 text-white text-sm focus:outline-none focus:border-[#A78BFA]"
                >
                  <option value="knight">فارس موج وما أعلى</option>
                  <option value="prince">أمير موج وما أعلى</option>
                  <option value="king">ملك موج وما أعلى</option>
                  <option value="emperor">إمبراطور موج فقط</option>
                </select>
                <p className="text-[11px] text-slate-400">
                  غرفة خاصة لا يدخلها إلا المشتركون بالمستوى المختار أو أعلى.
                </p>
              </div>
            )}
          </div>

          {error && <p className="text-sm text-[#FB7185]">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[40px] rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingCover}
              className="px-6 py-2.5 min-h-[40px] rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting ? 'جاري الإنشاء...' : 'إطلاق الغرفة'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
