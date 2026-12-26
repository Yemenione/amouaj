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

    const totalCoins = Number(session.metadata?.totalCoins || 0);
    const priceUsd = Number(session.metadata?.priceUsd || (session.amount_total ? session.amount_total / 100 : 0));

    return sendJson(res, 200, {
      paid: true,
      uid: session.client_reference_id || session.metadata?.uid || '',
      packageId: session.metadata?.packageId || '',
      totalCoins,
      priceUsd,
    });
  } catch {
    return sendJson(res, 500, { error: 'تعذر التحقق من عملية الدفع.' });
  }
}
