import type { IncomingMessage, ServerResponse } from 'http';

const DAILY_REWARDS = [10, 15, 20, 25, 35, 50, 100];

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function getUtcDateKey(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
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
  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) {
    return sendJson(res, 401, { error: 'رمز الجلسة غير صالح.' });
  }

  const base = supabaseUrl.replace(/\/$/, '');

  try {
    const authRes = await fetch(`${base}/auth/v1/user`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!authRes.ok) {
      return sendJson(res, 401, { error: 'انتهت الجلسة. سجّل الدخول مجدداً.' });
    }
    const authUser = (await authRes.json()) as { id?: string };
    const uid = authUser.id;
    if (!uid) {
      return sendJson(res, 401, { error: 'تعذر التحقق من هوية الحساب.' });
    }

    const adminHeaders = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    };

    const today = getUtcDateKey(0);
    const recentIds = Array.from({ length: 7 }, (_, i) => `checkin-${uid}-${getUtcDateKey(-i)}`);
    const idsFilter = recentIds.map((id) => encodeURIComponent(id)).join(',');

    const existingRes = await fetch(
      `${base}/rest/v1/transactions?id=in.(${idsFilter})&select=id`,
      { headers: adminHeaders },
    );
    const existingRows = existingRes.ok ? ((await existingRes.json()) as Array<{ id: string }>) : [];
    const claimedSet = new Set(existingRows.map((r) => r.id));

    const claimedToday = claimedSet.has(`checkin-${uid}-${today}`);

    // Compute consecutive streak ending today (if claimed) or yesterday (if not yet claimed today)
    let streak = 0;
    const startOffset = claimedToday ? 0 : 1;
    for (let i = startOffset; i < 7; i++) {
      if (claimedSet.has(`checkin-${uid}-${getUtcDateKey(-i)}`)) {
        streak += 1;
      } else {
        break;
      }
    }

    const nextDayIndex = claimedToday ? Math.max(0, (streak - 1) % 7) : streak % 7;
    const todayReward = DAILY_REWARDS[nextDayIndex];

    if (req.method === 'GET') {
      return sendJson(res, 200, {
        claimedToday,
        streak,
        todayReward,
        rewards: DAILY_REWARDS,
      });
    }

    if (claimedToday) {
      return sendJson(res, 200, {
        alreadyClaimed: true,
        claimedToday: true,
        streak,
        todayReward,
        rewards: DAILY_REWARDS,
      });
    }

    // Fetch user record
    const userRes = await fetch(
      `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id,display_name,coins&limit=1`,
      { headers: adminHeaders },
    );
    const userRows = userRes.ok
      ? ((await userRes.json()) as Array<{ id: string; display_name?: string; coins?: number }>)
      : [];
    const user = userRows[0];
    if (!user) {
      return sendJson(res, 404, { error: 'لم يتم العثور على الحساب.' });
    }

    const newStreak = streak >= 7 ? 1 : streak + 1;
    const rewardCoins = DAILY_REWARDS[(newStreak - 1) % 7];
    const txId = `checkin-${uid}-${today}`;

    // Atomic idempotency insert via PK constraint on transactions.id
    const insertRes = await fetch(`${base}/rest/v1/transactions`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: txId,
        owner_id: uid,
        owner_name: user.display_name || 'عضو',
        type: 'topup',
        amount_coins: rewardCoins,
        amount_usd: 0,
        description: `مكافأة الدخول اليومي (اليوم ${newStreak})`,
        status: 'completed',
      }),
    });

    if (!insertRes.ok) {
      return sendJson(res, 200, {
        alreadyClaimed: true,
        claimedToday: true,
        streak,
        todayReward: rewardCoins,
        rewards: DAILY_REWARDS,
      });
    }

    const nextCoins = Number(user.coins || 0) + rewardCoins;
    await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({ coins: nextCoins, updated_at: new Date().toISOString() }),
    });

    return sendJson(res, 200, {
      claimed: true,
      claimedToday: true,
      streak: newStreak,
      rewardCoins,
      todayReward: rewardCoins,
      coins: nextCoins,
      rewards: DAILY_REWARDS,
    });
  } catch {
    return sendJson(res, 500, { error: 'تعذر معالجة مكافأة الدخول اليومي.' });
  }
}
