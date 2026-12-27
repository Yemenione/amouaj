import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

type AdminRole = 'owner' | 'finance' | 'moderator' | 'support';

const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, string[]> = {
  owner: ['overview', 'rooms', 'users', 'bans', 'reports', 'payouts', 'gifts', 'golden_ids', 'trend', 'notify', 'admins'],
  finance: ['overview', 'payouts', 'golden_ids', 'trend', 'gifts'],
  moderator: ['overview', 'rooms', 'users', 'bans', 'reports'],
  support: ['overview', 'users', 'notify', 'reports'],
};

const VALID_ROLES = new Set<AdminRole>(['owner', 'finance', 'moderator', 'support']);
const VALID_PERMS = new Set([
  'overview',
  'rooms',
  'users',
  'bans',
  'reports',
  'payouts',
  'gifts',
  'golden_ids',
  'trend',
  'notify',
  'admins',
]);

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: Req, res: ServerResponse) {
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
    const callerUid = authUser.id;
    if (!callerUid) {
      return sendJson(res, 401, { error: 'تعذر التحقق من الهوية.' });
    }

    const adminCheck = await fetch(
      `${base}/rest/v1/app_admins?user_id=eq.${encodeURIComponent(callerUid)}&select=user_id,role&limit=1`,
      { headers: adminHeaders },
    );
    const adminRows = adminCheck.ok
      ? ((await adminCheck.json()) as Array<{ user_id: string; role?: string }>)
      : [];
    const caller = adminRows[0];
    if (!caller) {
      return sendJson(res, 403, { error: 'هذه الصلاحية للمدير فقط.' });
    }

    const mode = String(req.body?.mode || '').trim();

    // --- RBAC ADMIN MODERATORS ENDPOINTS (Owner Only) ---
    if (req.method === 'GET' || mode.startsWith('roles-')) {
      if (caller.role !== 'owner') {
        return sendJson(res, 403, { error: 'إدارة مشرفي اللوحة متاحة للمالك (Owner) فقط.' });
      }

      if (req.method === 'GET') {
        const listRes = await fetch(
          `${base}/rest/v1/app_admins?select=user_id,role,permissions,display_label,created_at&order=created_at.asc`,
          { headers: adminHeaders },
        );
        const rows = listRes.ok
          ? ((await listRes.json()) as Array<{
              user_id: string;
              role: AdminRole;
              permissions: string[];
              display_label?: string | null;
              created_at?: string;
            }>)
          : [];

        const ids = rows.map((r) => r.user_id).filter(Boolean);
        const userMap = new Map<
          string,
          { display_name?: string; numeric_id?: string | null; photo_url?: string | null }
        >();
        if (ids.length > 0) {
          const uRes = await fetch(
            `${base}/rest/v1/users?id=in.(${ids.map((id) => encodeURIComponent(id)).join(',')})&select=id,display_name,numeric_id,photo_url`,
            { headers: adminHeaders },
          );
          if (uRes.ok) {
            const users = (await uRes.json()) as Array<{
              id: string;
              display_name?: string;
              numeric_id?: string | null;
              photo_url?: string | null;
            }>;
            users.forEach((u) => userMap.set(u.id, u));
          }
        }

        return sendJson(res, 200, {
          admins: rows.map((r) => {
            const u = userMap.get(r.user_id);
            return {
              userId: r.user_id,
              role: r.role,
              permissions: Array.isArray(r.permissions)
                ? r.permissions
                : ROLE_DEFAULT_PERMISSIONS[r.role] || [],
              displayLabel: r.display_label || '',
              displayName: u?.display_name || 'مشرف',
              numericId: u?.numeric_id || '',
              photoUrl: u?.photo_url || '',
              createdAt: r.created_at || '',
              isSelf: r.user_id === callerUid,
            };
          }),
        });
      }

      if (mode === 'roles-add') {
        const numericId = String(req.body?.numericId || '').replace(/\D/g, '').trim();
        const roleRaw = String(req.body?.role || 'moderator').trim() as AdminRole;
        const role: AdminRole = VALID_ROLES.has(roleRaw) ? roleRaw : 'moderator';
        const rawPerms = Array.isArray(req.body?.permissions)
          ? (req.body?.permissions as string[]).filter((p) => VALID_PERMS.has(p))
          : ROLE_DEFAULT_PERMISSIONS[role];
        const permissions = role === 'owner' ? ROLE_DEFAULT_PERMISSIONS.owner : rawPerms;
        const displayLabel = String(req.body?.displayLabel || '').trim().slice(0, 60);

        if (!/^\d{3,10}$/.test(numericId)) {
          return sendJson(res, 400, { error: 'أدخل رقم ID صحيح للمستخدم.' });
        }

        const targetRes = await fetch(
          `${base}/rest/v1/users?numeric_id=eq.${encodeURIComponent(numericId)}&select=id,display_name,numeric_id&limit=1`,
          { headers: adminHeaders },
        );
        const targets = targetRes.ok
          ? ((await targetRes.json()) as Array<{ id: string; display_name?: string; numeric_id?: string }>)
          : [];
        const target = targets[0];
        if (!target) {
          return sendJson(res, 404, { error: `لم يتم العثور على مستخدم برقم ID: ${numericId}` });
        }

        const upsertRes = await fetch(`${base}/rest/v1/app_admins?on_conflict=user_id`, {
          method: 'POST',
          headers: { ...adminHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            user_id: target.id,
            role,
            permissions,
            display_label: displayLabel || null,
            added_by: callerUid,
          }),
        });
        if (!upsertRes.ok) {
          return sendJson(res, 500, { error: 'تعذر تعيين المشرف.' });
        }

        return sendJson(res, 200, {
          ok: true,
          userId: target.id,
          displayName: target.display_name || 'مشرف',
          numericId: target.numeric_id || numericId,
          role,
          permissions,
        });
      }

      if (mode === 'roles-update') {
        const targetUid = String(req.body?.userId || '').trim();
        const roleRaw = String(req.body?.role || 'moderator').trim() as AdminRole;
        const role: AdminRole = VALID_ROLES.has(roleRaw) ? roleRaw : 'moderator';
        if (!targetUid) return sendJson(res, 400, { error: 'معرّف المشرف مطلوب.' });
        if (targetUid === callerUid && role !== 'owner') {
          return sendJson(res, 400, { error: 'لا يمكنك خفض صلاحية حسابك كمالك.' });
        }
        const rawPerms = Array.isArray(req.body?.permissions)
          ? (req.body?.permissions as string[]).filter((p) => VALID_PERMS.has(p))
          : ROLE_DEFAULT_PERMISSIONS[role];
        const permissions = role === 'owner' ? ROLE_DEFAULT_PERMISSIONS.owner : rawPerms;

        const patchRes = await fetch(
          `${base}/rest/v1/app_admins?user_id=eq.${encodeURIComponent(targetUid)}`,
          {
            method: 'PATCH',
            headers: { ...adminHeaders, Prefer: 'return=minimal' },
            body: JSON.stringify({ role, permissions }),
          },
        );
        if (!patchRes.ok) return sendJson(res, 500, { error: 'تعذر تحديث الصلاحيات.' });
        return sendJson(res, 200, { ok: true });
      }

      if (mode === 'roles-remove') {
        const targetUid = String(req.body?.userId || '').trim();
        if (!targetUid) return sendJson(res, 400, { error: 'معرّف المشرف مطلوب.' });
        if (targetUid === callerUid) {
          return sendJson(res, 400, { error: 'لا يمكنك إزالة حسابك الشخصي من الإدارة.' });
        }
        const delRes = await fetch(
          `${base}/rest/v1/app_admins?user_id=eq.${encodeURIComponent(targetUid)}&role=neq.owner`,
          {
            method: 'DELETE',
            headers: { ...adminHeaders, Prefer: 'return=minimal' },
          },
        );
        if (!delRes.ok) return sendJson(res, 500, { error: 'تعذر إزالة المشرف.' });
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 400, { error: 'عملية غير معروفة.' });
    }

    // --- BAN / UNBAN USER FROM VOICE ROOMS ---
    const targetUid = String(req.body?.targetUid || '').trim();
    if (!targetUid) {
      return sendJson(res, 400, { error: 'معرّف المستخدم مطلوب.' });
    }
    if (targetUid === callerUid) {
      return sendJson(res, 400, { error: 'لا يمكنك حظر حساب المدير الرئيسي.' });
    }

    const hours = Number(req.body?.hours ?? 0);
    const reason = String(req.body?.reason || '').trim().slice(0, 180) || null;

    let bannedUntil: string | null = null;
    if (hours === -1) {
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

    const threadId = ['official_mawj', targetUid].sort().join('__');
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
    return sendJson(res, 500, { error: 'حدث خطأ أثناء تنفيذ طلب الإدارة.' });
  }
}
