import { useEffect, useRef, useState } from 'react';
import { Coins, Lock, X } from 'lucide-react';
import { CoinPackage } from '../types';

interface StripeEmbeddedCheckoutInstance {
  mount: (selectorOrEl: string | HTMLElement) => void;
  destroy: () => void;
}

interface StripeInstance {
  initEmbeddedCheckout: (opts: { clientSecret: string }) => Promise<StripeEmbeddedCheckoutInstance>;
}

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeInstance;
  }
}

let stripeScriptPromise: Promise<void> | null = null;

function loadStripeJs(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.Stripe) return Promise.resolve();
  if (stripeScriptPromise) return stripeScriptPromise;

  stripeScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://js.stripe.com/v3/"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Stripe.js failed to load')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/v3/';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Stripe.js failed to load'));
    document.head.appendChild(script);
  });

  return stripeScriptPromise;
}

interface StripeCheckoutModalProps {
  clientSecret: string | null;
  pack: CoinPackage | null;
  onClose: () => void;
}

export function StripeCheckoutModal({
  clientSecret,
  pack,
  onClose,
}: StripeCheckoutModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!clientSecret) return undefined;
    let disposed = false;
    let checkoutInstance: StripeEmbeddedCheckoutInstance | null = null;

    setLoading(true);
    setError('');

    const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
    if (!publishableKey) {
      setError('مفتاح Stripe العام (VITE_STRIPE_PUBLISHABLE_KEY) غير متوفر.');
      setLoading(false);
      return undefined;
    }

    void (async () => {
      try {
        await loadStripeJs();
        if (disposed || !window.Stripe || !containerRef.current) return;
        const stripe = window.Stripe(publishableKey);
        checkoutInstance = await stripe.initEmbeddedCheckout({ clientSecret });
        if (disposed || !containerRef.current) {
          checkoutInstance.destroy();
          return;
        }
        checkoutInstance.mount(containerRef.current);
        setLoading(false);
      } catch {
        if (!disposed) {
          setError('تعذر تحميل نافذة الدفع الآمنة. تأكد من الاتصال وحاول مجدداً.');
          setLoading(false);
        }
      }
    })();

    return () => {
      disposed = true;
      try {
        checkoutInstance?.destroy();
      } catch {
        // Ignore teardown errors
      }
    };
  }, [clientSecret]);

  if (!clientSecret || !pack) return null;
  const totalCoins = pack.coins + pack.bonusCoins;

  return (
    <div
      className="fixed inset-0 z-[140] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-3xl bg-[#0F121B] border border-amber-400/30 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0 bg-[#121622]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4 text-[#FCD34D]" />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-sm font-extrabold text-white truncate">
                شحن {totalCoins.toLocaleString('en-US')} عملة
              </p>
              <p className="text-[11px] text-emerald-300/90 inline-flex items-center gap-1 font-semibold">
                <Lock className="w-3 h-3" />
                <span>دفع آمن داخل التطبيق · ${pack.priceUsd.toFixed(2)}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الدفع"
            className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Embedded Stripe Checkout Body */}
        <div className="flex-1 overflow-y-auto bg-white p-2 sm:p-3 min-h-[420px] relative">
          {loading && !error && (
            <div className="absolute inset-0 bg-[#0F121B] flex flex-col items-center justify-center gap-3 text-slate-300">
              <div className="w-8 h-8 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
              <p className="text-xs font-semibold">جاري تجهيز الدفع الآمن...</p>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 bg-[#0F121B] flex flex-col items-center justify-center p-6 text-center gap-3">
              <p className="text-xs font-semibold text-rose-300">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          )}
          <div ref={containerRef} id="stripe-embedded-checkout" />
        </div>
      </div>
    </div>
  );
}
