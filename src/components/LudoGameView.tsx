import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Crown,
  Dices,
  Play,
  RefreshCw,
  Send,
  Star,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { copyToClipboard } from '../lib/chatUtils';
import { supabase } from '../lib/supabase';
import { PublicProfile, UserProfile } from '../types';

type ColorKey = 'red' | 'green' | 'yellow' | 'blue';

interface LudoPlayer {
  uid: string;
  name: string;
  color: ColorKey;
  isBot?: boolean;
  left?: boolean;
  pieces: number[]; // -1 = base, 0..50 = shared track offset, 51..56 = home lane, 57 = finished
}

interface QuickReaction {
  id: string;
  sender: string;
  text: string;
  at: number;
}

interface LudoGameState {
  dice: number;
  rolled: boolean;
  lastLog: string;
  consecutiveSixes?: number;
  quickReaction?: QuickReaction | null;
}

interface LudoRoomRow {
  id: string;
  host_id: string;
  host_name: string;
  title: string;
  status: 'waiting' | 'playing' | 'finished';
  players: LudoPlayer[];
  state: LudoGameState;
  current_turn: number;
  winner_uid: string | null;
  stake?: number | null;
  pot?: number | null;
  paid_uids?: string[] | null;
  settled?: boolean | null;
  updated_at?: string;
}

const COLOR_ORDER: ColorKey[] = ['blue', 'green', 'red', 'yellow'];

const QUICK_CHIPS = ['كفو! 🔥', 'يا حظك! 😂', 'سريع! ⏱️', 'مبروك! 🏆'];

const COLOR_META: Record<
  ColorKey,
  {
    name: string;
    token: string;
    baseBg: string;
    laneBg: string;
    soft: string;
    border: string;
    startIdx: number;
  }
> = {
  red: {
    name: 'أحمر',
    token: 'bg-gradient-to-br from-rose-400 to-rose-700',
    baseBg: 'bg-rose-500',
    laneBg: 'bg-rose-400/85',
    soft: 'bg-rose-500/20',
    border: 'border-rose-400',
    startIdx: 0,
  },
  green: {
    name: 'أخضر',
    token: 'bg-gradient-to-br from-emerald-400 to-emerald-700',
    baseBg: 'bg-emerald-600',
    laneBg: 'bg-emerald-400/85',
    soft: 'bg-emerald-500/20',
    border: 'border-emerald-400',
    startIdx: 13,
  },
  yellow: {
    name: 'أصفر',
    token: 'bg-gradient-to-br from-amber-300 to-amber-600',
    baseBg: 'bg-amber-400',
    laneBg: 'bg-amber-300/90',
    soft: 'bg-amber-400/20',
    border: 'border-amber-300',
    startIdx: 26,
  },
  blue: {
    name: 'أزرق',
    token: 'bg-gradient-to-br from-sky-400 to-sky-700',
    baseBg: 'bg-sky-500',
    laneBg: 'bg-sky-400/85',
    soft: 'bg-sky-500/20',
    border: 'border-sky-400',
    startIdx: 39,
  },
};

// Classic 52-cell outer loop on 15x15 Ludo board: [row, col]
const OUTER_TRACK: Array<[number, number]> = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
  [6, 0],
];

const HOME_LANES: Record<ColorKey, Array<[number, number]>> = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
};

const SAFE_GLOBAL_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

function getCellCoord(color: ColorKey, pos: number): [number, number] | null {
  if (pos < 0 || pos >= 57) return null;
  if (pos <= 50) {
    const gIdx = (COLOR_META[color].startIdx + pos) % 52;
    return OUTER_TRACK[gIdx];
  }
  return HOME_LANES[color][pos - 51] || null;
}

function getMovablePieces(player: LudoPlayer, dice: number): number[] {
  const movable: number[] = [];
  player.pieces.forEach((pos, idx) => {
    if (pos === 57) return;
    if (pos === -1) {
      if (dice === 6) movable.push(idx);
    } else if (pos + dice <= 57) {
      movable.push(idx);
    }
  });
  return movable;
}

function makePlayer(uid: string, name: string, color: ColorKey, isBot = false): LudoPlayer {
  return { uid, name, color, isBot, pieces: [-1, -1, -1, -1] };
}

// Single lazy shared AudioContext to avoid mobile browser context limit
let sharedAudioCtx: AudioContext | null = null;
function playLudoSound(freq = 520, duration = 0.08, muted = false, type: OscillatorType = 'triangle') {
  if (muted) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, sharedAudioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, sharedAudioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    osc.start();
    osc.stop(sharedAudioCtx.currentTime + duration);
  } catch {
    // ignore audio block
  }
}

async function callLudoEconomy(payload: {
  mode: 'join-stake' | 'leave-refund' | 'settle';
  roomId: string;
}): Promise<{ ok: boolean; error?: string; gameCoins?: number; pot?: number; paidUids?: string[]; awarded?: number; winnerUid?: string }> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return { ok: false, error: 'يلزم تسجيل الدخول أولاً.' };
    const res = await fetch('/api/ludo-economy', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      error?: string;
      gameCoins?: number;
      pot?: number;
      paidUids?: string[];
      awarded?: number;
      winnerUid?: string;
    };
    if (!res.ok) return { ok: false, error: json.error || 'تعذر تنفيذ العملية.' };
    return { ok: true, ...json };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({
  value,
  spinning,
  size = 'md',
}: {
  value: number;
  spinning: boolean;
  size?: 'md' | 'lg';
}) {
  const pips = DICE_PIPS[value] || DICE_PIPS[6];
  const dim = size === 'lg' ? 'w-16 h-16 rounded-2xl p-2 gap-1' : 'w-12 h-12 rounded-xl p-1.5 gap-0.5';
  const dot = size === 'lg' ? 'w-3 h-3' : 'w-2 h-2';
  return (
    <div
      className={`${dim} bg-gradient-to-br from-white via-slate-50 to-slate-200 border-[3px] border-amber-300 shadow-[0_8px_24px_rgba(0,0,0,0.5),inset_0_2px_4px_rgba(255,255,255,0.9)] grid grid-cols-3 grid-rows-3 shrink-0 transition-transform ${
        spinning ? 'animate-spin scale-105' : ''
      }`}
    >
      {Array.from({ length: 9 }).map((_, i) => (
        <div key={i} className="flex items-center justify-center">
          {pips.includes(i) && (
            <span
              className={`${dot} rounded-full shadow-inner ${
                value === 6
                  ? 'bg-gradient-to-br from-rose-500 to-red-700'
                  : 'bg-gradient-to-br from-slate-800 to-black'
              }`}
            />
          )}
        </div>
      ))}
    </div>
  );
}

