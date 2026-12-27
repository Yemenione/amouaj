import { useEffect, useState } from 'react';
import { FileText, Globe, ShieldCheck, X } from 'lucide-react';

interface LegalModalProps {
  tab: 'terms' | 'privacy' | null;
  defaultLang?: 'ar' | 'en';
  onClose: () => void;
  onSwitchTab: (tab: 'terms' | 'privacy') => void;
}

export function LegalModal({ tab, defaultLang = 'ar', onClose, onSwitchTab }: LegalModalProps) {
  const [lang, setLang] = useState<'ar' | 'en'>(defaultLang);

  useEffect(() => {
    if (tab) setLang(defaultLang);
  }, [tab, defaultLang]);

  if (!tab) return null;
  const isEn = lang === 'en';

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      className="fixed inset-0 z-[140] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[85vh] rounded-t-3xl sm:rounded-3xl bg-[#0F121B] border border-white/[0.12] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => onSwitchTab('terms')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'terms' ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isEn ? 'Terms' : 'الشروط والأحكام'}</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchTab('privacy')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'privacy' ? 'bg-[#F59E0B] text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isEn ? 'Privacy' : 'سياسة الخصوصية'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLang((v) => (v === 'en' ? 'ar' : 'en'))}
              className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Globe className="w-3 h-3 text-[#F59E0B]" />
              <span>{isEn ? 'عربي' : 'EN'}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'إغلاق'}
            className="text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {isEn ? (
            tab === 'terms' ? (
              <>
                <h3 className="text-base font-bold text-white">Terms of Service — Mawj Live</h3>
                <p>
                  Welcome to <strong>Mawj Live (www.maoouj.space)</strong>. By using our platform, you agree to follow community standards and respect all members in voice rooms, chats, and moments.
                </p>
                <ul className="list-disc pl-5 space-y-2">
                  <li>Harassment, hate speech, impersonation, spam, and malicious links are strictly prohibited.</li>
                  <li>Room hosts are responsible for moderating their own rooms and assigned moderators.</li>
                  <li>Coins, gifts, frames, vehicles, and badges are virtual digital goods and are non-refundable once delivered.</li>
                  <li>Mawj Live reserves the right to suspend accounts that violate these Terms or abuse platform systems.</li>
                </ul>
              </>
            ) : (
              <>
                <h3 className="text-base font-bold text-white">Privacy Policy — Mawj Live</h3>
                <p>
                  At <strong>Mawj Live</strong>, we protect your privacy using HTTPS encryption and strict database Row Level Security (RLS).
                </p>
                <ul className="list-disc pl-5 space-y-2">
                  <li><strong>Microphone & Audio:</strong> Audio is only accessed when you join a mic seat or voice call with your permission. Voice rooms and calls are never recorded.</li>
                  <li><strong>Account & Messages:</strong> Your email address and private messages remain private and visible only to authorized participants.</li>
                  <li><strong>Payments:</strong> All payments are processed securely by <strong>Stripe</strong>. We never store your credit card numbers on our servers.</li>
                  <li><strong>Data Control:</strong> You can update your profile information, avatar, and direct message privacy anytime from your Profile page.</li>
                </ul>
              </>
            )
          ) : tab === 'terms' ? (
            <>
              <h3 className="text-base font-bold text-white">شروط استخدام منصة موج لايف</h3>
              <p>
                مرحباً بك في <strong>موج لايف (www.maoouj.space)</strong>. باستخدامك للتطبيق فإنك توافق على الالتزام بالآداب العامة واحترام جميع الأعضاء داخل الغرف الصوتية والدردشات واللحظات.
              </p>
              <ul className="list-disc pr-5 space-y-2">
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
              <ul className="list-disc pr-5 space-y-2">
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
