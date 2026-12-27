import { useState } from 'react';
import { BellRing, Check, Send, User, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';

const WARNING_PRESETS: Array<{
  label: string;
  scope: 'all' | 'user';
  title: string;
  body: string;
}> = [
  {
    label: '⚠️ تحذير سلوك',
    scope: 'user',
    title: '⚠️ تنبيه رسمي بخصوص السلوك في الغرف الصوتية',
    body: 'نرجو الالتزام بالاحترام المتبادل وآداب الحوار داخل الغرف الصوتية. تكرار الإساءة أو المضايقة سيؤدي إلى الحظر المؤقت أو الدائم.',
  },
  {
    label: '🚫 تحذير سبام',
    scope: 'user',
    title: '🚫 تنبيه بخصوص الإعلانات أو الرسائل المزعجة',
    body: 'يُمنع نشر الروابط الخارجية أو تكرار الرسائل المزعجة (السبام) داخل الغرف أو الخاص. نرجو التوقف فوراً لتجنب إيقاف الحساب.',
  },
  {
    label: '🔞 محتوى مخالف',
    scope: 'user',
    title: '⚠️ مخالفة سياسة المحتوى في موج لايف',
    body: 'تم رصد محتوى مخالف لقوانين المنصة في حسابك أو غرفتك. نرجو إزالة المخالفة والالتزام بالقواعد للحفاظ على حسابك.',
  },
  {
    label: '⛔ تحذير أخير',
    scope: 'user',
    title: '⛔ إنذار نهائي قبل الحظر الدائم',
    body: 'هذا إنذار نهائي من إدارة موج لايف بعد رصد مخالفات متكررة. أي مخالفة قادمة ستؤدي إلى حظر الحساب نهائياً دون إشعار مسبق.',
  },
  {
    label: '✅ ترحيب / توثيق',
    scope: 'user',
    title: '✅ تهانينا! تم توثيق حسابك في موج لايف',
    body: 'تم منح حسابك علامة التوثيق الرسمية تقديراً لمشاركتك المميزة. نتمنى لك تجربة رائعة وموفقة دائماً!',
  },
  {
    label: '📢 إعلان عام',
    scope: 'all',
    title: '📢 إعلان هام من إدارة موج لايف',
    body: 'أهلاً بكم في موج لايف! نعمل باستمرار على تحسين تجربتكم وإضافة مزايا جديدة. نتمنى لكم أوقاتاً ممتعة وآمنة.',
  },
];

export function AdminNotifyCard() {
  const [scope, setScope] = useState<'all' | 'user'>('all');
  const [targetId, setTargetId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('اكتب عنوان الإشعار أولاً.');
      return;
    }
    setSending(true);
    setFeedback('');
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/admin-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ scope, targetId: targetId.trim(), title: title.trim(), body: body.trim() }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || 'تعذر إرسال الإشعار.');
        return;
      }
      setTitle('');
      setBody('');
      if (scope === 'user') setTargetId('');
      setFeedback(scope === 'all' ? 'تم إرسال الإشعار الرسمي لجميع الأعضاء ✓' : 'تم إرسال الإشعار الخاص للعضو بنجاح ✓');
      window.setTimeout(() => setFeedback(''), 3500);
    } catch {
      setError('تعذر الاتصال بالخادم.');
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handleSend}
      className="p-5 rounded-2xl bg-gradient-to-l from-amber-500/12 via-[#12141E] to-[#0F1118] border border-amber-400/30 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-white inline-flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[#F59E0B]" />
            <span>إرسال إشعار رسمي من «إدارة موج لايف»</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            أرسل إشعاراً عاماً لجميع المستخدمين أو إشعاراً خاصاً لعضو واحد عبر رقم الـ ID.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#07080C] border border-white/10 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
              scope === 'all' ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>الجميع</span>
          </button>
          <button
            type="button"
            onClick={() => setScope('user')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
              scope === 'user' ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>عضو محدد</span>
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold text-slate-400">قوالب تحذير وإشعارات جاهزة (اضغط للتعبئة الفورية):</p>
        <div className="flex flex-wrap gap-1.5">
          {WARNING_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setScope(preset.scope);
                setTitle(preset.title);
                setBody(preset.body);
                setError('');
              }}
              className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-amber-500/20 border border-white/10 hover:border-amber-400/40 text-[11px] font-bold text-slate-200 hover:text-[#FDE68A] cursor-pointer transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {scope === 'user' && (
          <input
            type="text"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            placeholder="رقم ID العضو (مثال: 710233)"
            className="px-3.5 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-xs font-mono text-white outline-none focus:border-[#F59E0B]"
          />
        )}
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="عنوان الإشعار (مثال: ترحيب خاص من إدارة موج لايف)"
          className={`px-3.5 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-xs text-white outline-none focus:border-[#F59E0B] ${
            scope === 'all' ? 'sm:col-span-2' : ''
          }`}
        />
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="نص الرسالة التفصيلي (اختياري)..."
          className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-xs text-white outline-none focus:border-[#F59E0B] resize-none"
        />
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          {feedback && (
            <p className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              {feedback}
            </p>
          )}
          {error && <p className="text-xs font-bold text-rose-300">{error}</p>}
        </div>

        <button
          type="submit"
          disabled={sending}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{sending ? 'جاري الإرسال...' : scope === 'all' ? 'إرسال للجميع' : 'إرسال للعضو'}</span>
        </button>
      </div>
    </form>
  );
}