interface LudoGameViewProps {
  userProfile: UserProfile | null;
  allProfiles: PublicProfile[];
  initialRoomId?: string | null;
  onConsumeInitialRoom?: () => void;
  onActiveMatchChange?: (info: { active: boolean; title: string; isMyTurn: boolean }) => void;
  onRequireAuth: () => void;
  onInviteFriend?: (friend: PublicProfile, roomId: string, roomTitle: string) => Promise<void>;
}

export function LudoGameView({
  userProfile,
  allProfiles,
  initialRoomId,
  onConsumeInitialRoom,
  onActiveMatchChange,
  onRequireAuth,
  onInviteFriend,
}: LudoGameViewProps) {
  const [rooms, setRooms] = useState<LudoRoomRow[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [activeRoom, setActiveRoom] = useState<LudoRoomRow | null>(null);
  const [silverCoins, setSilverCoins] = useState<number>(userProfile?.gameCoins ?? 1000);
  const [isLocalMode, setIsLocalMode] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);
  const [diceSpinning, setDiceSpinning] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedStake, setSelectedStake] = useState<0 | 100 | 500 | 1000>(0);
  const [playerMode, setPlayerMode] = useState<2 | 4>(2);
  const [turnSeconds, setTurnSeconds] = useState(15);
  const [captureFlash, setCaptureFlash] = useState('');
  const [reactionToast, setReactionToast] = useState<QuickReaction | null>(null);
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [settledBanner, setSettledBanner] = useState<string>('');
  const lastLocalWriteRef = useRef(0);
  const lastReactionIdRef = useRef<string | null>(null);
  const settlingRoomRef = useRef<string | null>(null);
  const consumedDeepLinkRef = useRef(false);

  useEffect(() => {
    if (typeof userProfile?.gameCoins === 'number') {
      setSilverCoins(userProfile.gameCoins);
    }
  }, [userProfile?.gameCoins]);

  const loadRooms = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('ludo_rooms')
        .select('*')
        .in('status', ['waiting', 'playing'])
        .order('updated_at', { ascending: false })
        .limit(20);
      if (!error && Array.isArray(data)) {
        setRooms(data as LudoRoomRow[]);
      }
    } catch {
      // silent
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const timer = window.setInterval(() => void loadRooms(), 8000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  // Show incoming quick reaction toast
  useEffect(() => {
    const qr = activeRoom?.state?.quickReaction;
    if (!qr || qr.id === lastReactionIdRef.current) return;
    if (Date.now() - qr.at > 6000) return;
    lastReactionIdRef.current = qr.id;
    setReactionToast(qr);
    playLudoSound(760, 0.08, soundMuted, 'sine');
    const t = window.setTimeout(() => {
      setReactionToast((cur) => (cur?.id === qr.id ? null : cur));
    }, 2600);
    return () => window.clearTimeout(t);
  }, [activeRoom?.state?.quickReaction, soundMuted]);

  // Instant Supabase Realtime sync for active online room (+ slow 8s fallback)
  useEffect(() => {
    if (!activeRoom || isLocalMode) return undefined;
    const roomId = activeRoom.id;

    const channel = supabase
      .channel(`ludo-room-${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ludo_rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setActiveRoom(null);
            return;
          }
          if (Date.now() - lastLocalWriteRef.current < 1200) return;
          if (payload.new) {
            setActiveRoom(payload.new as LudoRoomRow);
          }
        },
      )
      .subscribe();

    const fallback = window.setInterval(async () => {
      if (Date.now() - lastLocalWriteRef.current < 1500) return;
      const { data } = await supabase.from('ludo_rooms').select('*').eq('id', roomId).maybeSingle();
      if (data && Date.now() - lastLocalWriteRef.current >= 1500) {
        setActiveRoom(data as LudoRoomRow);
      }
    }, 8000);

    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(fallback);
    };
  }, [activeRoom?.id, isLocalMode]);

  const persistRoom = useCallback(
    async (next: LudoRoomRow) => {
      lastLocalWriteRef.current = Date.now();
      setActiveRoom(next);
      if (isLocalMode) return;
      const { error } = await supabase
        .from('ludo_rooms')
        .update({
          status: next.status,
          players: next.players,
          state: next.state,
          current_turn: next.current_turn,
          winner_uid: next.winner_uid,
          updated_at: new Date().toISOString(),
        })
        .eq('id', next.id);
      if (error) {
        setErrorMsg('تعذر مزامنة الحركة مع الخادم. حاول مجدداً.');
      }
    },
    [isLocalMode],
  );

  // Server-verified payout settlement when an online match finishes
  useEffect(() => {
    if (!activeRoom || isLocalMode || activeRoom.status !== 'finished') return;
    if (activeRoom.settled || settlingRoomRef.current === activeRoom.id) return;
    settlingRoomRef.current = activeRoom.id;
    void (async () => {
      const res = await callLudoEconomy({ mode: 'settle', roomId: activeRoom.id });
      if (res.ok) {
        if (typeof res.gameCoins === 'number') {
          setSilverCoins(res.gameCoins);
        }
        if ((res.awarded || 0) > 0) {
          setSettledBanner(`تم إضافة +${Number(res.awarded).toLocaleString('en-US')} فضة لعب للفائز!`);
        }
        setActiveRoom((cur) => (cur && cur.id === activeRoom.id ? { ...cur, settled: true } : cur));
      }
    })();
  }, [activeRoom, isLocalMode]);

  const handleStartBotGame = (playerCount: 2 | 4) => {
    setErrorMsg('');
    setSettledBanner('');
    const myUid = userProfile?.uid || 'guest_me';
    const myName = userProfile?.displayName || 'أنت';
    const players: LudoPlayer[] =
      playerCount === 4
        ? [
            makePlayer(myUid, myName, 'blue', false),
            makePlayer('bot_1', 'روبوت موج 1', 'red', true),
            makePlayer('bot_2', 'روبوت موج 2', 'green', true),
            makePlayer('bot_3', 'روبوت موج 3', 'yellow', true),
          ]
        : [
            makePlayer(myUid, myName, 'blue', false),
            makePlayer('bot_1', 'روبوت موج', 'green', true),
          ];

    setIsLocalMode(true);
    setActiveRoom({
      id: `local-${Date.now()}`,
      host_id: myUid,
      host_name: myName,
      title: playerCount === 4 ? '4 لاعبين ضد البوت' : 'لاعبين ضد البوت',
      status: 'playing',
      players,
      state: { dice: 6, rolled: false, lastLog: `دور ${myName} (أسفل يسار) — اضغط على النرد للرمي!` },
      current_turn: 0,
      winner_uid: null,
      stake: 0,
      pot: 0,
    });
  };

  const handleCreateOnlineRoom = async () => {
    setErrorMsg('');
    setSettledBanner('');
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    if (selectedStake > 0 && silverCoins < selectedStake) {
      setErrorMsg(`رصيد فضة اللعب غير كافٍ للدخول برهان ${selectedStake.toLocaleString('en-US')}.`);
      return;
    }
    const id = `ludo-${Math.random().toString(36).slice(2, 8)}`;
    const newRoom: LudoRoomRow = {
      id,
      host_id: userProfile.uid,
      host_name: userProfile.displayName,
      title: `طاولة ${userProfile.displayName}${selectedStake > 0 ? ` · رهان ${selectedStake}` : ''}`,
      status: 'waiting',
      players: [makePlayer(userProfile.uid, userProfile.displayName, 'blue', false)],
      state: { dice: 6, rolled: false, lastLog: 'بانتظار لاعب آخر — يمكنك بدء اللعبة الآن أو دعوة صديق!' },
      current_turn: 0,
      winner_uid: null,
      stake: selectedStake,
    };
    const { error } = await supabase.from('ludo_rooms').insert(newRoom);
    if (error) {
      setErrorMsg(`تعذر إنشاء الطاولة: ${error.message}`);
      return;
    }

    if (selectedStake > 0) {
      const econ = await callLudoEconomy({ mode: 'join-stake', roomId: id });
      if (!econ.ok) {
        await supabase.from('ludo_rooms').delete().eq('id', id);
        setErrorMsg(econ.error || 'تعذر حجز رهان فضة اللعب.');
        return;
      }
      if (typeof econ.gameCoins === 'number') setSilverCoins(econ.gameCoins);
      newRoom.pot = econ.pot ?? selectedStake;
      newRoom.paid_uids = econ.paidUids ?? [userProfile.uid];
    }

    setIsLocalMode(false);
    setActiveRoom(newRoom);
    void loadRooms();
  };

  const handleJoinRoom = useCallback(
    async (room: LudoRoomRow) => {
      setErrorMsg('');
      setSettledBanner('');
      if (!userProfile) {
        onRequireAuth();
        return;
      }
      const alreadyIn = room.players.some((p) => p.uid === userProfile.uid);
      if (alreadyIn) {
        setIsLocalMode(false);
        setActiveRoom(room);
        return;
      }
      if (room.players.length >= 4) {
        setErrorMsg('هذه الطاولة ممتلئة (4/4).');
        return;
      }
      const stake = Math.max(0, Math.floor(Number(room.stake || 0)));
      if (stake > 0 && silverCoins < stake) {
        setErrorMsg(`رصيد فضة اللعب غير كافٍ. المطلوب ${stake.toLocaleString('en-US')} فضة.`);
        return;
      }

      if (stake > 0) {
        const econ = await callLudoEconomy({ mode: 'join-stake', roomId: room.id });
        if (!econ.ok) {
          setErrorMsg(econ.error || 'تعذر خصم رهان فضة اللعب.');
          return;
        }
        if (typeof econ.gameCoins === 'number') setSilverCoins(econ.gameCoins);
        room = { ...room, pot: econ.pot ?? room.pot, paid_uids: econ.paidUids ?? room.paid_uids };
      }

      const usedColors = new Set(room.players.map((p) => p.color));
      const nextColor = COLOR_ORDER.find((c) => !usedColors.has(c)) || 'green';
      const nextPlayers = [...room.players, makePlayer(userProfile.uid, userProfile.displayName, nextColor, false)];
      const next: LudoRoomRow = {
        ...room,
        status: 'playing',
        players: nextPlayers,
        state: {
          dice: 6,
          rolled: false,
          lastLog: `انضم ${userProfile.displayName}! دور ${nextPlayers[0].name}`,
        },
      };
      setIsLocalMode(false);
      await persistRoom(next);
    },
    [userProfile, onRequireAuth, silverCoins, persistRoom],
  );

  // Auto-open invited Ludo room from deep link `/?tab=ludo&room=<id>`
  useEffect(() => {
    if (!initialRoomId || consumedDeepLinkRef.current) return;
    consumedDeepLinkRef.current = true;
    void (async () => {
      const { data } = await supabase
        .from('ludo_rooms')
        .select('*')
        .eq('id', initialRoomId)
        .maybeSingle();
      onConsumeInitialRoom?.();
      if (!data) {
        setErrorMsg('هذه الطاولة لم تعد موجودة أو انتهت.');
        return;
      }
      const row = data as LudoRoomRow;
      if (!userProfile) {
        setActiveRoom(null);
        setErrorMsg('سجّل الدخول للانضمام إلى طاولة صديقك.');
        onRequireAuth();
        return;
      }
      await handleJoinRoom(row);
    })();
  }, [initialRoomId, onConsumeInitialRoom, userProfile, onRequireAuth, handleJoinRoom]);

  const currentPlayer = activeRoom?.players[activeRoom.current_turn];
  const myUid = userProfile?.uid || 'guest_me';
  const isMyTurn = Boolean(
    activeRoom &&
      !isAnimatingMove &&
      activeRoom.status === 'playing' &&
      currentPlayer &&
      (currentPlayer.uid === myUid || (isLocalMode && !currentPlayer.isBot)),
  );

  // Report active match state to App so Ludo stays alive in the background across tabs
  useEffect(() => {
    onActiveMatchChange?.({
      active: Boolean(activeRoom && activeRoom.status !== 'finished'),
      title: activeRoom?.title || 'لودو موج لايف',
      isMyTurn,
    });
  }, [activeRoom, isMyTurn, onActiveMatchChange]);

  const performMove = useCallback(
    async (room: LudoRoomRow, pieceIdx: number) => {
      if (isAnimatingMove) return;
      const pIdx = room.current_turn;
      const dice = room.state.dice;
      const oldPos = room.players[pIdx].pieces[pieceIdx];
      const newPos = oldPos === -1 ? 0 : oldPos + dice;
      if (newPos > 57) return;

      setIsAnimatingMove(true);
      lastLocalWriteRef.current = Date.now() + 3000;
      try {
        if (oldPos >= 0) {
          for (let step = oldPos + 1; step <= newPos; step++) {
            const stepPlayers = room.players.map((p, idx) =>
              idx === pIdx
                ? { ...p, pieces: p.pieces.map((v, vi) => (vi === pieceIdx ? step : v)) }
                : p,
            );
            setActiveRoom((cur) => (cur ? { ...cur, players: stepPlayers } : cur));
            playLudoSound(420 + (step - oldPos) * 40, 0.055, soundMuted);
            if (step < newPos) {
              await new Promise((res) => setTimeout(res, 150));
            }
          }
        } else {
          playLudoSound(600, 0.09, soundMuted);
        }

        const players = room.players.map((p) => ({ ...p, pieces: [...p.pieces] }));
        const actor = players[pIdx];
        actor.pieces[pieceIdx] = newPos;
        let captured = false;
        let logText =
          newPos === 57
            ? `🏆 وصلت قطعة ${actor.name} إلى النهاية! دور إضافي!`
            : oldPos === -1
              ? `أخرج ${actor.name} قطعة إلى المسار!`
              : `تحرّك ${actor.name} (${dice} خطوات)`;

        if (newPos >= 0 && newPos <= 50) {
          const gIdx = (COLOR_META[actor.color].startIdx + newPos) % 52;
          if (!SAFE_GLOBAL_INDICES.has(gIdx)) {
            players.forEach((other, oi) => {
              if (oi === pIdx) return;
              other.pieces.forEach((opos, opIdx) => {
                if (opos >= 0 && opos <= 50) {
                  const otherGlobal = (COLOR_META[other.color].startIdx + opos) % 52;
                  if (otherGlobal === gIdx) {
                    other.pieces[opIdx] = -1;
                    captured = true;
                    logText = `💥 أكل ${actor.name} قطعة ${other.name}! دور إضافي!`;
                  }
                }
              });
            });
          }
        }

        if (captured) {
          playLudoSound(880, 0.14, soundMuted, 'sawtooth');
          setCaptureFlash(`💥 ${actor.name} أكل قطعة!`);
          window.setTimeout(() => setCaptureFlash(''), 1600);
        } else if (newPos === 57) {
          playLudoSound(990, 0.18, soundMuted, 'sine');
        }

        const won = actor.pieces.every((pos) => pos === 57);
        const keepTurn = !won && (dice === 6 || captured || newPos === 57);
        const nextTurn = keepTurn ? pIdx : (pIdx + 1) % players.length;

        await persistRoom({
          ...room,
          players,
          status: won ? 'finished' : 'playing',
          winner_uid: won ? actor.uid : null,
          current_turn: nextTurn,
          state: {
            ...room.state,
            dice,
            rolled: false,
            lastLog: won ? `🎉 فاز ${actor.name} باللعبة!` : logText,
          },
        });
      } finally {
        setIsAnimatingMove(false);
      }
    },
    [isAnimatingMove, persistRoom, soundMuted],
  );

  const handleRollDice = useCallback(async () => {
    if (!activeRoom || activeRoom.status !== 'playing' || activeRoom.state.rolled || !currentPlayer) return;
    setDiceSpinning(true);
    playLudoSound(340, 0.1, soundMuted);
    const val = Math.floor(Math.random() * 6) + 1;
    await new Promise((r) => setTimeout(r, 340));
    setDiceSpinning(false);

    const nextSixes = val === 6 ? (activeRoom.state.consecutiveSixes || 0) + 1 : 0;
    if (nextSixes >= 3) {
      await persistRoom({
        ...activeRoom,
        current_turn: (activeRoom.current_turn + 1) % activeRoom.players.length,
        state: {
          ...activeRoom.state,
          dice: val,
          rolled: false,
          consecutiveSixes: 0,
          lastLog: `رمى ${currentPlayer.name} ثلاث ستات متتالية! ضاع الدور.`,
        },
      });
      return;
    }

    const movable = getMovablePieces(currentPlayer, val);
    if (movable.length === 0) {
      const nextTurn =
        val === 6 ? activeRoom.current_turn : (activeRoom.current_turn + 1) % activeRoom.players.length;
      await persistRoom({
        ...activeRoom,
        current_turn: nextTurn,
        state: {
          ...activeRoom.state,
          dice: val,
          rolled: false,
          consecutiveSixes: val === 6 ? nextSixes : 0,
          lastLog: `رمى ${currentPlayer.name} (${val}) — لا حركة متاحة، انتقل الدور.`,
        },
      });
      return;
    }

    const updated: LudoRoomRow = {
      ...activeRoom,
      state: {
        ...activeRoom.state,
        dice: val,
        rolled: true,
        consecutiveSixes: nextSixes,
        lastLog: `رمى ${currentPlayer.name} (${val}) — اضغط على القطعة المتوهجة!`,
      },
    };
    await persistRoom(updated);
    if (movable.length === 1 && !currentPlayer.isBot) {
      window.setTimeout(() => void performMove(updated, movable[0]), 400);
    }
  }, [activeRoom, currentPlayer, performMove, persistRoom, soundMuted]);

  const handleSendQuickChip = (text: string) => {
    if (!activeRoom) return;
    const sender = userProfile?.displayName || 'أنت';
    const qr: QuickReaction = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, sender, text, at: Date.now() };
    void persistRoom({
      ...activeRoom,
      state: {
        ...activeRoom.state,
        quickReaction: qr,
      },
    });
  };

  // 15-second Turn Timer
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'playing') return undefined;
    setTurnSeconds(15);
    const interval = window.setInterval(() => {
      setTurnSeconds((prev) => {
        if (prev <= 1) {
          if (isMyTurn) {
            if (!activeRoom.state.rolled) {
              void handleRollDice();
            } else if (currentPlayer) {
              const movable = getMovablePieces(currentPlayer, activeRoom.state.dice);
              if (movable.length > 0) void performMove(activeRoom, movable[0]);
            }
          }
          return 15;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom?.id, activeRoom?.current_turn, activeRoom?.state.rolled, activeRoom?.status]);

  // Smart Bot AI turn (both local & online host-driven)
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'playing' || !currentPlayer?.isBot) return undefined;
    if (!isLocalMode && activeRoom.host_id !== myUid) return undefined;
    const t = window.setTimeout(() => {
      if (!activeRoom.state.rolled) {
        void handleRollDice();
      } else {
        const movable = getMovablePieces(currentPlayer, activeRoom.state.dice);
        if (movable.length > 0) {
          const best = movable.sort((a, b) => currentPlayer.pieces[b] - currentPlayer.pieces[a])[0];
          void performMove(activeRoom, best);
        }
      }
    }, 650);
    return () => window.clearTimeout(t);
  }, [activeRoom, isLocalMode, myUid, currentPlayer, handleRollDice, performMove]);

  const movableForCurrent = useMemo(() => {
    if (!activeRoom || !currentPlayer || !activeRoom.state.rolled) return new Set<number>();
    return new Set(getMovablePieces(currentPlayer, activeRoom.state.dice));
  }, [activeRoom, currentPlayer]);

  const boardPiecesMap = useMemo(() => {
    const map = new Map<string, Array<{ color: ColorKey; idx: number; pIdx: number }>>();
    if (!activeRoom) return map;
    activeRoom.players.forEach((p, pIdx) => {
      p.pieces.forEach((pos, idx) => {
        const coord = getCellCoord(p.color, pos);
        if (!coord) return;
        const key = `${coord[0]},${coord[1]}`;
        const list = map.get(key) || [];
        list.push({ color: p.color, idx, pIdx });
        map.set(key, list);
      });
    });
    return map;
  }, [activeRoom]);

  const inviteCandidates = useMemo(
    () => allProfiles.filter((p) => p.uid !== userProfile?.uid).slice(0, 12),
    [allProfiles, userProfile?.uid],
  );

  // LOBBY SCREEN
  if (!activeRoom) {
    return (
      <section className="max-w-3xl mx-auto space-y-5 pb-10">
        <div className="rounded-3xl bg-gradient-to-l from-[#1C142B] via-[#101320] to-[#0D1A24] border border-amber-400/25 p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold font-display text-white inline-flex items-center gap-2">
                <Dices className="w-6 h-6 text-[#F59E0B]" />
                <span>لودو موج لايف</span>
              </h1>
              <p className="text-xs text-slate-300">
                العب فوراً ضد البوت أو أنشئ طاولة أونلاين وتحدَّ أصدقاءك برصيد فضة اللعب!
              </p>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-200/10 border border-slate-300/25 text-[11px] font-bold text-slate-200 tabular-nums mt-1">
                <span>🪙 فضة اللعب:</span>
                <span className="text-[#FDE68A]">{silverCoins.toLocaleString('en-US')}</span>
              </span>
            </div>
            <DiceFace value={6} spinning={false} />
          </div>

          {errorMsg && (
            <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          {/* Mode (2 / 4 players) + Real Silver Coins Stake Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="p-1 rounded-xl bg-black/35 border border-white/10 grid grid-cols-2 gap-1">
              {([2, 4] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setPlayerMode(cnt)}
                  className={`py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                    playerMode === cnt ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {cnt === 2 ? 'لاعبين (1×1)' : '4 لاعبين'}
                </button>
              ))}
            </div>
            <div className="p-1 rounded-xl bg-black/35 border border-white/10 grid grid-cols-4 gap-1">
              {([0, 100, 500, 1000] as const).map((stk) => (
                <button
                  key={stk}
                  type="button"
                  onClick={() => setSelectedStake(stk)}
                  className={`py-2 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors tabular-nums ${
                    selectedStake === stk ? 'bg-rose-500 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {stk === 0 ? 'مجاني' : stk}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => void handleCreateOnlineRoom()}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-l from-[#F43F5E] to-[#E11D48] hover:brightness-110 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-rose-500/25"
            >
              <UserPlus className="w-4 h-4" />
              <span>خاصة مع الأصدقاء</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const openRoom = rooms.find(
                  (r) => r.status === 'waiting' && r.players.length < 4 && (r.stake || 0) === selectedStake,
                );
                if (openRoom) {
                  void handleJoinRoom(openRoom);
                } else {
                  void handleCreateOnlineRoom();
                }
              }}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-l from-emerald-500 to-teal-600 hover:brightness-110 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/20"
            >
              <Users className="w-4 h-4" />
              <span>أونلاين مع اللاعبين</span>
            </button>
            <button
              type="button"
              onClick={() => handleStartBotGame(playerMode)}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>ضد البوت ({playerMode})</span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#F59E0B]" />
              <span>طاولات أونلاين مفتوحة ({rooms.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => void loadRooms()}
              className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>

          {rooms.length === 0 ? (
            <div className="rounded-2xl bg-[#0F121B] border border-white/[0.08] p-6 text-center text-xs text-slate-400">
              لا توجد طاولات أونلاين مفتوحة حالياً — أنشئ طاولة أو العب فوراً ضد البوت!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {rooms.map((r) => {
                const roomStake = Math.max(0, Math.floor(Number(r.stake || 0)));
                return (
                  <div
                    key={r.id}
                    className="p-4 rounded-2xl bg-[#0F121B] border border-white/[0.08] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{r.title}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {r.players.length}/4 لاعبين · {r.status === 'playing' ? 'جارية الآن' : 'بانتظار لاعبين'}
                        {roomStake > 0 ? ` · 🪙 ${roomStake}` : ' · مجانية'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleJoinRoom(r)}
                      className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 text-xs font-bold cursor-pointer shrink-0"
                    >
                      انضمام
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    );
  }

  const winner = activeRoom.winner_uid
    ? activeRoom.players.find((p) => p.uid === activeRoom.winner_uid)
    : null;
  const activePot = Math.max(0, Math.floor(Number(activeRoom.pot || 0)));

  return (
    <section className="max-w-[390px] mx-auto flex flex-col justify-between gap-2 pb-2 select-none">
      {/* Compact Single-Row Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={async () => {
            if (activeRoom && !isLocalMode) {
              if (activeRoom.status === 'waiting' && (activeRoom.stake || 0) > 0) {
                const refund = await callLudoEconomy({ mode: 'leave-refund', roomId: activeRoom.id });
                if (typeof refund.gameCoins === 'number') setSilverCoins(refund.gameCoins);
              } else if (activeRoom.status === 'playing') {
                const nextPlayers = activeRoom.players.map((p) =>
                  p.uid === myUid ? { ...p, left: true } : p,
                );
                const myName = activeRoom.players.find((p) => p.uid === myUid)?.name || 'لاعب';
                void persistRoom({
                  ...activeRoom,
                  players: nextPlayers,
                  state: {
                    ...activeRoom.state,
                    lastLog: `🚪 غادر ${myName} الطاولة`,
                  },
                });
              }
            }
            setActiveRoom(null);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] text-[11px] font-bold text-white cursor-pointer shrink-0"
        >
          <ArrowRight className="w-3 h-3" />
          <span>خروج</span>
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-bold text-[#FDE68A] truncate">{activeRoom.title}</span>
          {activePot > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[9px] font-extrabold text-[#FDE047] tabular-nums shrink-0">
              🪙 {activePot}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSoundMuted((m) => !m)}
            aria-label={soundMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="p-1.5 rounded-full bg-white/[0.07] text-slate-200 hover:text-white cursor-pointer"
          >
            {soundMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
          </button>
          {!isLocalMode && (
            <>
              <button
                type="button"
                onClick={() => {
                  void copyToClipboard(`${window.location.origin}/?tab=ludo&room=${activeRoom.id}`);
                  setCopiedId(true);
                  window.setTimeout(() => setCopiedId(false), 1800);
                }}
                className="px-2 py-1 rounded-full bg-white/[0.07] text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedId ? 'نُسخ' : 'رابط'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInviteOpen((v) => !v)}
                className="px-2 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-[#FDE68A] inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                <span>دعوة</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Compact Yalla-Ludo Style Unified Game Frame */}
      <div className="rounded-3xl bg-[#10131D] border border-slate-400/20 p-2 space-y-2 shadow-2xl">
        {/* Top Opponent Corner Row (Red Top-Left · Green Top-Right) */}
        <div dir="ltr" className="grid grid-cols-2 gap-2">
          {(['red', 'green'] as ColorKey[]).map((cKey) => {
            const pIdx = activeRoom.players.findIndex((p) => p.color === cKey);
            const p = pIdx >= 0 ? activeRoom.players[pIdx] : null;
            const isTurn = p && pIdx === activeRoom.current_turn && activeRoom.status === 'playing';
            return (
              <div
                key={cKey}
                className={`px-2 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 min-h-[40px] ${
                  isTurn
                    ? `${COLOR_META[cKey].soft} ${COLOR_META[cKey].border} ring-1 ring-amber-300/60`
                    : 'bg-black/35 border-white/[0.06]'
                }`}
              >
                {p ? (
                  <>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-3.5 h-3.5 rounded-full border border-white shrink-0 ${COLOR_META[cKey].token}`}
                      />
                      <div className="min-w-0 leading-tight">
                        <p className="text-[10px] font-bold text-white truncate">
                          {p.name} {p.left ? '(غادر)' : ''}
                        </p>
                        <p className="text-[8px] text-slate-300 tabular-nums">
                          {p.pieces.filter((x) => x === 57).length}/4
                        </p>
                      </div>
                    </div>
                    {isTurn && (
                      <span
                        className={`text-[9px] font-mono font-extrabold tabular-nums px-1.5 py-0.5 rounded-full ${
                          turnSeconds <= 5
                            ? 'bg-rose-500 text-white animate-pulse'
                            : 'bg-amber-400/25 text-amber-200'
                        }`}
                      >
                        {turnSeconds}s
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[9px] text-slate-600 mx-auto">—</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Luxury HTML5 Ludo Board — dir="ltr" prevents RTL mirroring */}
        <div className="relative p-1.5 rounded-2xl bg-gradient-to-br from-[#3B2A1A] via-[#261B12] to-[#1A130D] border-2 border-amber-400/70 shadow-[0_14px_40px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,220,130,0.35)]">
          {captureFlash && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
              <div className="absolute w-32 h-32 rounded-full border-4 border-amber-300/80 animate-ping" />
              <div className="absolute w-24 h-24 rounded-full bg-rose-500/35 blur-2xl animate-pulse" />
              <span className="relative px-5 py-2.5 rounded-2xl bg-gradient-to-l from-rose-600 via-orange-500 to-amber-500 border-2 border-yellow-200 text-white text-sm sm:text-base font-extrabold shadow-[0_12px_36px_rgba(244,63,94,0.7)] animate-bounce">
                {captureFlash}
              </span>
            </div>
          )}

          {reactionToast && (
            <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-black/80 border border-amber-300/60 text-[11px] font-bold text-[#FDE68A] shadow-xl whitespace-nowrap">
              {reactionToast.sender}: {reactionToast.text}
            </div>
          )}

          {/* Crisp SVG Center 4-Triangle Home Star Overlay + Finished Piece Counters */}
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            className="pointer-events-none absolute z-10 left-[40%] top-[40%] w-[20%] h-[20%]"
          >
            <polygon points="0,0 50,50 0,100" fill="#F43F5E" />
            <polygon points="0,0 100,0 50,50" fill="#10B981" />
            <polygon points="100,0 100,100 50,50" fill="#FBBF24" />
            <polygon points="0,100 100,100 50,50" fill="#0EA5E9" />
            <circle cx="50" cy="50" r="15" fill="#0F121B" stroke="#FDE047" strokeWidth="3" />
            {(
              [
                {
                  color: 'red',
                  fill: '#FB7185',
                  spots: [[14, 38], [14, 62], [27, 45], [27, 55]],
                },
                {
                  color: 'green',
                  fill: '#34D399',
                  spots: [[38, 14], [62, 14], [45, 27], [55, 27]],
                },
                {
                  color: 'yellow',
                  fill: '#FCD34D',
                  spots: [[86, 38], [86, 62], [73, 45], [73, 55]],
                },
                {
                  color: 'blue',
                  fill: '#38BDF8',
                  spots: [[38, 86], [62, 86], [45, 73], [55, 73]],
                },
              ] as const
            ).map((t) => {
              const pl = activeRoom.players.find((p) => p.color === t.color);
              const done = pl ? pl.pieces.filter((x) => x === 57).length : 0;
              if (done <= 0) return null;
              return (
                <g key={t.color}>
                  {t.spots.slice(0, done).map(([cx, cy], idx) => (
                    <g key={idx}>
                      <circle cx={cx} cy={cy} r="7.5" fill={t.fill} stroke="#FFFFFF" strokeWidth="2.2" />
                      <circle cx={cx - 1.5} cy={cy - 1.5} r="2.2" fill="#FFFFFF" opacity="0.6" />
                    </g>
                  ))}
                </g>
              );
            })}
          </svg>

          {/* 4 Rounded Corner Home Courtyards */}
          {(
            [
              { color: 'red', posClass: 'left-[6px] top-[6px]', grad: 'from-rose-500 to-rose-700', ring: 'border-rose-400/60 bg-rose-500/15' },
              { color: 'green', posClass: 'right-[6px] top-[6px]', grad: 'from-emerald-500 to-emerald-700', ring: 'border-emerald-400/60 bg-emerald-500/15' },
              { color: 'blue', posClass: 'left-[6px] bottom-[6px]', grad: 'from-sky-500 to-sky-700', ring: 'border-sky-400/60 bg-sky-500/15' },
              { color: 'yellow', posClass: 'right-[6px] bottom-[6px]', grad: 'from-amber-400 to-amber-600', ring: 'border-amber-400/70 bg-amber-400/20' },
            ] as const
          ).map((base) => {
            const pIdx = activeRoom.players.findIndex((p) => p.color === base.color);
            const player = pIdx >= 0 ? activeRoom.players[pIdx] : null;
            return (
              <div
                key={base.color}
                className={`absolute z-10 w-[calc(40%-4.8px)] h-[calc(40%-4.8px)] ${base.posClass} p-[8%] bg-gradient-to-br ${base.grad} flex items-center justify-center`}
              >
                <div className="w-full h-full rounded-xl bg-[#FFFDF9] shadow-inner grid grid-cols-2 grid-rows-2 p-[10%] gap-[12%] place-items-center">
                  {[0, 1, 2, 3].map((slotIdx) => {
                    const isAtHome = Boolean(player && player.pieces[slotIdx] === -1);
                    const isMovable = Boolean(
                      isAtHome &&
                        isMyTurn &&
                        pIdx === activeRoom.current_turn &&
                        movableForCurrent.has(slotIdx),
                    );
                    return (
                      <div
                        key={slotIdx}
                        className={`w-full h-full rounded-full border-2 ${base.ring} flex items-center justify-center`}
                      >
                        {isAtHome && (
                          <button
                            type="button"
                            disabled={!isMovable}
                            onClick={() => isMovable && void performMove(activeRoom, slotIdx)}
                            aria-label={`إخراج قطعة ${COLOR_META[base.color].name}`}
                            className={`w-[88%] h-[88%] rounded-full border-2 border-white shadow-[0_3px_8px_rgba(0,0,0,0.45),inset_0_2px_4px_rgba(255,255,255,0.65)] ${COLOR_META[base.color].token} flex items-center justify-center transition-transform ${
                              isMovable ? 'ring-[3px] ring-yellow-300 scale-110 animate-bounce cursor-pointer' : ''
                            }`}
                          >
                            <span className="w-[38%] h-[38%] rounded-full bg-white/50 pointer-events-none" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div
            dir="ltr"
            className="aspect-square w-full rounded-xl overflow-hidden bg-[#181B26] grid shadow-inner"
            style={{
              gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
              gridTemplateRows: 'repeat(15, minmax(0, 1fr))',
            }}
          >
            {Array.from({ length: 15 * 15 }).map((_, cellIdx) => {
              const r = Math.floor(cellIdx / 15);
              const c = cellIdx % 15;
              const key = `${r},${c}`;
              const occupants = boardPiecesMap.get(key) || [];

              let bgClass = 'bg-[#FCFBF7] border-[0.5px] border-slate-400/30';
              const isInner = (rr: number, cc: number, r0: number, c0: number) =>
                rr >= r0 + 1 && rr <= r0 + 4 && cc >= c0 + 1 && cc <= c0 + 4;
              if (r < 6 && c < 6) {
                bgClass = isInner(r, c, 0, 0) ? 'bg-[#FFFDF9]' : 'bg-gradient-to-br from-rose-500 to-rose-700';
              } else if (r < 6 && c > 8) {
                bgClass = isInner(r, c, 0, 9) ? 'bg-[#FFFDF9]' : 'bg-gradient-to-br from-emerald-500 to-emerald-700';
              } else if (r > 8 && c < 6) {
                bgClass = isInner(r, c, 9, 0) ? 'bg-[#FFFDF9]' : 'bg-gradient-to-br from-sky-500 to-sky-700';
              } else if (r > 8 && c > 8) {
                bgClass = isInner(r, c, 9, 9) ? 'bg-[#FFFDF9]' : 'bg-gradient-to-br from-amber-400 to-amber-600';
              } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
                bgClass = 'bg-transparent';
              } else if (r === 7 && c >= 1 && c <= 5) {
                bgClass = COLOR_META.red.laneBg + ' border-[0.5px] border-white/25';
              } else if (c === 7 && r >= 1 && r <= 5) {
                bgClass = COLOR_META.green.laneBg + ' border-[0.5px] border-white/25';
              } else if (r === 7 && c >= 9 && c <= 13) {
                bgClass = COLOR_META.yellow.laneBg + ' border-[0.5px] border-white/25';
              } else if (c === 7 && r >= 9 && r <= 13) {
                bgClass = COLOR_META.blue.laneBg + ' border-[0.5px] border-white/25';
              }

              const globalIdx = OUTER_TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
              if (globalIdx === 0) bgClass = 'bg-rose-400 border-[0.5px] border-white/50';
              else if (globalIdx === 13) bgClass = 'bg-emerald-400 border-[0.5px] border-white/50';
              else if (globalIdx === 26) bgClass = 'bg-amber-300 border-[0.5px] border-white/50';
              else if (globalIdx === 39) bgClass = 'bg-sky-400 border-[0.5px] border-white/50';
              const isSafe = globalIdx >= 0 && SAFE_GLOBAL_INDICES.has(globalIdx);

              return (
                <div key={key} className={`relative flex items-center justify-center ${bgClass}`}>
                  {isSafe && occupants.length === 0 && <Star className="w-2.5 h-2.5 text-slate-600/70" />}
                  {r === 7 && c === 7 && <Crown className="w-4 h-4 text-white drop-shadow-md" />}
                  {occupants.map((occ, oi) => {
                    const isMovable =
                      isMyTurn && occ.pIdx === activeRoom.current_turn && movableForCurrent.has(occ.idx);
                    return (
                      <button
                        key={`${occ.color}-${occ.idx}-${oi}`}
                        type="button"
                        disabled={!isMovable}
                        onClick={() => isMovable && void performMove(activeRoom, occ.idx)}
                        aria-label={`تحريك قطعة ${COLOR_META[occ.color].name}`}
                        className={`relative flex items-center justify-center rounded-full border-2 border-white shadow-[0_3px_8px_rgba(0,0,0,0.55),inset_0_2px_3px_rgba(255,255,255,0.55)] ${COLOR_META[occ.color].token} ${
                          isMovable ? 'ring-[3px] ring-yellow-300 scale-115 animate-bounce cursor-pointer z-20' : ''
                        } ${occupants.length > 1 ? 'absolute w-[62%] h-[62%]' : 'w-[84%] h-[84%]'}`}
                        style={
                          occupants.length > 1
                            ? { transform: `translate(${oi * 2}px, ${oi * -2}px)` }
                            : undefined
                        }
                      >
                        <span className="w-[38%] h-[38%] rounded-full bg-white/45 shadow-inner pointer-events-none" />
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Player Corner Row */}
        <div dir="ltr" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-0.5">
          {(() => {
            const pIdx = activeRoom.players.findIndex((p) => p.color === 'blue');
            const p = pIdx >= 0 ? activeRoom.players[pIdx] : null;
            const isTurn = p && pIdx === activeRoom.current_turn && activeRoom.status === 'playing';
            return (
              <div
                className={`px-2 py-1.5 rounded-xl border flex flex-col gap-0.5 min-h-[46px] justify-center ${
                  isTurn
                    ? `${COLOR_META.blue.soft} ${COLOR_META.blue.border} ring-1 ring-amber-300/60`
                    : 'bg-black/35 border-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-3.5 h-3.5 rounded-full border border-white shrink-0 ${COLOR_META.blue.token}`} />
                  <span className="text-[10px] font-bold text-white truncate">{p?.name || 'أنت'}</span>
                </div>
                <div className="flex items-center justify-between text-[8px] text-slate-300 tabular-nums">
                  <span>{p ? `${p.pieces.filter((x) => x === 57).length}/4` : '0/4'}</span>
                  <span className="text-slate-200 font-semibold">🪙 {silverCoins}</span>
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            disabled={!isMyTurn || activeRoom.state.rolled || diceSpinning}
            onClick={() => void handleRollDice()}
            className={`relative cursor-pointer disabled:opacity-55 active:scale-95 transition-transform rounded-xl ${
              isMyTurn && !activeRoom.state.rolled && !diceSpinning
                ? 'ring-3 ring-amber-400/70 animate-pulse'
                : ''
            }`}
            aria-label="ارمِ النرد"
          >
            <DiceFace value={activeRoom.state.dice || 6} spinning={diceSpinning} size="md" />
            {isMyTurn && (
              <span
                className={`absolute -top-2 -right-2 px-1.5 py-0.2 rounded-full font-mono text-[9px] font-extrabold border ${
                  turnSeconds <= 5
                    ? 'bg-rose-600 text-white border-rose-200'
                    : 'bg-[#0F121B] text-[#FDE68A] border-amber-400'
                }`}
              >
                {turnSeconds}
              </span>
            )}
          </button>

          {(() => {
            const pIdx = activeRoom.players.findIndex((p) => p.color === 'yellow');
            const p = pIdx >= 0 ? activeRoom.players[pIdx] : null;
            const isTurn = p && pIdx === activeRoom.current_turn && activeRoom.status === 'playing';
            return (
              <div
                className={`px-2 py-1.5 rounded-xl border flex items-center justify-between gap-1.5 min-h-[46px] ${
                  isTurn
                    ? `${COLOR_META.yellow.soft} ${COLOR_META.yellow.border} ring-1 ring-amber-300/60`
                    : 'bg-black/35 border-white/[0.06]'
                }`}
              >
                {p ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-3.5 h-3.5 rounded-full border border-white shrink-0 ${COLOR_META.yellow.token}`} />
                    <div className="min-w-0 leading-tight">
                      <p className="text-[10px] font-bold text-white truncate">{p.name}</p>
                      <p className="text-[8px] text-slate-300 tabular-nums">
                        {p.pieces.filter((x) => x === 57).length}/4
                      </p>
                    </div>
                  </div>
                ) : (
                  <span className="text-[9px] text-slate-600 mx-auto">—</span>
                )}
              </div>
            );
          })()}
        </div>

        {/* Live Status + Quick Reaction Chips */}
        <p className="text-[11px] font-semibold text-center text-[#FDE68A] truncate px-1">
          {activeRoom.state.lastLog}
        </p>

        <div className="flex items-center justify-center gap-1.5 overflow-x-auto pb-0.5">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSendQuickChip(chip)}
              className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-amber-400/20 border border-white/10 text-[10px] font-bold text-slate-200 whitespace-nowrap cursor-pointer shrink-0"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-xl px-3 py-2">
          {errorMsg}
        </p>
      )}

      {inviteOpen && !isLocalMode && (
        <div className="rounded-2xl bg-[#0F121B] border border-amber-400/30 p-3 space-y-2">
          <p className="text-xs font-bold text-[#FCD34D]">ادعُ صديقاً للطاولة مباشرة:</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {inviteCandidates.map((f) => (
              <button
                key={f.uid}
                type="button"
                onClick={async () => {
                  await onInviteFriend?.(f, activeRoom.id, activeRoom.title);
                  setFeedback(`تمت دعوة ${f.displayName} ✓`);
                  window.setTimeout(() => setFeedback(''), 2500);
                }}
                className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-amber-500/20 border border-white/10 text-[11px] font-semibold text-white whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3 h-3 text-[#F59E0B]" />
                <span>{f.displayName}</span>
              </button>
            ))}
          </div>
          {feedback && <p className="text-[11px] text-emerald-300 font-bold">{feedback}</p>}
        </div>
      )}

      {activeRoom.status === 'waiting' && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-400/30 p-3 flex items-center justify-between gap-2">
          <p className="text-xs text-[#FDE68A]">بانتظار لاعبين ({activeRoom.players.length}/4)...</p>
          <button
            type="button"
            onClick={() => {
              const nextPlayers = [...activeRoom.players, makePlayer('bot_1', 'روبوت موج', 'green', true)];
              void persistRoom({
                ...activeRoom,
                status: 'playing',
                players: nextPlayers,
                state: { dice: 6, rolled: false, lastLog: `بدأت اللعبة! دور ${nextPlayers[0].name}` },
              });
            }}
            className="px-3 py-1.5 rounded-xl bg-[#F59E0B] text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
          >
            ابدأ مع بوت
          </button>
        </div>
      )}

      {/* Full-Screen Victory Podium Modal */}
      {winner && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#231B0E] via-[#12141E] to-[#0B0D14] border-2 border-amber-400/70 p-6 text-center space-y-4 shadow-[0_24px_80px_rgba(245,158,11,0.35)]">
            <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-amber-400/25 blur-2xl animate-pulse" />
              <Trophy className="relative w-14 h-14 text-[#FDE047] drop-shadow-[0_6px_18px_rgba(245,158,11,0.8)] animate-bounce" />
            </div>

            <div className="space-y-1">
              <p className="text-xs font-extrabold text-[#FCD34D]">انتهت المباراة!</p>
              <h2 className="text-xl font-extrabold font-display text-white">
                🎉 فاز {winner.name} بالمركز الأول!
              </h2>
              {activePot > 0 && (
                <p className="text-xs font-bold text-slate-200 inline-flex items-center gap-1 justify-center px-3 py-1 rounded-full bg-slate-300/15 border border-slate-300/35 mt-1">
                  <span>🪙 الجائزة:</span>
                  <span className="font-mono text-[#FDE047]">
                    +{activePot.toLocaleString('en-US')} فضة لعب
                  </span>
                </p>
              )}
              {settledBanner && (
                <p className="text-[11px] font-bold text-emerald-300">{settledBanner}</p>
              )}
            </div>

            <div className="rounded-2xl bg-black/40 border border-white/10 divide-y divide-white/[0.06] text-right">
              {[...activeRoom.players]
                .sort(
                  (a, b) =>
                    b.pieces.filter((x) => x === 57).length - a.pieces.filter((x) => x === 57).length,
                )
                .map((p, idx) => (
                  <div key={p.uid} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-extrabold text-amber-300 w-5 text-center">
                        {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                      </span>
                      <span className={`w-3 h-3 rounded-full border border-white shrink-0 ${COLOR_META[p.color].token}`} />
                      <span className="font-bold text-white truncate">{p.name}</span>
                    </div>
                    <span className="font-mono text-[#FDE68A] tabular-nums shrink-0">
                      {p.pieces.filter((x) => x === 57).length}/4
                    </span>
                  </div>
                ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (isLocalMode) {
                    handleStartBotGame(activeRoom.players.length === 4 ? 4 : 2);
                  } else {
                    void handleCreateOnlineRoom();
                  }
                }}
                className="py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                {isLocalMode ? 'إعادة اللعب' : 'طاولة جديدة'}
              </button>
              <button
                type="button"
                onClick={() => setActiveRoom(null)}
                className="py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white text-xs font-bold cursor-pointer"
              >
                العودة للصالة
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
