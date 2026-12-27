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
