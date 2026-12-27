import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

interface LudoPlayer {
  uid: string;
  name: string;
  isBot?: boolean;
}

interface LudoRoomDb {
  id: string;
  host_id: string;
  status: 'waiting' | 'playing' | 'finished';
  players: LudoPlayer[];
  winner_uid: string | null;
  stake: number | null;
  pot: number | null;
  paid_uids: string[] | null;
  settled: boolean | null;
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return sendJson(res, 503, { error: 'إعدادات الخادم غير مكتملة.' });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return sendJson(res, 401, { error: 'يلزم تسجيل الدخول.' });
  }

  const base = supabaseUrl.replace(/\/$/, '');
  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  try {
    const accessToken = authHeader.slice(7).trim();
    const authRes = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${accessToken}` },
    });
    if (!authRes.ok) {
      return sendJson(res, 401, { error: 'انتهت الجلسة. سجّل الدخول مجدداً.' });
    }
    const authUser = (await authRes.json()) as { id?: string };
    const uid = authUser.id;
    if (!uid) {
      return sendJson(res, 401, { error: 'تعذر التحقق من هوية الحساب.' });
    }

    const mode = String(req.body?.mode || '').trim();
    const roomId = String(req.body?.roomId || '').trim();
    if (!roomId || !/^[a-zA-Z0-9_-]{3,64}$/.test(roomId)) {
      return sendJson(res, 400, { error: 'معرّف الطاولة غير صالح.' });
    }

    const roomRes = await fetch(
      `${base}/rest/v1/ludo_rooms?id=eq.${encodeURIComponent(roomId)}&select=id,host_id,status,players,winner_uid,stake,pot,paid_uids,settled&limit=1`,
      { headers: adminHeaders },
    );
    const roomRows = roomRes.ok ? ((await roomRes.json()) as LudoRoomDb[]) : [];
    const room = roomRows[0];
    if (!room) {
      return sendJson(res, 404, { error: 'لم يتم العثور على طاولة اللودو.' });
    }

    const stake = Math.max(0, Math.floor(Number(room.stake || 0)));
    const pot = Math.max(0, Math.floor(Number(room.pot || 0)));
    const paidUids = Array.isArray(room.paid_uids) ? room.paid_uids.filter(Boolean) : [];
    const players = Array.isArray(room.players) ? room.players : [];

    // Helper: read user's game_coins
    const getUserCoins = async (targetUid: string): Promise<number | null> => {
      const uRes = await fetch(
        `${base}/rest/v1/users?id=eq.${encodeURIComponent(targetUid)}&select=id,game_coins&limit=1`,
        { headers: adminHeaders },
      );
      if (!uRes.ok) return null;
      const rows = (await uRes.json()) as Array<{ id: string; game_coins?: number | null }>;
      if (!rows[0]) return null;
      return Math.max(0, Math.floor(Number(rows[0].game_coins ?? 1000)));
    };

    // MODE 1: Lock player's stake into the room pot
    if (mode === 'join-stake') {
      if (stake === 0) {
        const coins = (await getUserCoins(uid)) ?? 0;
        return sendJson(res, 200, { ok: true, gameCoins: coins, pot, paidUids });
      }
      if (paidUids.includes(uid)) {
        const coins = (await getUserCoins(uid)) ?? 0;
        return sendJson(res, 200, { ok: true, alreadyPaid: true, gameCoins: coins, pot, paidUids });
      }
      if (room.status === 'finished') {
        return sendJson(res, 400, { error: 'انتهت هذه الطاولة بالفعل.' });
      }

      const currentCoins = await getUserCoins(uid);
      if (currentCoins === null) {
        return sendJson(res, 404, { error: 'لم يتم العثور على الحساب.' });
      }
      if (currentCoins < stake) {
        return sendJson(res, 400, {
          error: `رصيد فضة اللعب غير كافٍ. المطلوب ${stake.toLocaleString('en-US')} فضة.`,
        });
      }

      const nextCoins = currentCoins - stake;
      const deductRes = await fetch(
        `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&game_coins=gte.${stake}`,
        {
          method: 'PATCH',
          headers: { ...adminHeaders, Prefer: 'return=representation' },
          body: JSON.stringify({ game_coins: nextCoins, updated_at: new Date().toISOString() }),
        },
      );
      const updatedUsers = deductRes.ok ? ((await deductRes.json()) as Array<{ id: string }>) : [];
      if (updatedUsers.length === 0) {
        return sendJson(res, 409, { error: 'رصيد فضة اللعب غير كافٍ أو حدث تعارض.' });
      }

      const nextPaid = [...paidUids, uid];
      const nextPot = pot + stake;
      await fetch(`${base}/rest/v1/ludo_rooms?id=eq.${encodeURIComponent(roomId)}`, {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          paid_uids: nextPaid,
          pot: nextPot,
          updated_at: new Date().toISOString(),
        }),
      });

      return sendJson(res, 200, { ok: true, gameCoins: nextCoins, pot: nextPot, paidUids: nextPaid });
    }

    // MODE 2: Refund stake if leaving a waiting room before the match starts
    if (mode === 'leave-refund') {
      if (room.status !== 'waiting' || room.settled || stake === 0 || !paidUids.includes(uid)) {
        return sendJson(res, 200, { ok: true, refunded: 0 });
      }
      const currentCoins = (await getUserCoins(uid)) ?? 0;
      const nextCoins = currentCoins + stake;
      const nextPaid = paidUids.filter((id) => id !== uid);
      const nextPot = Math.max(0, pot - stake);

      await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({ game_coins: nextCoins, updated_at: new Date().toISOString() }),
      });

      await fetch(`${base}/rest/v1/ludo_rooms?id=eq.${encodeURIComponent(roomId)}`, {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          paid_uids: nextPaid,
          pot: nextPot,
          updated_at: new Date().toISOString(),
        }),
      });

      return sendJson(res, 200, { ok: true, refunded: stake, gameCoins: nextCoins, pot: nextPot });
    }

    // MODE 3: Settle finished match and award pot atomically to winner
    if (mode === 'settle') {
      if (room.status !== 'finished') {
        return sendJson(res, 400, { error: 'المباراة لم تنتهِ بعد.' });
      }
      if (room.settled) {
        return sendJson(res, 200, { ok: true, settled: true, alreadySettled: true, awarded: 0 });
      }

      const winnerUid = room.winner_uid;
      const winnerObj = winnerUid ? players.find((p) => p.uid === winnerUid) : null;
      if (!winnerUid || !winnerObj) {
        return sendJson(res, 400, { error: 'لا يوجد فائز مسجّل.' });
      }

      // Atomic lock: only transition settled false -> true once
      const lockRes = await fetch(
        `${base}/rest/v1/ludo_rooms?id=eq.${encodeURIComponent(roomId)}&settled=eq.false`,
        {
          method: 'PATCH',
          headers: { ...adminHeaders, Prefer: 'return=representation' },
          body: JSON.stringify({ settled: true, updated_at: new Date().toISOString() }),
        },
      );
      const lockedRows = lockRes.ok ? ((await lockRes.json()) as Array<{ id: string }>) : [];
      if (lockedRows.length === 0) {
        return sendJson(res, 200, { ok: true, settled: true, alreadySettled: true, awarded: 0 });
      }

      let awarded = 0;
      let winnerCoins: number | undefined;
      if (pot > 0 && !winnerObj.isBot) {
        const cur = await getUserCoins(winnerUid);
        if (cur !== null) {
          awarded = pot;
          winnerCoins = cur + pot;
          await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(winnerUid)}`, {
            method: 'PATCH',
            headers: { ...adminHeaders, Prefer: 'return=minimal' },
            body: JSON.stringify({ game_coins: winnerCoins, updated_at: new Date().toISOString() }),
          });
        }
      }

      return sendJson(res, 200, {
        ok: true,
        settled: true,
        awarded,
        winnerUid,
        gameCoins: winnerUid === uid ? winnerCoins : undefined,
      });
    }

    return sendJson(res, 400, { error: 'وضع غير معروف.' });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء معالجة اقتصاد لعبة لودو.' });
  }
}
