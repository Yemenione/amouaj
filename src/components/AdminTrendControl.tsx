import { useEffect, useState } from 'react';
import { Check, Flame, Save } from 'lucide-react';
import { supabase } from '../lib/supabase';

export function AdminTrendControl() {
  const [priceCoins, setPriceCoins] = useState('500');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/boost-room');
        if (!res.ok) return;
        const json = (await res.json()) as { priceCoins?: number; durationMinutes?: number };
        if (json.priceCoins) setPriceCoins(String(json.priceCoins));
        if (json.durationMinutes) setDurationMinutes(String(json.durationMinutes));
      } catch {
        // silent
      }
    })();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = Math.max(50, Math.floor(Number(priceCoins) || 500));
    const d = Math.max(5, Math.floor(Number(durationMinutes) || 30));
    setSaving(true);
    setMsg('');
    try {
      const { error } = await supabase.from('app_settings').upsert({
        key: 'trend_boost',
        value: { priceCoins: p, durationMinutes: d },
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setMsg(`تم حفظ التسعيرة: ${p.toLocaleString('en-US')} عملة لمدة ${d} دقيقة ✓`);
      window.setTimeout(() => setMsg(''), 3000);
    } catch {
      setMsg('تعذر الحفظ. تأكد من صلاحيات المدير.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="p-4 sm:p-5 rounded-2xl bg-gradient-to-l from-orange-500/12 via-[#12141E] to-[#0F1118] border border-orange-400/30 flex flex-col lg:flex-row lg:items-end justify-between gap-3"
    >
      <div className="space-y-1">
        <h3 className="text-sm font-extrabold text-white inline-flex items-center gap-1.5">
          <Flame className="w-4 h-4 text-orange-400" />
          <span>إعدادات وتسعيرة رفع الغرفة ترند</span>
        </h3>
        <p className="text-[11px] text-slate-400">
          يتحكم بالسعر والمدة الافتراضية عندما يشتري أي مضيف رفع غرفته ترند (تظهر الغرف الترند أولاً وترسل إشعاراً).
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2.5">
        <label className="space-y-1 text-[11px]">
          <span className="text-slate-400 font-semibold block">السعر (عملة)</span>
          <input
            type="number"
            min={50}
            value={priceCoins}
            onChange={(e) => setPriceCoins(e.target.value)}
            className="w-28 px-3 py-2 rounded-xl bg-[#07080C] border border-white/15 text-xs font-mono text-[#FCD34D] outline-none focus:border-orange-400"
          />
        </label>

        <label className="space-y-1 text-[11px]">
          <span className="text-slate-400 font-semibold block">المدة (دقيقة)</span>
          <input
            type="number"
            min={5}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(e.target.value)}
            className="w-24 px-3 py-2 rounded-xl bg-[#07080C] border border-white/15 text-xs font-mono text-white outline-none focus:border-orange-400"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-gradient-to-l from-orange-500 to-amber-500 hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? '...' : 'حفظ التسعيرة'}</span>
        </button>
      </div>

      {msg && (
        <p className="text-[11px] font-bold text-emerald-300 inline-flex items-center gap-1 w-full lg:w-auto">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{msg}</span>
        </p>
      )}
    </form>
  );
}
