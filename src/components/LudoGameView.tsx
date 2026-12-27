import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Crown,
  Dices,
  Play,
  Plus,
  RefreshCw,
  Send,
  Star,
  Trophy,
  UserPlus,
  Users,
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
  pieces: number[]; // -1 = base, 0..50 = shared track offset, 51..56 = home lane, 57 = finished
}

interface LudoGameState {
  dice: number;
  rolled: boolean;
  lastLog: string;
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
  updated_at?: string;
}

const COLOR_ORDER: ColorKey[] = ['red', 'green', 'yellow', 'blue'];

const COLOR_META: Record<
  ColorKey,
  { name: string; bg: string; soft: string; border: string; text: string; startIdx: number }
> = {
  red: { name: 'أحمر', bg: 'bg-rose-500', soft: 'bg-rose-500/20', border: 'border-rose-400', text: 'text-rose-300', startIdx: 0 },
  green: { name: 'أخضر', bg: 'bg-emerald-500', soft: 'bg-emerald-500/20', border: 'border-emerald-400', text: 'text-emerald-300', startIdx: 13 },
  yellow: { name: 'أصفر', bg: 'bg-amber-400', soft: 'bg-amber-400/20', border: 'border-amber-300', text: 'text-amber-200', startIdx: 26 },
  blue: { name: 'أزرق', bg: 'bg-sky-500', soft: 'bg-sky-500/20', border: 'border-sky-400', text: 'text-sky-300', startIdx: 39 },
};

// Standard 52-cell outer loop on 15x15 Ludo board: [row, col]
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

interface LudoGameViewProps {
  userProfile: UserProfile | null;
  allProfiles: PublicProfile[];
  onRequireAuth: () => void;
  onInviteFriend?: (friend: PublicProfile, roomId: string, roomTitle: string) => Promise<void>;
}

