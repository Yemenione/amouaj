import { useEffect, useState } from 'react';
import { Check, Crown, Hash, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface GoldenIdRow {
  id: string;
  price_coins: number;
  tier: 'royal' | 'golden';
  label: string;
  active: boolean;
}

export function AdminGoldenIdsPanel() {
  const [rows, setRows] = useState<GoldenIdRow[]>([]);
  const [takenMap, setTakenMap] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [labelDrafts, setLabelDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // New Golden ID form
  const [newId, setNewId] = useState('');
  const [newPrice, setNewPrice] = useState('5000');
  const [newTier, setNewTier] = useState<'royal' | 'golden'>('royal');
  const [newLabel, setNewLabel] = useState('ملكي مميز');
  const [adding, setAdding] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error: dbErr } = await supabase
        .from('golden_ids')
        .select('id,price_coins,tier,label,active')
        .order('price_coins', { ascending: false });
      if (dbErr) throw dbErr;
      const list = (data || []) as GoldenIdRow[];
      setRows(list);
      const pd: Record<string, string> = {};
      const ld: Record<string, string> = {};
      list.forEach((r) => {
        pd[r.id] = String(r.price_coins);
        ld[r.id] = r.label;
      });
      setPriceDrafts(pd);
      setLabelDrafts(ld);

      // Fetch owners from /api/buy-id
      const res = await fetch('/api/buy-id');
      if (res.ok) {
        const json = (await res.json()) as { taken?: Array<{ id: string; ownerName: string }> };
        const map = new Map<string, string>();
        (json.taken || []).forEach((t) => map.set(t.id, t.ownerName));
        setTakenMap(map);
      }
    } catch {
      setError('تعذر تحميل قائمة الأيديهات الذهبية.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 2600);
  };

  const handleSaveRow = async (row: GoldenIdRow) => {
    const nextPrice = Math.max(100, Math.floor(Number(priceDrafts[row.id]) || row.price_coins));
    const nextLabel = (labelDrafts[row.id] || row.label).trim() || row.label;
    setSavingId(row.id);
    setError('');
    try {
      const { error: dbErr } = await supabase
        .from('golden_ids')
        .update({ price_coins: nextPrice, label: nextLabel, updated_at: new Date().toISOString() })
        .eq('id', row.id);
      if (dbErr) throw dbErr;
      flash(`تم تحديث سعر ID: ${row.id} إلى ${nextPrice.toLocaleString('en-US')} عملة ✓`);
      await loadAll();
    } catch {
      setError('تعذر حفظ التعديل. تأكد من صلاحيات المدير.');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleActive = async (row: GoldenIdRow) => {
    setSavingId(row.id);
    try {
      const { error: dbErr } = await supabase
        .from('golden_ids')
        .update({ active: !row.active, updated_at: new Date().toISOString() })
        .eq('id', row.id);
      if (dbErr) throw dbErr;
      await loadAll();
    } catch {
      setError('تعذر تحديث حالة الرقم.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteRow = async (id: string) => {
    setSavingId(id);
    try {
      const { error: dbErr } = await supabase.from('golden_ids').delete().eq('id', id);
      if (dbErr) throw dbErr;
      flash(`تم حذف الرقم ${id}`);
      await loadAll();
    } catch {
      setError('تعذر حذف الرقم.');
    } finally {
      setSavingId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newId.trim();
    if (!/^\d{3,6}$/.test(cleaned)) {
      setError('أدخل رقماً صحيحاً مكوناً من 3 إلى 6 أرقام فقط.');
      return;
    }
    const price = Math.max(100, Math.floor(Number(newPrice) || 0));
    setAdding(true);
    setError('');
    try {
      const { error: dbErr } = await supabase.from('golden_ids').insert({
        id: cleaned,
        price_coins: price,
        tier: newTier,
        label: newLabel.trim() || (newTier === 'royal' ? 'ملكي مميز' : 'ذهبي مميز'),
        active: true,
      });
      if (dbErr) throw dbErr;
      setNewId('');
      flash(`تمت إضافة ID: ${cleaned} بسعر ${price.toLocaleString('en-US')} عملة ✓`);
      await loadAll();
    } catch {
      setError('تعذر الإضافة؛ ربما هذا الرقم موجود مسبقاً.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold font-display text-white inline-flex items-center gap-2">
            <Crown className="w-5 h-5 text-[#F59E0B]" />
            <span>إدارة وتسعير الأيديهات الذهبية</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            عدّل الأسعار أو أضف أرقاماً ملكية جديدة — أي تعديل ينعكس فوراً في المتجر وعمليات الشراء الحقيقية.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {/* Add New Golden ID Card */}
      <form
        onSubmit={handleAdd}
        className="p-4 sm:p-5 rounded-2xl bg-[#0F121B] border border-amber-400/25 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <label className="space-y-1 text-xs">
          <span className="text-slate-400 font-semibold">الرقم المميز (3–6 أرقام)</span>
          <input
            type="text"
            value={newId}
            onChange={(e) => setNewId(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="مثال: 6666"
            className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm font-mono text-white focus:border-[#F59E0B] outline-none"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400 font-semibold">السعر (عملات)</span>
          <input
            type="number"
            min={100}
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm font-mono text-white focus:border-[#F59E0B] outline-none"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400 font-semibold">الفئة</span>
          <select
            value={newTier}
            onChange={(e) => setNewTier(e.target.value as 'royal' | 'golden')}
            className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm text-white focus:border-[#F59E0B] outline-none"
          >
            <option value="royal">ملكي</option>
            <option value="golden">ذهبي</option>
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400 font-semibold">الوصف القصير</span>
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm text-white focus:border-[#F59E0B] outline-none"
          />
        </label>

        <button
          type="submit"
          disabled={adding}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{adding ? 'جاري الإضافة...' : 'إضافة رقم'}</span>
        </button>
      </form>

      {feedback && (
        <p className="text-xs font-bold text-emerald-300 bg-emerald-500/12 border border-emerald-400/30 rounded-xl px-3.5 py-2.5 inline-flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          <span>{feedback}</span>
        </p>
      )}
      {error && (
        <p className="text-xs font-bold text-rose-300 bg-rose-500/12 border border-rose-400/30 rounded-xl px-3.5 py-2.5">
          {error}
        </p>
      )}

      {/* Live Pricing Table */}
      <div className="rounded-2xl bg-[#0F121B] border border-white/[0.08] overflow-x-auto">
        <table className="w-full text-right text-sm min-w-[680px]">
          <thead className="bg-white/[0.03] border-b border-white/[0.08] text-xs text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">الرقم</th>
              <th className="px-4 py-3 font-semibold">الفئة</th>
              <th className="px-4 py-3 font-semibold">الوصف</th>
              <th className="px-4 py-3 font-semibold">السعر (عملة)</th>
              <th className="px-4 py-3 font-semibold">المالك</th>
              <th className="px-4 py-3 font-semibold">الحالة</th>
              <th className="px-4 py-3 font-semibold">إجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rows.map((r) => {
              const owner = takenMap.get(r.id);
              const isBusy = savingId === r.id;
              return (
                <tr key={r.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-mono font-extrabold text-[#FDE047] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5 text-[#F59E0B]" />
                      {r.id}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold ${
                        r.tier === 'royal'
                          ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                      }`}
                    >
                      {r.tier === 'royal' ? 'ملكي' : 'ذهبي'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="text"
                      value={labelDrafts[r.id] ?? r.label}
                      onChange={(e) => setLabelDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      className="w-36 px-2.5 py-1.5 rounded-lg bg-[#07080C] border border-white/10 text-xs text-white"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={100}
                      value={priceDrafts[r.id] ?? String(r.price_coins)}
                      onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      className="w-28 px-2.5 py-1.5 rounded-lg bg-[#07080C] border border-white/10 text-xs font-mono text-[#FCD34D] tabular-nums"
                    />
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {owner ? (
                      <span className="text-emerald-300 font-semibold">{owner}</span>
                    ) : (
                      <span className="text-slate-500">متاح</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(r)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                        r.active
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-700/60 text-slate-300'
                      }`}
                    >
                      {r.active ? 'مفعّل' : 'مخفي'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSaveRow(r)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#F59E0B] hover:brightness-110 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>حفظ</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteRow(r.id)}
                        aria-label="حذف"
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
