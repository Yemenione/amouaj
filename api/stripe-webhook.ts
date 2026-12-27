import { createHmac, timingSafeEqual } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';

export const config = {
  api: {
    bodyParser: false,
  },
};

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function verifyStripeSignature(rawBody: Buffer, sigHeader: string, secret: string): boolean {
  const parts = sigHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!timestampPart || signatures.length === 0) return false;

  const timestamp = timestampPart.slice(2);
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;

  // Reject replayed webhooks older than 5 minutes
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - tsNum);
  if (ageSeconds > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');

  return signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, 'utf8');
    return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
  });
}

interface StripeWebhookEvent {
  type?: string;
  data?: {
    object?: {
      id?: string;
      payment_status?: string;
      client_reference_id?: string;
      amount_total?: number;
      metadata?: Record<string, string>;
    };
  };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!webhookSecret) {
    return sendJson(res, 503, { error: 'STRIPE_WEBHOOK_SECRET not configured' });
  }
  if (!supabaseUrl || !serviceRoleKey) {
    return sendJson(res, 503, { error: 'Supabase service credentials not configured' });
  }

  const sigHeader = req.headers['stripe-signature'];
  if (!sigHeader || typeof sigHeader !== 'string') {
    return sendJson(res, 400, { error: 'Missing stripe-signature header' });
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return sendJson(res, 400, { error: 'Failed to read request body' });
  }

  if (!verifyStripeSignature(rawBody, sigHeader, webhookSecret)) {
    return sendJson(res, 400, { error: 'Invalid Stripe signature' });
  }

  let event: StripeWebhookEvent;
  try {
    event = JSON.parse(rawBody.toString('utf8')) as StripeWebhookEvent;
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON payload' });
  }

  if (event.type !== 'checkout.session.completed') {
    return sendJson(res, 200, { received: true, ignored: true });
  }

  const session = event.data?.object;
  const sessionId = String(session?.id || '');
  if (!session || !sessionId.startsWith('cs_') || session.payment_status !== 'paid') {
    return sendJson(res, 200, { received: true, skipped: true });
  }

  const uid = session.client_reference_id || session.metadata?.uid || '';
  const totalCoins = Number(session.metadata?.totalCoins || 0);
  const priceUsd = Number(session.metadata?.priceUsd || (session.amount_total ? session.amount_total / 100 : 0));

  if (!uid || totalCoins <= 0) {
    return sendJson(res, 200, { received: true, skipped: 'missing metadata' });
  }

  try {
    const base = supabaseUrl.replace(/\/$/, '');
    const headers = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    };

    // Idempotency check against stripe_sessions
    const existingRes = await fetch(
      `${base}/rest/v1/stripe_sessions?id=eq.${encodeURIComponent(sessionId)}&select=id&limit=1`,
      { headers },
    );
    const existingRows = existingRes.ok ? ((await existingRes.json()) as Array<{ id: string }>) : [];
    if (existingRows.length > 0) {
      return sendJson(res, 200, { received: true, alreadyCredited: true });
    }

    const userRes = await fetch(
      `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id,display_name,coins,is_verified&limit=1`,
      { headers },
    );
    const userRows = userRes.ok
      ? ((await userRes.json()) as Array<{ id: string; display_name?: string; coins?: number; is_verified?: boolean }>)
      : [];
    const user = userRows[0];
    if (!user) {
      return sendJson(res, 200, { received: true, skipped: 'user not found' });
    }

    // Record session first to guarantee idempotency across webhook + return-URL verify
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

    if (!insertSessionRes.ok) {
      return sendJson(res, 200, { received: true, alreadyCredited: true });
    }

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
        id: `stripe-wh-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        owner_id: uid,
        owner_name: user.display_name || 'عضو',
        type: 'topup',
        amount_coins: totalCoins,
        amount_usd: priceUsd,
        description: `شحن Stripe مؤكد (${totalCoins} عملة)`,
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

    return sendJson(res, 200, { received: true, credited: true, coins: nextCoins, verified: true });
  } catch {
    return sendJson(res, 500, { error: 'Webhook processing failed' });
  }
}
