import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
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
  const accessToken = authHeader.slice(7).trim();

  const base = supabaseUrl.replace(/\/$/, '');
  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Verify caller identity & admin status
    const authRes = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${accessToken}` },
    });
    if (!authRes.ok) {
      return sendJson(res, 401, { error: 'انتهت الجلسة.' });
    }
    const authUser = (await authRes.json()) as { id?: string };
    if (!authUser.id) {
      return sendJson(res, 401, { error: 'تعذر التحقق من الهوية.' });
    }

    const adminCheck = await fetch(
      `${base}/rest/v1/app_admins?user_id=eq.${encodeURIComponent(authUser.id)}&select=user_id&limit=1`,
      { headers: adminHeaders },
    );
    const adminRows = adminCheck.ok ? ((await adminCheck.json()) as Array<{ user_id: string }>) : [];
    if (adminRows.length === 0) {
      return sendJson(res, 403, { error: 'هذه الصلاحية للمدير فقط.' });
    }

    // 2. Validate target user & duration
    const targetUid = String(req.body?.targetUid || '').trim();
    if (!targetUid) {
      return sendJson(res, 400, { error: 'معرّف المستخدم مطلوب.' });
    }
    if (targetUid === authUser.id) {
      return sendJson(res, 400, { error: 'لا يمكنك حظر حساب المدير الرئيسي.' });
    }

    const hours = Number(req.body?.hours ?? 0);
    const reason = String(req.body?.reason || '').trim().slice(0, 180) || null;

    let bannedUntil: string | null = null;
    if (hours === -1) {
      // Permanent ban (year 2099)
      bannedUntil = '2099-12-31T23:59:59.000Z';
    } else if (hours > 0) {
      bannedUntil = new Date(Date.now() + hours * 3_600_000).toISOString();
    }

    const patchRes = await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(targetUid)}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        banned_until: bannedUntil,
        ban_reason: bannedUntil ? reason || 'مخالفة قوانين الغرف الصوتية' : null,
        updated_at: new Date().toISOString(),
      }),
    });

    if (!patchRes.ok) {
      return sendJson(res, 500, { error: 'تعذر تحديث حالة الحظر.' });
    }

    // Deliver an official notice into the user's private DM Inbox from "إدارة موج لايف"
    const threadId = `official_mawj__${targetUid}`;
    const dmText =
      hours === 0
        ? '✅ تم فك الحظر عن حسابك من قِبل إدارة موج لايف. يمكنك الآن دخول الغرف الصوتية بحرية.'
        : hours === -1
          ? `⛔ تم حظر حسابك نهائياً من دخول الغرف الصوتية.\nالسبب: ${reason || 'مخالفة قوانين الغرف الصوتية'}`
          : `⚠️ تم منع حسابك مؤقتاً من دخول الغرف الصوتية لمدة ${hours >= 24 ? `${Math.round(hours / 24)} يوم` : `${hours} ساعة`}.\nالسبب: ${reason || 'مخالفة قوانين الغرف الصوتية'}`;

    await fetch(`${base}/rest/v1/dm_threads`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: threadId,
        participant_uids: ['official_mawj', targetUid],
        participant_map: {
          official_mawj: {
            uid: 'official_mawj',
            displayName: 'إدارة موج لايف',
            username: 'mawj_official',
            photoURL: '/logo-sm.jpg',
            vipTier: 'emperor',
            isVerified: true,
          },
          [targetUid]: {
            uid: targetUid,
            displayName: 'عضو',
          },
        },
        last_message: dmText.slice(0, 140),
        last_sender_id: 'official_mawj',
        updated_at: new Date().toISOString(),
      }),
    });

    await fetch(`${base}/rest/v1/dm_messages`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: `ban-dm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        thread_id: threadId,
        sender_id: 'official_mawj',
        sender_name: 'إدارة موج لايف',
        text: dmText,
      }),
    });

    return sendJson(res, 200, {
      ok: true,
      targetUid,
      bannedUntil,
      banReason: bannedUntil ? reason || 'مخالفة قوانين الغرف الصوتية' : null,
    });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء تنفيذ قرار الحظر.' });
  }
}
