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

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return sendJson(res, 503, { error: 'STRIPE_SECRET_KEY not configured' });
  }

  const sessionId = String(req.body?.sessionId || '');
  if (!sessionId || !sessionId.startsWith('cs_')) {
    return sendJson(res, 400, { error: 'معرّف جلسة Stripe غير صالح.' });
  }

  try {
    const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const session = (await stripeRes.json()) as {
      payment_status?: string;
      client_reference_id?: string;
      amount_total?: number;
      metadata?: Record<string, string>;
    };

    if (!stripeRes.ok || session.payment_status !== 'paid') {
      return sendJson(res, 402, { error: 'لم تكتمل عملية الدفع بعد.' });
    }

    const uid = session.client_reference_id || session.metadata?.uid || '';
    const totalCoins = Number(session.metadata?.totalCoins || 0);
    const priceUsd = Number(session.metadata?.priceUsd || (session.amount_total ? session.amount_total / 100 : 0));

    // If SUPABASE_SERVICE_ROLE_KEY is configured, credit coins atomically on the server
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supabaseUrl && serviceRoleKey && uid && totalCoins > 0) {
      const base = supabaseUrl.replace(/\/$/, '');
      const headers = {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      };

      // Idempotency check in stripe_sessions
      const existingRes = await fetch(
        `${base}/rest/v1/stripe_sessions?id=eq.${encodeURIComponent(sessionId)}&select=id&limit=1`,
        { headers },
      );
      const existingRows = existingRes.ok ? ((await existingRes.json()) as Array<{ id: string }>) : [];
      if (existingRows.length > 0) {
        return sendJson(res, 200, {
          paid: true,
          uid,
          packageId: session.metadata?.packageId || '',
          totalCoins,
          priceUsd,
          creditedServerSide: true,
          alreadyCredited: true,
        });
      }

      // Fetch current user balance
      const userRes = await fetch(
        `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id,display_name,coins,is_verified&limit=1`,
        { headers },
      );
      const userRows = userRes.ok
        ? ((await userRes.json()) as Array<{ id: string; display_name?: string; coins?: number; is_verified?: boolean }>)
        : [];
      const user = userRows[0];
      if (user) {
        // Record session first to guarantee idempotency
        const insertSessionRes = await fetch(`${base}/rest/v1/stripe_sessions`, {
          method: 'POST',
          headers: { ...headers, Prefer: 'return=minimal' },
          body: JSON.stringify({
            id: sessionId,
            uid,
            coins_credited: totalCoins,
            amount_usd: priceUsd,
          }),
        });
        if (insertSessionRes.ok) {
          const nextCoins = Number(user.coins || 0) + totalCoins;
          const newlyVerified = !user.is_verified;
          await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
            method: 'PATCH',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({
              coins: nextCoins,
              is_verified: true,
              updated_at: new Date().toISOString(),
            }),
          });
          await fetch(`${base}/rest/v1/transactions`, {
            method: 'POST',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({
              id: `stripe-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              owner_id: uid,
              owner_name: user.display_name || 'عضو',
              type: 'topup',
              amount_coins: totalCoins,
              amount_usd: priceUsd,
              description: `شحن Stripe (${totalCoins} عملة)`,
              status: 'completed',
            }),
          });
          if (newlyVerified) {
            const threadId = ['official_mawj', uid].sort().join('__');
            const dmText = `✅ تهانينا ${user.display_name || ''}! تم توثيق حسابك تلقائياً بعلامة التوثيق الرسمية بعد أول عملية شحن في موج لايف. شكراً لدعمك!`;
            await fetch(`${base}/rest/v1/dm_threads`, {
              method: 'POST',
              headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
              body: JSON.stringify({
                id: threadId,
                participant_uids: ['official_mawj', uid],
                participant_map: {
                  official_mawj: {
                    uid: 'official_mawj',
                    displayName: 'إدارة موج لايف',
                    username: 'mawj_official',
                    photoURL: '/logo-sm.jpg',
                    vipTier: 'emperor',
                    isVerified: true,
                  },
                  [uid]: {
                    uid,
                    displayName: user.display_name || 'عضو',
                  },
                },
                last_message: dmText.slice(0, 140),
                last_sender_id: 'official_mawj',
                updated_at: new Date().toISOString(),
              }),
            });
            await fetch(`${base}/rest/v1/dm_messages`, {
              method: 'POST',
              headers: { ...headers, Prefer: 'return=minimal' },
              body: JSON.stringify({
                id: `verify-dm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                thread_id: threadId,
                sender_id: 'official_mawj',
                sender_name: 'إدارة موج لايف',
                text: dmText,
              }),
            });
          }
          return sendJson(res, 200, {
            paid: true,
            uid,
            packageId: session.metadata?.packageId || '',
            totalCoins,
            priceUsd,
            creditedServerSide: true,
            alreadyCredited: false,
            coins: nextCoins,
            verified: true,
          });
        }
      }
    }

    return sendJson(res, 200, {
      paid: true,
      uid,
      packageId: session.metadata?.packageId || '',
      totalCoins,
      priceUsd,
      creditedServerSide: false,
    });
  } catch {
    return sendJson(res, 500, { error: 'تعذر التحقق من عملية الدفع.' });
  }
}
