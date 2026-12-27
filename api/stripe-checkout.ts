import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

const PACKAGES: Record<string, { label: string; coins: number; bonusCoins: number; priceUsd: number }> = {
  'pack-sm': { label: 'باقة البداية', coins: 500, bonusCoins: 50, priceUsd: 4.99 },
  'pack-md': { label: 'الباقة الشائعة', coins: 2000, bonusCoins: 250, priceUsd: 18.99 },
  'pack-lg': { label: 'باقة الداعمين', coins: 5500, bonusCoins: 800, priceUsd: 49.99 },
  'pack-xl': { label: 'باقة النخبة', coins: 12000, bonusCoins: 2400, priceUsd: 99.99 },
};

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
    return sendJson(res, 503, {
      code: 'STRIPE_NOT_CONFIGURED',
      error: 'مفتاح STRIPE_SECRET_KEY غير مضاف بعد في إعدادات Vercel.',
    });
  }

  const body = req.body || {};
  const packageId = String(body.packageId || '');
  const uid = String(body.uid || '');
  const origin = String(body.origin || 'https://www.maoouj.space').replace(/\/$/, '');
  const embedded = body.embedded !== false;

  const pack = PACKAGES[packageId];
  if (!pack || !uid) {
    return sendJson(res, 400, { error: 'بيانات الباقة أو المستخدم غير مكتملة.' });
  }

  const totalCoins = pack.coins + pack.bonusCoins;
  const unitAmountCents = Math.round(pack.priceUsd * 100);

  const params = new URLSearchParams();
  params.set('mode', 'payment');
  if (embedded) {
    params.set('ui_mode', 'embedded');
    params.set('return_url', `${origin}/?stripe_session_id={CHECKOUT_SESSION_ID}&pack_id=${encodeURIComponent(packageId)}`);
  } else {
    params.set('success_url', `${origin}/?stripe_session_id={CHECKOUT_SESSION_ID}&pack_id=${encodeURIComponent(packageId)}`);
    params.set('cancel_url', `${origin}/?stripe_canceled=1`);
  }
  params.set('client_reference_id', uid);
  params.set('metadata[uid]', uid);
  params.set('metadata[packageId]', packageId);
  params.set('metadata[totalCoins]', String(totalCoins));
  params.set('metadata[priceUsd]', String(pack.priceUsd));
  params.set('line_items[0][quantity]', '1');
  params.set('line_items[0][price_data][currency]', 'usd');
  params.set('line_items[0][price_data][unit_amount]', String(unitAmountCents));
  params.set('line_items[0][price_data][product_data][name]', `موج لايف — ${pack.label} (${totalCoins.toLocaleString('en-US')} عملة)`);

  try {
    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const data = (await stripeRes.json()) as {
      id?: string;
      url?: string;
      client_secret?: string;
      error?: { message?: string };
    };
    if (!stripeRes.ok || (embedded ? !data.client_secret : !data.url)) {
      return sendJson(res, 502, { error: data.error?.message || 'تعذر إنشاء جلسة الدفع في Stripe.' });
    }
    return sendJson(res, 200, {
      sessionId: data.id,
      url: data.url,
      clientSecret: data.client_secret,
    });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء الاتصال ببوابة Stripe.' });
  }
}