export function LudoGameView({
  userProfile,
  allProfiles,
  onRequireAuth,
  onInviteFriend,
}: LudoGameViewProps) {
  const [rooms, setRooms] = useState<LudoRoomRow[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [activeRoom, setActiveRoom] = useState<LudoRoomRow | null>(null);
  const [isLocalMode, setIsLocalMode] = useState(false);
  const [diceSpinning, setDiceSpinning] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [feedback, setFeedback] = useState('');

  const loadRooms = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('ludo_rooms')
        .select('*')
        .in('status', ['waiting', 'playing'])
        .order('updated_at', { ascending: false })
        .limit(20);
      if (Array.isArray(data)) {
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
    const timer = window.setInterval(() => void loadRooms(), 5000);
    return () => window.clearInterval(timer);
  }, [loadRooms]);

  // Sync active online room
  useEffect(() => {
    if (!activeRoom || isLocalMode) return undefined;
    const sync = async () => {
      const { data } = await supabase
        .from('ludo_rooms')
        .select('*')
        .eq('id', activeRoom.id)
        .maybeSingle();
      if (data) setActiveRoom(data as LudoRoomRow);
    };
    const timer = window.setInterval(() => void sync(), 2200);
    return () => window.clearInterval(timer);
  }, [activeRoom?.id, isLocalMode]);

  const persistRoom = async (next: LudoRoomRow) => {
    setActiveRoom(next);
    if (isLocalMode) return;
    await supabase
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
  };

  const handleStartBotGame = () => {
    const myUid = userProfile?.uid || 'guest_me';
    const myName = userProfile?.displayName || 'أنت';
    const localRoom: LudoRoomRow = {
      id: `local-${Date.now()}`,
      host_id: myUid,
      host_name: myName,
      title: 'مباراة سريعة ضد البوت',
      status: 'playing',
      players: [
        makePlayer(myUid, myName, 'red', false),
        makePlayer('bot_1', 'روبوت موج 1', 'yellow', true),
      ],
      state: { dice: 0, rolled: false, lastLog: `دور ${myName} — ارمِ النرد!` },
      current_turn: 0,
      winner_uid: null,
    };
    setIsLocalMode(true);
    setActiveRoom(localRoom);
  };

  const handleCreateOnlineRoom = async () => {
    if (!userProfile) {
      onRequireAuth();
      return;
    }
    const id = `ludo-${Math.random().toString(36).slice(2, 8)}`;
    const newRoom: LudoRoomRow = {
      id,
      host_id: userProfile.uid,
      host_name: userProfile.displayName,
      title: `طاولة ${userProfile.displayName}`,
      status: 'waiting',
      players: [makePlayer(userProfile.uid, userProfile.displayName, 'red', false)],
      state: { dice: 0, rolled: false, lastLog: 'بانتظار انضمام لاعب آخر أو بدء اللعبة ضد البوت.' },
      current_turn: 0,
      winner_uid: null,
    };
    const { error } = await supabase.from('ludo_rooms').insert(newRoom);
    if (!error) {
      setIsLocalMode(false);
      setActiveRoom(newRoom);
      void loadRooms();
    }
  };

  const handleJoinRoom = async (room: LudoRoomRow) => {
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
    if (room.players.length >= 4) return;
    const usedColors = new Set(room.players.map((p) => p.color));
    const nextColor = COLOR_ORDER.find((c) => !usedColors.has(c)) || 'green';
    const nextPlayers = [...room.players, makePlayer(userProfile.uid, userProfile.displayName, nextColor, false)];
    const next: LudoRoomRow = {
      ...room,
      status: 'playing',
      players: nextPlayers,
      state: { dice: 0, rolled: false, lastLog: `انضم ${userProfile.displayName}! دور ${nextPlayers[0].name}` },
    };
    setIsLocalMode(false);
    await persistRoom(next);
  };

  const currentPlayer = activeRoom?.players[activeRoom.current_turn];
  const myUid = userProfile?.uid || 'guest_me';
  const isMyTurn = Boolean(
    activeRoom &&
      activeRoom.status === 'playing' &&
      currentPlayer &&
      (currentPlayer.uid === myUid || (isLocalMode && !currentPlayer.isBot)),
  );

  const performMove = useCallback(
    async (room: LudoRoomRow, pieceIdx: number) => {
      const players = room.players.map((p) => ({ ...p, pieces: [...p.pieces] }));
      const pIdx = room.current_turn;
      const actor = players[pIdx];
      const dice = room.state.dice;
      const oldPos = actor.pieces[pieceIdx];
      const newPos = oldPos === -1 ? 0 : oldPos + dice;
      if (newPos > 57) return;

      actor.pieces[pieceIdx] = newPos;
      let captured = false;
      let logText =
        newPos === 57
          ? `🏆 وصلت قطعة ${actor.name} إلى النهاية!`
          : oldPos === -1
            ? `أخرج ${actor.name} قطعة جديدة!`
            : `تحرّك ${actor.name} بمقدار ${dice}`;

      // Check capture on shared track (0..50)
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

      const won = actor.pieces.every((pos) => pos === 57);
      const keepTurn = !won && (dice === 6 || captured || newPos === 57);
      const nextTurn = keepTurn ? pIdx : (pIdx + 1) % players.length;

      const nextRoom: LudoRoomRow = {
        ...room,
        players,
        status: won ? 'finished' : 'playing',
        winner_uid: won ? actor.uid : null,
        current_turn: nextTurn,
        state: {
          dice: keepTurn ? 0 : dice,
          rolled: false,
          lastLog: won ? `🎉 فاز ${actor.name} باللعبة!` : logText,
        },
      };
      await persistRoom(nextRoom);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isLocalMode],
  );

  const handleRollDice = useCallback(async () => {
    if (!activeRoom || activeRoom.status !== 'playing' || activeRoom.state.rolled || !currentPlayer) return;
    setDiceSpinning(true);
    const val = Math.floor(Math.random() * 6) + 1;
    await new Promise((r) => setTimeout(r, 320));
    setDiceSpinning(false);

    const movable = getMovablePieces(currentPlayer, val);
    if (movable.length === 0) {
      const nextTurn = val === 6 ? activeRoom.current_turn : (activeRoom.current_turn + 1) % activeRoom.players.length;
      await persistRoom({
        ...activeRoom,
        current_turn: nextTurn,
        state: {
          dice: val,
          rolled: false,
          lastLog: `رمى ${currentPlayer.name} (${val}) — لا توجد حركة متاحة، انتقل الدور.`,
        },
      });
      return;
    }

    const updated: LudoRoomRow = {
      ...activeRoom,
      state: {
        dice: val,
        rolled: true,
        lastLog: `رمى ${currentPlayer.name} (${val}) — اختر قطعة لتحريكها`,
      },
    };
    await persistRoom(updated);
    // Auto-move if only 1 legal move for human player
    if (movable.length === 1 && !currentPlayer.isBot) {
      window.setTimeout(() => void performMove(updated, movable[0]), 380);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, currentPlayer, performMove]);

  // Automatic Bot AI turn in local quick-play
  useEffect(() => {
    if (!activeRoom || !isLocalMode || activeRoom.status !== 'playing' || !currentPlayer?.isBot) return undefined;
    const t = window.setTimeout(() => {
      if (!activeRoom.state.rolled) {
        void handleRollDice();
      } else {
        const movable = getMovablePieces(currentPlayer, activeRoom.state.dice);
        if (movable.length > 0) {
          // Prefer leaving base or advancing furthest piece
          const best = movable.sort((a, b) => currentPlayer.pieces[b] - currentPlayer.pieces[a])[0];
          void performMove(activeRoom, best);
        }
      }
    }, 680);
    return () => window.clearTimeout(t);
  }, [activeRoom, isLocalMode, currentPlayer, handleRollDice, performMove]);

  const movableForCurrent = useMemo(() => {
    if (!activeRoom || !currentPlayer || !activeRoom.state.rolled) return new Set<number>();
    return new Set(getMovablePieces(currentPlayer, activeRoom.state.dice));
  }, [activeRoom, currentPlayer]);

  // Map board coordinates -> occupying pieces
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
        <div className="rounded-3xl bg-gradient-to-l from-[#1C142B] via-[#101320] to-[#0D1A24] border border-amber-400/25 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold font-display text-white inline-flex items-center gap-2">
                <Dices className="w-6 h-6 text-[#F59E0B]" />
                <span>لودو موج لايف</span>
              </h1>
              <p className="text-xs text-slate-300">
                العب لودو أونلاين مع الأعضاء، ادعُ أصدقاءك، أو ابدأ مباراة فورية ضد البوت!
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleStartBotGame}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 text-slate-950 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>لعب سريع ضد البوت</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCreateOnlineRoom()}
              className="py-3.5 px-4 rounded-2xl bg-gradient-to-l from-[#F43F5E] to-[#E11D48] hover:brightness-110 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-rose-500/20"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء طاولة أونلاين</span>
            </button>
          </div>
        </div>

        {/* Open Online Tables */}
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
            <div className="rounded-2xl bg-[#0F121B] border border-white/[0.08] p-8 text-center text-xs text-slate-400">
              لا توجد طاولات مفتوحة حالياً — أنشئ أول طاولة أونلاين وادعُ أصدقاءك!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {rooms.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-2xl bg-[#0F121B] border border-white/[0.08] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{r.title}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {r.players.length}/4 لاعبين · {r.status === 'playing' ? 'جارية الآن' : 'بانتظار لاعبين'}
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
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  // ACTIVE LUDO BOARD
  const winner = activeRoom.winner_uid
    ? activeRoom.players.find((p) => p.uid === activeRoom.winner_uid)
    : null;

  return (
    <section className="max-w-lg mx-auto space-y-3 pb-10">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveRoom(null)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-bold text-white cursor-pointer"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>خروج</span>
        </button>

        <span className="text-xs font-bold text-[#FDE68A] truncate">{activeRoom.title}</span>

        <div className="flex items-center gap-1.5">
          {!isLocalMode && (
            <>
              <button
                type="button"
                onClick={() => {
                  void copyToClipboard(`${window.location.origin}/?tab=ludo&room=${activeRoom.id}`);
                  setCopiedId(true);
                  window.setTimeout(() => setCopiedId(false), 1800);
                }}
                className="px-2.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-[10px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>{copiedId ? 'نُسخ' : 'رابط'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInviteOpen((v) => !v)}
                className="px-2.5 py-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-[#FDE68A] inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                <span>دعوة</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Invite Friends Drawer */}
      {inviteOpen && !isLocalMode && (
        <div className="rounded-2xl bg-[#0F121B] border border-amber-400/30 p-3 space-y-2">
          <p className="text-xs font-bold text-[#FCD34D]">ادعُ صديقاً للطاولة مباشرة في الخاص:</p>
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

      {/* Waiting Room Bar */}
      {activeRoom.status === 'waiting' && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-400/30 p-3.5 flex items-center justify-between gap-3">
          <p className="text-xs text-[#FDE68A]">بانتظار انضمام لاعبين ({activeRoom.players.length}/4)...</p>
          <button
            type="button"
            onClick={() => {
              const nextPlayers = [...activeRoom.players, makePlayer('bot_1', 'روبوت موج', 'yellow', true)];
              void persistRoom({
                ...activeRoom,
                status: 'playing',
                players: nextPlayers,
                state: { dice: 0, rolled: false, lastLog: `بدأت اللعبة! دور ${nextPlayers[0].name}` },
              });
            }}
            className="px-3 py-1.5 rounded-xl bg-[#F59E0B] text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
          >
            ابدأ الآن مع بوت
          </button>
        </div>
      )}

      {/* Winner Celebration */}
      {winner && (
        <div className="rounded-2xl bg-gradient-to-l from-amber-500/25 via-rose-500/20 to-amber-500/25 border border-amber-300/60 p-4 text-center space-y-2">
          <Trophy className="w-8 h-8 text-[#FDE047] mx-auto" />
          <p className="text-base font-extrabold text-white">🎉 مبروك! فاز {winner.name}!</p>
          <button
            type="button"
            onClick={() => setActiveRoom(null)}
            className="px-5 py-2 rounded-xl bg-[#F59E0B] text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            العودة للصالة
          </button>
        </div>
      )}

      {/* Classic 15×15 Ludo Board */}
      <div
        className="aspect-square w-full rounded-2xl overflow-hidden border-2 border-amber-400/40 bg-[#181B26] shadow-2xl grid"
        style={{ gridTemplateColumns: 'repeat(15, minmax(0, 1fr))', gridTemplateRows: 'repeat(15, minmax(0, 1fr))' }}
      >
        {Array.from({ length: 15 * 15 }).map((_, cellIdx) => {
          const r = Math.floor(cellIdx / 15);
          const c = cellIdx % 15;
          const key = `${r},${c}`;
          const occupants = boardPiecesMap.get(key) || [];

          // 4 Colored corner bases
          let bgClass = 'bg-[#F4F1EA]/95 border-[0.5px] border-black/15';
          if (r < 6 && c < 6) bgClass = 'bg-emerald-600/90';
          else if (r < 6 && c > 8) bgClass = 'bg-amber-400/95';
          else if (r > 8 && c < 6) bgClass = 'bg-rose-500/95';
          else if (r > 8 && c > 8) bgClass = 'bg-sky-500/95';
          else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) bgClass = 'bg-gradient-to-br from-amber-400 via-rose-500 to-sky-500';
          else if (r === 7 && c >= 1 && c <= 5) bgClass = 'bg-rose-400/80';
          else if (c === 7 && r >= 1 && r <= 5) bgClass = 'bg-emerald-400/80';
          else if (r === 7 && c >= 9 && c <= 13) bgClass = 'bg-amber-300/90';
          else if (c === 7 && r >= 9 && r <= 13) bgClass = 'bg-sky-400/80';

          const globalIdx = OUTER_TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
          const isSafe = globalIdx >= 0 && SAFE_GLOBAL_INDICES.has(globalIdx);

          return (
            <div
              key={key}
              className={`relative flex items-center justify-center ${bgClass}`}
            >
              {isSafe && occupants.length === 0 && (
                <Star className="w-2.5 h-2.5 text-slate-700/60" />
              )}
              {r === 7 && c === 7 && (
                <Crown className="w-3.5 h-3.5 text-white drop-shadow" />
              )}
              {occupants.map((occ, oi) => {
                const isMovable =
                  isMyTurn && occ.pIdx === activeRoom.current_turn && movableForCurrent.has(occ.idx);
                return (
                  <button
                    key={`${occ.color}-${occ.idx}-${oi}`}
                    type="button"
                    disabled={!isMovable}
                    onClick={() => isMovable && void performMove(activeRoom, occ.idx)}
                    className={`w-[78%] h-[78%] rounded-full border-2 border-white shadow-md ${COLOR_META[occ.color].bg} ${
                      isMovable ? 'ring-2 ring-yellow-300 animate-bounce cursor-pointer z-20' : ''
                    }`}
                  />
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Turn Status + Base Pieces + Dice Controller */}
      <div className="rounded-2xl bg-[#0F121B] border border-white/[0.1] p-3.5 space-y-3">
        <p className="text-xs font-bold text-center text-[#FDE68A]">{activeRoom.state.lastLog}</p>

        {/* Players Base Pieces Selector */}
        <div className="grid grid-cols-2 gap-2">
          {activeRoom.players.map((p, pIdx) => {
            const isTurn = pIdx === activeRoom.current_turn && activeRoom.status === 'playing';
            const inBase = p.pieces
              .map((pos, idx) => ({ pos, idx }))
              .filter((x) => x.pos === -1);
            const canSpawn = isMyTurn && isTurn && activeRoom.state.rolled && activeRoom.state.dice === 6 && inBase.length > 0;
            return (
              <div
                key={p.uid}
                className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${
                  isTurn ? `${COLOR_META[p.color].soft} ${COLOR_META[p.color].border}` : 'bg-black/30 border-white/[0.06]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-white truncate">{p.name}</p>
                  <p className="text-[9px] text-slate-400">
                    {p.pieces.filter((x) => x === 57).length}/4 نهائي · {inBase.length} بالقاعدة
                  </p>
                </div>
                {canSpawn && (
                  <button
                    type="button"
                    onClick={() => void performMove(activeRoom, inBase[0].idx)}
                    className="px-2 py-1 rounded-lg bg-[#F59E0B] text-slate-950 text-[10px] font-extrabold cursor-pointer shrink-0 animate-pulse"
                  >
                    إخراج
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Dice Roll Button */}
        <button
          type="button"
          disabled={!isMyTurn || activeRoom.state.rolled || diceSpinning}
          onClick={() => void handleRollDice()}
          className="w-full py-3 rounded-2xl bg-gradient-to-l from-[#F59E0B] via-[#F43F5E] to-[#E11D48] hover:brightness-110 disabled:opacity-45 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-rose-500/20"
        >
          <Dices className={`w-5 h-5 ${diceSpinning ? 'animate-spin' : ''}`} />
          <span>
            {diceSpinning
              ? 'جاري رمي النرد...'
              : activeRoom.state.rolled
                ? `الرقم: ${activeRoom.state.dice} — اختر قطعة`
                : isMyTurn
                  ? 'ارمِ النرد الآن!'
                  : `انتظر دور ${currentPlayer?.name || '...'}`}
          </span>
        </button>
      </div>
    </section>
  );
}
