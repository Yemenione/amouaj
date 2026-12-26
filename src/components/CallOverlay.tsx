import { useEffect, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Volume2 } from 'lucide-react';
import { listAudioInputDevices } from '../lib/audioEngine';
import { CallConnectionState, VoiceCallDoc } from '../types';
import { MediaImage } from './MediaImage';

interface CallOverlayProps {
  call: VoiceCallDoc;
  direction: 'incoming' | 'outgoing';
  connectionState: CallConnectionState;
  durationSec: number;
  localLevel: number;
  remoteLevel: number;
  muted: boolean;
  speakerVolume: number;
  selectedDeviceId: string;
  errorText: string;
  onAccept: () => void;
  onReject: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onDeviceChange: (deviceId: string) => void;
}

const STATE_LABEL: Record<CallConnectionState, string> = {
  idle: 'جاري التجهيز',
  ringing: 'جاري الرنين...',
  connecting: 'جاري الربط الصوتي...',
  connected: 'متصل بالصوت المباشر',
  reconnecting: 'جاري إعادة الربط...',
  ended: 'انتهت المكالمة',
};

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallOverlay({
  call,
  direction,
  connectionState,
  durationSec,
  localLevel,
  remoteLevel,
  muted,
  speakerVolume,
  selectedDeviceId,
  errorText,
  onAccept,
  onReject,
  onHangUp,
  onToggleMute,
  onVolumeChange,
  onDeviceChange,
}: CallOverlayProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    void listAudioInputDevices().then(setDevices).catch(() => {});
  }, [connectionState]);

  const peerName = direction === 'outgoing' ? call.calleeName : call.callerName;
  const peerAvatar = direction === 'outgoing' ? call.calleeAvatar : call.callerAvatar;
  const isIncomingRinging = direction === 'incoming' && connectionState === 'ringing';
  const ringScale = 1 + Math.min(remoteLevel, 100) / 360;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`مكالمة صوتية مع ${peerName}`}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#11131B] border border-white/15 p-6 md:p-8 flex flex-col items-center gap-6 shadow-2xl">
        {/* Status line */}
        <div className="text-center space-y-1">
          <p className="text-xs font-medium text-[#F59E0B]">
            {isIncomingRinging ? 'مكالمة صوتية واردة' : STATE_LABEL[connectionState]}
          </p>
          {connectionState === 'connected' && (
            <p className="font-mono tabular-nums text-sm text-emerald-300">
              {formatTimer(durationSec)}
            </p>
          )}
        </div>

        {/* Peer avatar with real remote audio level ring */}
        <div className="relative my-2">
          <span
            aria-hidden="true"
            className={`absolute -inset-3 rounded-full border-2 transition-transform duration-100 ${
              remoteLevel > 8
                ? 'border-emerald-400/90'
                : connectionState === 'ringing'
                  ? 'border-[#F43F5E]/60'
                  : 'border-white/10'
            }`}
            style={{ transform: `scale(${ringScale})` }}
          />
          <div className="w-24 h-24 rounded-full overflow-hidden bg-[#171A24] border border-white/20 flex items-center justify-center">
            {peerAvatar ? (
              <MediaImage
                src={peerAvatar}
                alt={peerName}
                fallbackTitle={peerName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-3xl font-bold text-white">{peerName.slice(0, 1)}</span>
            )}
          </div>
        </div>

        <div className="text-center space-y-1">
          <h2 className="text-xl font-bold font-display text-white">{peerName}</h2>
          {connectionState === 'connected' && (
            <p className="text-xs text-slate-400 tabular-nums">
              مستوى صوت الطرف الآخر: {remoteLevel}%
            </p>
          )}
        </div>

        {errorText && (
          <div className="w-full rounded-xl bg-[#2A1016] border border-[#F43F5E]/40 px-4 py-2.5 text-xs text-[#FDA4AF] text-center">
            {errorText}
          </div>
        )}

        {/* Active call audio controls */}
        {!isIncomingRinging && (
          <div className="w-full space-y-4 pt-2 border-t border-white/[0.08]">
            {/* Local mic level meter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>مستوى الميكروفون لديك</span>
                <span className="font-mono tabular-nums text-[#F59E0B]">{localLevel}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#090A0F] overflow-hidden">
                <div
                  className="h-full bg-[#F59E0B] transition-all duration-75"
                  style={{ width: `${localLevel}%` }}
                />
              </div>
            </div>

            {/* Speaker volume */}
            <div className="flex items-center gap-3">
              <Volume2 className="w-4 h-4 text-sky-400 shrink-0" />
              <input
                type="range"
                min={0}
                max={100}
                value={speakerVolume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="مستوى السماعة"
                className="flex-1 accent-[#F59E0B]"
              />
              <span className="font-mono tabular-nums text-xs text-slate-300 w-9 text-left">
                {speakerVolume}%
              </span>
            </div>

            {/* Mic input selector */}
            {devices.length > 1 && (
              <select
                aria-label="اختيار الميكروفون"
                value={selectedDeviceId}
                onChange={(e) => onDeviceChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0F] border border-white/10 text-xs text-slate-200"
              >
                <option value="">الميكروفون الافتراضي</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `ميكروفون ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Action buttons */}
        {isIncomingRinging ? (
          <div className="flex items-center gap-5 pt-2">
            <button
              type="button"
              onClick={onReject}
              aria-label="رفض المكالمة"
              className="w-16 h-16 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={onAccept}
              aria-label="قبول المكالمة"
              className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-600 text-slate-950 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Phone className="w-6 h-6" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-4 pt-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}
              className={`w-14 h-14 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                muted
                  ? 'bg-white/10 border-white/20 text-white'
                  : 'bg-[#090A0F] border-white/15 text-slate-200 hover:border-[#F59E0B]/60'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onHangUp}
              aria-label="إنهاء المكالمة"
              className="w-16 h-16 rounded-full bg-[#F43F5E] hover:bg-[#E11D48] text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
