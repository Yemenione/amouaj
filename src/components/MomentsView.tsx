import { useEffect, useRef, useState } from 'react';
import {
  Gift,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  MessageCircle,
  Plus,
  Radio,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  db,
  doc,
  handleFirestoreError,
  limit,
  onSnapshot,
  orderBy,
  query,
  safeId,
  serverTimestamp,
  setDoc,
} from '../lib/db';
import { IMAGES } from '../data/catalog';
import { compressImageFile } from '../lib/imageUpload';
import { LiveRoom, MomentComment, MomentItem, OperationType, UserProfile } from '../types';
import { MediaImage } from './MediaImage';

interface MomentsViewProps {
  moments: MomentItem[];
  liveRooms?: LiveRoom[];
  onEnterRoom?: (room: LiveRoom) => void;
  userProfile: UserProfile | null;
  onRequireAuth: () => void;
  onLikeMoment: (moment: MomentItem) => Promise<void>;
  onGiftMoment: (moment: MomentItem) => Promise<void>;
  onCreateMoment: (payload: { caption: string; category: string; mediaUrl: string }) => Promise<void>;
  onDeleteMoment?: (moment: MomentItem) => Promise<void>;
  autoOpenCreateTick?: number;
}

const MOMENT_MEDIA = [
  { label: 'أجواء المدينة ليلاً', url: IMAGES.momentCity },
  { label: 'أمسية عود وطرب', url: IMAGES.musicHost },
  { label: 'لقطة بودكاست', url: IMAGES.talkHost },
  { label: 'لحظة تحدي PK', url: IMAGES.pkChallenger },
];

