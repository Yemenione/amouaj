import { FileText, ShieldCheck, X } from 'lucide-react';

interface LegalModalProps {
  tab: 'terms' | 'privacy' | null;
  onClose: () => void;
  onSwitchTab: (tab: 'terms' | 'privacy') => void;
}

export function LegalModal({ tab, onClose, onSwitchTab }: LegalModalProps) {
  if (!tab) return null;

  return (
    <div
      className="fixed inset-0 z-[140] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[85vh] rounded-t-3xl sm:rounded-3xl bg-[#11131B] border border-white/[0.12] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchTab('terms')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'terms' ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>الشروط والأحكام</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchTab('privacy')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'privacy' ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>سياسة الخصوصية</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {tab === 'terms' ? (
            <>
              <h3 className="text-base font-bold text-white">شروط استخدام منصة موج لايف</h3>
              <p>
                مرحباً بك في <strong>موج لايف (www.maoouj.space)</strong>. باستخدامك للتطبيق فإنك توافق على الالتزام بالآداب العامة واحترام جميع الأعضاء داخل الغرف الصوتية والدردشات والصور.
              </p>
              <ul className="list-disc pr-5 space-y-2 text-slate-300">
                <li>يُمنع المحتوى المسيء أو التحرّش أو انتحال الشخصيات أو نشر الروابط الضارة.</li>
                <li>صاحب الغرفة مسؤول عن إدارة غرفته والمشرفين المعيّنين فيها.</li>
                <li>العملات والهدايا والإطارات والمركبات الافتراضية عناصر رقمية داخل المنصة ولا تُسترد نقداً بعد إتمام الشراء.</li>
                <li>يحق لإدارة المنصة إيقاف أي حساب يخالف القوانين أو يسيء استخدام النظام.</li>
              </ul>
            </>
          ) : (
            <>
              <h3 className="text-base font-bold text-white">سياسة الخصوصية وحماية البيانات</h3>
              <p>
                نحن في <strong>موج لايف</strong> نحترم خصوصيتك ونلتزم بحماية بياناتك باستخدام تشفير HTTPS وقواعد حماية الصفوف (RLS) في قاعدة البيانات.
              </p>
              <ul className="list-disc pr-5 space-y-2 text-slate-300">
                <li><strong>الميكروفون والصوت:</strong> لا يُستخدم الميكروفون إلا عند دخولك مقعداً صوتياً أو مكالمة بموافقتك المباشرة، ولا يتم تسجيل المكالمات أو الغرف الصوتية.</li>
                <li><strong>الحساب والرسائل:</strong> بيانات بريدك الإلكتروني ورسائلك الخاصة محمية ولا يراها إلا أطراف المحادثة.</li>
                <li><strong>الدفع الإلكتروني:</strong> تتم جميع المدفوعات بأمان عبر <strong>Stripe</strong> ولا نقوم بتخزين أرقام بطاقتك المصرفية على خوادمنا.</li>
                <li><strong>التحكم ببياناتك:</strong> يمكنك تعديل بياناتك وصورتك وخصوصية الرسائل في أي وقت من صفحة <strong>حسابي</strong>.</li>
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
