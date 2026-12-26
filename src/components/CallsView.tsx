import { useMemo, useState } from 'react';
import {
  Clock,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { VIP_LABELS } from '../data/catalog';
import { PresenceEntry, PresenceStatus, UserProfile, VoiceCallDoc } from '../types';
import { MediaImage } from './MediaImage';

interface CallsViewProps {
  userProfile: UserProfile | null;
  onlineUsers: PresenceEntry[];
  callHistory: VoiceCallDoc[];
  myStatus: PresenceStatus;
  onToggleAvailability: () => void;
  onStartCall: (peer: PresenceEntry) => void;
  onRequireAuth: () => void;
  onRefreshHistory: () => void;
  activeCallBusy: boolean;
}

const STATUS_META: Record<PresenceStatus, { label: string; dotClass: string; textClass: string }> = {
  online: { label: 'متاح الآن', dotClass: 'bg-emerald-400', textClass: 'text-emerald-300' },
  in_call: { label: 'في مكالمة', dotClass: 'bg-[#F43F5E]', textClass: 'text-[#FDA4AF]' },
  in_room: { label: 'في غرفة صوتية', dotClass: 'bg-[#F59E0B]', textClass: 'text-[#FCD34D]' },
  busy: { label: 'مشغول', dotClass: 'bg-slate-400', textClass: 'text-slate-400' },
};

const CALL_STATUS_LABEL: Record<VoiceCallDoc['status'], string> = {
  ringing: 'رنين',
  accepted: 'مقبولة',
  rejected: 'مرفوضة',
  ended: 'منتهية',
};

function formatDuration(sec = 0): string {
  if (sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallsView({
  userProfile,
  onlineUsers,
  callHistory,
  myStatus,
  onToggleAvailability,
  onStartCall,
  onRequireAuth,
  onRefreshHistory,
  activeCallBusy,
}: CallsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const availablePeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return onlineUsers
      .filter((u) => u.uid !== userProfile?.uid)
      .filter((u) => !q || u.displayName.toLowerCase().includes(q));
  }, [onlineUsers, userProfile?.uid, searchQuery]);

  if (!userProfile) {
    return (
      <section className="max-w-xl mx-auto py-16 text-center space-y-5">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#11131B] border border-white/10 flex items-center justify-center text-[#F43F5E]">
          <Phone className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold font-display text-white">المكالمات الصوتية المباشرة</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            سجّل الدخول لإجراء واستقبال مكالمات صوتية حقيقية ثنائية الاتجاه بينك وبين المتصلين الآن عبر WebRTC.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-6 py-3 min-h-[44px] rounded-lg bg-[#F43F5E] hover:bg-[#E11D48] text-white text-sm font-semibold cursor-pointer transition-colors"
        >
          تسجيل الدخول لبدء المكالمات
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-8">
      {/* Header & availability toggle */}
      <div className="rounded-3xl bg-gradient-to-l from-[#171A24] via-[#11131B] to-[#0E131D] border border-white/[0.08] p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>صوت مباشر عالي الدقة · WebRTC</span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold font-display text-white">
            المكالمات الصوتية المباشرة
          </h1>
          <p className="text-xs md:text-sm text-slate-400">
            اتصل بأصدقائك والمتصلين الآن بضغطة زر مع تحكم كامل في المايك والسماعة.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleAvailability}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            myStatus === 'busy'
              ? 'bg-black/30 border-white/15 text-slate-300 hover:border-white/30'
              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20 shadow-lg shadow-emerald-500/10'
          }`}
        >
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              myStatus === 'busy' ? 'bg-slate-400' : 'bg-emerald-400 animate-pulse'
            }`}
          />
          <span>{myStatus === 'busy' ? 'حالتك: مشغول' : 'حالتك: متاح للمكالمات'}</span>
        </button>
      </div>

      {/* Quick live counters */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400">متصلون الآن</p>
            <p className="text-2xl font-bold font-display text-emerald-300 tabular-nums mt-0.5">
              {availablePeers.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
        <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400">سجل المكالمات</p>
            <p className="text-2xl font-bold font-display text-[#F59E0B] tabular-nums mt-0.5">
              {callHistory.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/10 text-[#F59E0B] flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Online peers discovery */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Users className="w-4 h-4 text-[#F43F5E]" />
            <span className="font-semibold text-white">المتصلون الآن</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="tabular-nums text-slate-400">{availablePeers.length}</span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المستخدم..."
              className="w-full pr-9 pl-3 py-2 rounded-lg bg-[#11131B] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F43F5E]"
            />
          </div>
        </div>

        {availablePeers.length === 0 ? (
          <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-8 text-center space-y-2">
            <UserCheck className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-white">
              لا يوجد مستخدمون آخرون متصلون في هذه اللحظة
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              لاختبار مكالمة صوتية حقيقية الآن، افتح التطبيق في متصفح آخر أو نافذة تصفح متخفٍّ وسجّل الدخول بحساب ثانٍ ليظهر لك هنا فوراً.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {availablePeers.map((peer) => {
              const meta = STATUS_META[peer.status] || STATUS_META.online;
              const canCall = peer.status === 'online' && !activeCallBusy;
              return (
                <div
                  key={peer.uid}
                  className="rounded-2xl bg-[#11131B] border border-white/[0.08] p-4 flex items-center justify-between gap-3 hover:border-white/20 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative w-12 h-12 rounded-full overflow-hidden bg-[#171A24] border border-white/10 shrink-0 flex items-center justify-center">
                      {peer.photoURL ? (
                        <MediaImage
                          src={peer.photoURL}
                          alt={peer.displayName}
                          fallbackTitle={peer.displayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-base font-bold text-white">
                          {peer.displayName.slice(0, 1)}
                        </span>
                      )}
                      <span
                        className={`absolute bottom-0 left-0 w-3 h-3 rounded-full border-2 border-[#11131B] ${meta.dotClass}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{peer.displayName}</p>
                      <p className={`text-xs ${meta.textClass} truncate`}>
                        {meta.label}
                        {peer.vipTier !== 'none' ? ` · ${VIP_LABELS[peer.vipTier]}` : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canCall}
                    onClick={() => onStartCall(peer)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      canCall
                        ? 'bg-[#F43F5E] hover:bg-[#E11D48] text-white cursor-pointer'
                        : 'bg-white/[0.05] text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>اتصال</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Call history table */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold font-display text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#F59E0B]" />
            <span>سجل المكالمات</span>
          </h2>
          <button
            type="button"
            onClick={onRefreshHistory}
            className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            تحديث السجل
          </button>
        </div>

        <div className="rounded-2xl bg-[#11131B] border border-white/[0.08] overflow-x-auto">
          {callHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              لم تُجرِ أي مكالمات صوتية بعد.
            </div>
          ) : (
            <table className="w-full text-right text-sm min-w-[540px]">
              <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">الاتجاه</th>
                  <th className="py-3 px-4 font-medium">الطرف الآخر</th>
                  <th className="py-3 px-4 font-medium">الحالة</th>
                  <th className="py-3 px-4 font-medium">المدة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {callHistory.map((call) => {
                  const isOutgoing = call.callerId === userProfile.uid;
                  const peerName = isOutgoing ? call.calleeName : call.callerName;
                  const isMissed = call.status === 'rejected';
                  return (
                    <tr key={call.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs ${
                            isMissed
                              ? 'text-[#FDA4AF]'
                              : isOutgoing
                                ? 'text-sky-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {isMissed ? (
                            <PhoneMissed className="w-3.5 h-3.5" />
                          ) : isOutgoing ? (
                            <PhoneOutgoing className="w-3.5 h-3.5" />
                          ) : (
                            <PhoneIncoming className="w-3.5 h-3.5" />
                          )}
                          <span>{isOutgoing ? 'صادرة' : 'واردة'}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-white">{peerName}</td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        {CALL_STATUS_LABEL[call.status]}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-400">
                        {formatDuration(call.durationSec)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