export function MomentsView({
  moments,
  liveRooms = [],
  onEnterRoom,
  userProfile,
  onRequireAuth,
  onLikeMoment,
  onGiftMoment,
  onCreateMoment,
  onDeleteMoment,
  autoOpenCreateTick = 0,
}: MomentsViewProps) {
  const [selectedMoment, setSelectedMoment] = useState<MomentItem | null>(null);
  const [comments, setComments] = useState<MomentComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('يوميات');
  const [mediaUrl, setMediaUrl] = useState(IMAGES.momentCity);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (autoOpenCreateTick > 0) {
      if (!userProfile) {
        onRequireAuth();
      } else {
        setCreateOpen(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenCreateTick]);

  useEffect(() => {
    if (!selectedMoment) {
      setComments([]);
      return undefined;
    }
    if (selectedMoment.isDemo) {
      setComments([
        {
          id: 'mc-1',
          momentId: selectedMoment.id,
          authorId: 'demo-u1',
          authorName: 'يزيد الشمري',
          text: 'صورة جميلة جداً وإضاءة رائعة، بانتظار غرفتك القادمة!',
        },
        {
          id: 'mc-2',
          momentId: selectedMoment.id,
          authorId: 'demo-u2',
          authorName: 'ريم المطيري',
          text: 'بالتوفيق دائماً في جولات الـ PK.',
        },
      ]);
      return undefined;
    }

    const path = `moments/${selectedMoment.id}/comments`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MomentComment));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      },
    );
    return unsub;
  }, [selectedMoment]);

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageFile(file, { maxSide: 1080, maxBytes: 220_000 });
      setMediaUrl(dataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'تعذر رفع الصورة. يسمح بالصور فقط.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMoment) return;
    const text = commentText.trim();
    if (!text) return;
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    setCommentText('');
    const commentId = safeId('cmt');
    const newComment: MomentComment = {
      id: commentId,
      momentId: selectedMoment.id,
      authorId: userProfile.uid,
      authorName: userProfile.displayName,
      text: text.slice(0, 240),
    };
    if (selectedMoment.isDemo) {
      setComments((prev) => [...prev, newComment]);
      return;
    }
    const path = `moments/${selectedMoment.id}/comments`;
    try {
      await setDoc(doc(db, path, commentId), {
        ...newComment,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() || uploadingPhoto) return;
    setSubmitting(true);
    try {
      await onCreateMoment({ caption: caption.trim().slice(0, 280), category, mediaUrl });
      setCaption('');
      setMediaUrl(IMAGES.momentCity);
      setUploadError('');
      setCreateOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-5 md:space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div className="space-y-0.5">
          <h1 className="text-xl md:text-2xl font-extrabold font-display text-white balance-text">
            اللحظات
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            شارك لحظاتك ودعوات الغرف الصوتية المباشرة مع مجتمع موج لايف.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!userProfile) {
              onRequireAuth();
              return;
            }
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#F43F5E] hover:brightness-110 text-white text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-md shadow-[#F43F5E]/20"
        >
          <Plus className="w-4 h-4" />
          <span>نشر لحظة جديدة</span>
        </button>
      </div>

      {moments.length === 0 ? (
        <div className="rounded-2xl bg-[#0F121B] border border-white/[0.07] p-12 text-center space-y-2">
          <ImageIcon className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-white">لا توجد لحظات منشورة بعد</p>
          <p className="text-xs text-slate-400">كن أول من يشارك لحظة مع مجتمع موج لايف.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
          {moments.map((moment) => {
            const isMine = Boolean(userProfile && moment.authorId === userProfile.uid && !moment.isDemo);
            const roomMatch = (moment.caption || '').match(/(?:\/r\/|[?&]room=)([a-zA-Z0-9_-]+)/);
            const linkedLiveRoom = roomMatch
              ? liveRooms.find((r) => r.id === roomMatch[1] && r.isLive)
              : undefined;
            return (
              <article
                key={moment.id}
                className={`flex flex-col rounded-2xl overflow-hidden bg-[#11131B] border ${
                  linkedLiveRoom ? 'border-[#F43F5E]/55 shadow-[0_0_24px_rgba(244,63,94,0.2)]' : 'border-white/[0.08]'
                }`}
              >
                <div className="relative aspect-[3/4] overflow-hidden bg-black group">
                  <button
                    type="button"
                    onClick={() =>
                      linkedLiveRoom && onEnterRoom
                        ? onEnterRoom(linkedLiveRoom)
                        : setSelectedMoment(moment)
                    }
                    aria-label={`عرض لحظة ${moment.authorName}`}
                    className="block w-full h-full cursor-pointer"
                  >
                    <MediaImage
                      src={moment.mediaUrl}
                      alt={moment.caption}
                      fallbackTitle={moment.authorName}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                  {linkedLiveRoom && (
                    <button
                      type="button"
                      onClick={() => onEnterRoom?.(linkedLiveRoom)}
                      className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F43F5E] text-white text-[10px] font-extrabold shadow-lg cursor-pointer"
                    >
                      <Radio className="w-3 h-3 animate-pulse" />
                      <span>بث مباشر الآن · ادخل</span>
                    </button>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent pointer-events-none" />
                  {isMine && onDeleteMoment && (
                    <button
                      type="button"
                      onClick={() => void onDeleteMoment(moment)}
                      aria-label="حذف الصورة"
                      className="absolute top-3 left-3 w-8 h-8 rounded-full bg-black/65 hover:bg-[#F43F5E] text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <div className="absolute bottom-3 inset-x-3 text-right pointer-events-none">
                    <div className="flex items-center gap-1.5 text-xs text-slate-200">
                      <span className="font-semibold text-white">{moment.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{moment.category}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 flex flex-col flex-1 justify-between gap-4">
                  <p className="text-sm text-slate-200 leading-relaxed line-clamp-3">
                    {moment.caption}
                  </p>
                  <div className="flex items-center justify-between pt-3 border-t border-white/[0.06] text-xs text-slate-300">
                    <button
                      type="button"
                      onClick={() => onLikeMoment(moment)}
                      className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums min-h-[36px] ${
                        userProfile && (moment.likedByUids || []).includes(userProfile.uid)
                          ? 'text-[#F43F5E] font-bold'
                          : 'hover:text-[#F43F5E]'
                      }`}
                    >
                      <Heart
                        className={`w-4 h-4 text-[#F43F5E] ${
                          userProfile && (moment.likedByUids || []).includes(userProfile.uid)
                            ? 'fill-[#F43F5E]'
                            : ''
                        }`}
                      />
                      <span>{moment.likesCount.toLocaleString('en-US')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMoment(moment)}
                      className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer tabular-nums min-h-[36px]"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{moment.commentsCount.toLocaleString('en-US')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onGiftMoment(moment)}
                      className="inline-flex items-center gap-1.5 hover:text-[#F59E0B] transition-colors cursor-pointer tabular-nums min-h-[36px]"
                    >
                      <Gift className="w-4 h-4 text-[#F59E0B]" />
                      <span>{moment.giftsCount.toLocaleString('en-US')}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Photo Lightbox & Comments Modal */}
      {selectedMoment && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedMoment(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[90vh] bg-[#11131B] border border-white/10 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2"
          >
            <div className="relative bg-black min-h-[260px] flex items-center justify-center">
              <MediaImage
                src={selectedMoment.mediaUrl}
                alt={selectedMoment.caption}
                className="w-full h-full max-h-[75vh] object-contain"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 text-right space-y-1">
                <p className="text-sm font-bold text-white">{selectedMoment.authorName}</p>
                <p className="text-xs text-slate-200 leading-relaxed">{selectedMoment.caption}</p>
              </div>
            </div>
            <div className="flex flex-col max-h-[420px] md:max-h-[90vh]">
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">التعليقات</h2>
                <div className="flex items-center gap-2">
                  {userProfile &&
                    selectedMoment.authorId === userProfile.uid &&
                    !selectedMoment.isDemo &&
                    onDeleteMoment && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = selectedMoment;
                          setSelectedMoment(null);
                          void onDeleteMoment(target);
                        }}
                        aria-label="حذف الصورة"
                        className="p-1.5 text-[#FDA4AF] hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => setSelectedMoment(null)}
                    aria-label="إغلاق"
                    className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {comments.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">
                    لا توجد تعليقات بعد. كن أول من يشارك برأيه.
                  </p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="space-y-0.5 pb-3 border-b border-white/[0.05]">
                      <p className="text-xs font-semibold text-slate-200">{c.authorName}</p>
                      <p className="text-sm text-slate-300 leading-relaxed">{c.text}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleAddComment} className="p-3 border-t border-white/[0.08] flex gap-2">
                <input
                  type="text"
                  maxLength={240}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="أضف تعليقاً..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#090A0F] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F43F5E]"
                />
                <button
                  type="submit"
                  aria-label="إرسال تعليق"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#F43F5E] text-white cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Upload Photo Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#11131B] border border-white/10 rounded-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <h2 className="text-base font-bold font-display text-white">رفع صورة جديدة</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="إغلاق"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePublish} className="p-5 space-y-4">
              {/* Real Image Upload Zone */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={handlePhotoFile}
                />
                <div className="relative h-48 rounded-xl overflow-hidden bg-[#090A0F] border border-dashed border-[#F59E0B]/40">
                  <MediaImage
                    src={mediaUrl}
                    alt="معاينة الصورة"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>{uploadingPhoto ? 'جاري تجهيز الصورة...' : 'اختر صورة من جهازك'}</span>
                    </button>
                    <span className="text-[11px] text-white/85">
                      صور فقط (JPG / PNG / WebP / GIF) — تُضغط تلقائياً
                    </span>
                  </div>
                </div>
                {uploadError && <p className="text-xs text-[#FB7185]">{uploadError}</p>}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="moment-caption" className="text-sm text-slate-300 block">
                  وصف الصورة
                </label>
                <textarea
                  id="moment-caption"
                  rows={3}
                  maxLength={280}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="شارك جمهورك لحظة أو صورة من يومك..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#090A0F] border border-white/10 text-white text-sm placeholder:text-slate-500 focus:outline-none focus:border-[#F43F5E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="moment-category" className="text-sm text-slate-300 block">
                    التصنيف
                  </label>
                  <select
                    id="moment-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/10 text-white text-sm"
                  >
                    <option value="يوميات">يوميات</option>
                    <option value="موسيقى">موسيقى</option>
                    <option value="تحدي PK">تحدي PK</option>
                    <option value="حوار">حوار</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="moment-cover" className="text-sm text-slate-300 block">
                    أو اختر خلفية جاهزة
                  </label>
                  <select
                    id="moment-cover"
                    value={MOMENT_MEDIA.some((m) => m.url === mediaUrl) ? mediaUrl : ''}
                    onChange={(e) => {
                      if (e.target.value) setMediaUrl(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/10 text-white text-sm"
                  >
                    {!MOMENT_MEDIA.some((m) => m.url === mediaUrl) && (
                      <option value="">صورتك المرفوعة</option>
                    )}
                    {MOMENT_MEDIA.map((m) => (
                      <option key={m.url} value={m.url}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm text-slate-300 hover:text-white cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingPhoto || !caption.trim()}
                  className="px-5 py-2 rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'جاري النشر...' : 'نشر الصورة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
