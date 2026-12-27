import { useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { PROFILE_COVER_PRESETS } from '../lib/royalThemes';
import { LiveRoom } from '../types';
import { MediaImage } from './MediaImage';

interface DraggableMiniRoomProps {
  room: LiveRoom;
  coverUrl: string;
  onExpand: () => void;
  onClose: () => void;
}

export function DraggableMiniRoom({
  room,
  coverUrl,
  onExpand,
  onClose,
}: DraggableMiniRoomProps) {
  const pillRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    active: boolean;
  }>({ startX: 0, startY: 0, originX: 0, originY: 0, moved: false, active: false });

  // Initial position: bottom-left clear of the bottom dock
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 12, y: 500 };
    return {
      x: 12,
      y: Math.max(76, window.innerHeight - 150),
    };
  });

  const clampPos = (x: number, y: number) => {
    const el = pillRef.current;
    const w = el?.offsetWidth || 230;
    const h = el?.offsetHeight || 50;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(64, window.innerHeight - h - 76);
    return {
      x: Math.min(maxX, Math.max(8, x)),
      y: Math.min(maxY, Math.max(64, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore drag when pressing explicit action buttons inside the pill
    if ((e.target as HTMLElement).closest('button[data-mini-action]')) return;
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
      active: true,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      dragState.current.moved = true;
    }
    setPos(clampPos(dragState.current.originX + dx, dragState.current.originY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    const wasTap = !dragState.current.moved;
    dragState.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (wasTap) {
      onExpand();
    }
  };

  const preset = coverUrl.startsWith('preset:')
    ? PROFILE_COVER_PRESETS.find((p) => p.url === coverUrl)
    : null;

  return (
    <div
      ref={pillRef}
      dir="rtl"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{ left: pos.x, top: pos.y, touchAction: 'none' }}
      className="fixed z-[85] w-[228px] h-12 rounded-full bg-[#0F121B]/95 backdrop-blur-xl border border-[#F59E0B]/50 shadow-[0_10px_30px_rgba(0,0,0,0.6),0_0_18px_rgba(245,158,11,0.22)] px-1.5 flex items-center gap-2 cursor-grab active:cursor-grabbing select-none"
      role="region"
      aria-label="الغرفة الصوتية المصغرة — اسحب للتحريك أو اضغط للعودة"
    >
      {/* Spinning / Pulsing Host Avatar */}
      <div className="relative shrink-0 pointer-events-none">
        <div className="w-9 h-9 rounded-full overflow-hidden bg-black border-2 border-[#F59E0B]/70">
          {preset ? (
            <div className={`w-full h-full ${preset.previewClass}`} />
          ) : (
            <MediaImage
              src={coverUrl}
              alt={room.title}
              fallbackTitle={room.hostName}
              className="w-full h-full object-cover"
            />
          )}
        </div>
        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0F121B] animate-pulse absolute -bottom-0.5 -left-0.5" />
      </div>

      {/* Room Title + Equalizer Bars */}
      <div className="min-w-0 flex-1 leading-tight pointer-events-none">
        <p className="text-[11px] font-bold text-white truncate">{room.title}</p>
        <div className="flex items-center gap-1.5 text-[9px] text-[#FCD34D] tabular-nums">
          <span className="inline-flex items-end gap-[1.5px] h-2 shrink-0" aria-hidden="true">
            <span className="w-[1.5px] h-full bg-[#F43F5E] rounded-full animate-pulse" />
            <span className="w-[1.5px] h-2/3 bg-[#F59E0B] rounded-full animate-pulse" style={{ animationDelay: '0.15s' }} />
            <span className="w-[1.5px] h-full bg-[#F43F5E] rounded-full animate-pulse" style={{ animationDelay: '0.3s' }} />
          </span>
          <span className="truncate">{room.viewerCount.toLocaleString('en-US')} مستمع</span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-1 shrink-0 pl-0.5">
        <button
          type="button"
          data-mini-action="expand"
          onClick={onExpand}
          aria-label="تكبير الغرفة"
          className="w-7 h-7 rounded-full bg-[#F59E0B]/15 hover:bg-[#F59E0B]/30 text-[#FCD34D] flex items-center justify-center cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
        <button
          type="button"
          data-mini-action="close"
          onClick={onClose}
          aria-label="مغادرة الغرفة"
          className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-rose-500/25 text-slate-300 hover:text-rose-200 flex items-center justify-center cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
