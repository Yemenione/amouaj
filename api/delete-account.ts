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
    return sendJson(res, 503, { error: 'إعدادات الخادم غير مكتملة لحذف الحساب.' });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return sendJson(res, 401, { error: 'يلزم تسجيل الدخول لحذف الحساب.' });
  }
  const accessToken = authHeader.slice(7).trim();
  if (!accessToken) {
    return sendJson(res, 401, { error: 'رمز الجلسة غير صالح.' });
  }

  const base = supabaseUrl.replace(/\/$/, '');

  try {
    // 1. Verify caller identity via Supabase Auth using their own JWT
    const userRes = await fetch(`${base}/auth/v1/user`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!userRes.ok) {
      return sendJson(res, 401, { error: 'انتهت الجلسة. سجّل الدخول ثم أعد المحاولة.' });
    }
    const authUser = (await userRes.json()) as { id?: string; email?: string };
    const uid = authUser.id;
    if (!uid) {
      return sendJson(res, 401, { error: 'تعذر التحقق من هوية الحساب.' });
    }

    const adminHeaders = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    };

    // 2. Protect app_admins from accidental self-deletion
    const adminCheckRes = await fetch(
      `${base}/rest/v1/app_admins?user_id=eq.${encodeURIComponent(uid)}&select=user_id&limit=1`,
      { headers: adminHeaders },
    );
    const adminRows = adminCheckRes.ok ? ((await adminCheckRes.json()) as Array<{ user_id: string }>) : [];
    if (adminRows.length > 0) {
      return sendJson(res, 403, { error: 'لا يمكن حذف حساب المدير الرئيسي من الواجهة.' });
    }

    // 3. Remove public profile & clean up user-owned live rooms
    await fetch(`${base}/rest/v1/live_rooms?host_id=eq.${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });

    // 4. Permanently delete Supabase Auth account
    const delAuthRes = await fetch(`${base}/auth/v1/admin/users/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers: adminHeaders,
    });
    if (!delAuthRes.ok) {
      return sendJson(res, 500, { error: 'تعذر حذف بيانات الدخول بالكامل. تواصل مع الدعم.' });
    }

    return sendJson(res, 200, { deleted: true });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء حذف الحساب.' });
  }
}
