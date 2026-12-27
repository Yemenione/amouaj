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
      return sendJson(res, 403, { error: 'هذه الصلاحية لإدارة موج لايف فقط.' });
    }

    const title = String(req.body?.title || '').trim().slice(0, 120);
    const body = String(req.body?.body || '').trim().slice(0, 320);
    const scope = String(req.body?.scope || 'all');
    const targetInput = String(req.body?.targetId || '')
      .trim()
      .replace(/^(id:|#)/i, '')
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .trim();

    if (!title) {
      return sendJson(res, 400, { error: 'اكتب عنوان الإشعار أولاً.' });
    }

    let targetUid: string | null = null;
    if (scope === 'user') {
      if (!targetInput) {
        return sendJson(res, 400, { error: 'أدخل رقم ID العضو المستهدف.' });
      }
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetInput);
      const isNumeric = /^\d+$/.test(targetInput);
      if (!isUuid && !isNumeric) {
        return sendJson(res, 400, { error: 'أدخل رقم ID صحيح (مثال: 710233).' });
      }
      const filter = isUuid
        ? `id=eq.${encodeURIComponent(targetInput)}`
        : `numeric_id=eq.${encodeURIComponent(targetInput)}`;
      const userRes = await fetch(
        `${base}/rest/v1/users?${filter}&select=id,display_name&limit=1`,
        { headers: adminHeaders },
      );
      const rows = userRes.ok ? ((await userRes.json()) as Array<{ id: string; display_name?: string }>) : [];
      if (!rows[0]) {
        return sendJson(res, 404, { error: `لم يتم العثور على عضو برقم ID: ${targetInput}` });
      }
      targetUid = rows[0].id;
    }

    const id = `adm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const insertRes = await fetch(`${base}/rest/v1/app_notifications`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id,
        target_uid: targetUid,
        sender_label: 'إدارة موج لايف',
        title,
        body,
        kind: 'admin',
      }),
    });

    if (!insertRes.ok) {
      return sendJson(res, 500, { error: 'تعذر إرسال الإشعار.' });
    }

    // Also deliver directly as a Private DM Message from "إدارة موج لايف" into the user's Inbox
    if (targetUid) {
      const threadId = ['official_mawj', targetUid].sort().join('__');
      const dmText = body ? `${title}\n${body}` : title;
      const nowIso = new Date().toISOString();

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
          updated_at: nowIso,
        }),
      });

      await fetch(`${base}/rest/v1/dm_messages`, {
        method: 'POST',
        headers: { ...adminHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          id: `adm-dm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          thread_id: threadId,
          sender_id: 'official_mawj',
          sender_name: 'إدارة موج لايف',
          text: dmText,
        }),
      });
    }

    return sendJson(res, 200, { ok: true, id, targetUid });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء إرسال الإشعار.' });
  }
}
