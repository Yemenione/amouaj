# الخطة الاستراتيجية لتطوير وربط مشروع موج لايف (`amouaj`)

## الوضع الحالي للمشروع
- **المستودع المحلي:** `C:\Users\Shiha\OneDrive\Desktop\amouaj`
- **GitHub:** `https://github.com/Yemenione/amouaj` (الفرع `main`)
- **Vercel (Production):** `https://amouaj-shihabs-projects-44246385.vercel.app` (مرتبط تلقائياً بـ `main`)
- **لوحة الإدارة:** `https://amouaj-shihabs-projects-44246385.vercel.app/admin`
- **Firebase:**
  - `projectId`: `gen-lang-client-0730541516`
  - `firestoreDatabaseId`: `ai-studio-19feb701-e2bf-4fd8-965a-2efc449f9970`
  - `authDomain`: `gen-lang-client-0730541516.firebaseapp.com`
- **Gemini API:** غير مستخدم في `src/` (مجرد بقايا قالب في `package.json` و`.env.example`) — لا حاجة له حالياً.

---

## المرحلة 1: استقرار الكود وتوافق المخطط (قيد التنفيذ الآن)
1. **إصلاح خطأ البناء** في `src/App.tsx` (بلوك `try / catch` الناقص) — ✅ منجز.
2. **إضافة `react-is`** لدعم `recharts` في البناء — ✅ منجز.
3. **إعداد `vercel.json`** لدعم مسار `/admin` على Vercel — ✅ منجز.
4. **إصلاح `compressImageFile`** في `src/lib/imageUpload.ts` لدعم `maxSide` (يحل 5 أخطاء TypeScript في `FriendsChatView`, `GoLiveModal`, `LiveRoomStage`, `MomentsView`, `ProfileView`).
5. **مطابقة مخطط `dmThreads` بالكامل مع `firestore.rules`:**
   - تحويل الحقول في `src/App.tsx` و`src/components/FriendsChatView.tsx` إلى: `participantUids`, `participantMap`, `lastMessage`, `lastSenderId`, `createdAt`, `updatedAt`.
   - تقليص الحد الأقصى لنص الرسالة الخاصة إلى `500` حرف لمطابقة القاعدة `isValidDmMessage`.
   *(هذا يمنع رفض الرسائل الخاصة وقائمة المحادثات من قِبل Firebase.)*
6. **تحديث `__dirname` في `vite.config.ts`** إلى `import.meta.dirname` لإزالة تحذير Vite 8.

---

## المرحلة 2: ضبط وربط خدمات Firebase بالكامل
1. **مزامنة قواعد Firestore (`firestore.rules`):**
   - الفحص الحي أظهر خطأ `403 Missing or insufficient permissions` عند قراءة المجموعات العامة (`liveRooms`, `publicProfiles`, `giftCatalog`, `moments`, `announcements`) بدون تسجيل دخول، رغم أن الملف المحلي يسمح بـ `allow list: if true;`.
   - **الإجراء:** تجهيز ملفات `firebase.json` و`.firebaserc` لمطابقة `database` المعرّف `ai-studio-19feb701-e2bf-4fd8-965a-2efc449f9970`، ثم نشر `firestore.rules` عبر Firebase CLI (أو لصقها مباشرة في **Firebase Console → Firestore → Rules**).
2. **تأمين المصادقة (Firebase Auth):**
   - إضافة النطاقات التالية في **Firebase Console → Authentication → Settings → Authorized domains**:
     - `amouaj-shihabs-projects-44246385.vercel.app`
     - `localhost`
   - التأكد من تفعيل **Google Sign-In**، وتجهيز خيار إضافة **البريد وكلمة المرور** إن رغبت لاحقاً.
3. **التحقق من لوحة الإدارة (`/admin`):**
   - مراجعة صلاحية المشرف (`shihabhajbe@gmail.com` مع `email_verified == true`) كما في `security_spec.md` و`firestore.rules`.
4. **بذر البيانات الأولية (`announcements/global`, `giftCatalog`):**
   - مستند `announcements/global` أرجع `404` (غير موجود بعد)؛ يُنشأ من لوحة الإدارة بمجرد تسجيل دخول المشرف.

---

## المرحلة 3: تحسين الموثوقية وتجربة الاستخدام (التطوير القادم)
1. **تخزين الصور والوسائط:**
   - حالياً تُحفظ الصور المضغوطة كنص `data:image/...` داخل Firestore (مناسب للبداية السريعة ضمن حدود 1MB للمستند).
   - **الخطوة التالية عند النمو:** نقل الرفع إلى **Firebase Storage** (`storageBucket` جاهز) مع `storage.rules` واضحة.
2. **استقرار الغرف الصوتية والمكالمات (WebRTC):**
   - حالياً يستخدم `src/lib/webrtc.ts` خوادم STUN مجانية فقط.
   - **الخطوة التالية:** دعم خادم **TURN** عبر متغيرات البيئة لضمان عمل الصوت بين جميع الشبكات (4G / خلف جدران نارية).
3. **الوصول العام للموقع على Vercel:**
   - حماية SSO مفعّلة حالياً على `*.vercel.app` — يجب إيقاف **Deployment Protection / Vercel Authentication** أو ربط دومين خاص ليتمكن الزوار من الدخول مباشرة.

---

## المرحلة 4: الاختبار والنشر المستمر
1. التأكد من نجاح `npm run lint` (`0` أخطاء) و`npm run build` (`0` أخطاء).
2. اختبار التطبيق محلياً (`http://localhost:3000/` و`/admin`).
3. رفع التعديلات إلى `main` على GitHub ومتابعة النشر التلقائي على Vercel حتى `READY`.
4. فحص التطبيق الحي وتجربة تسجيل الدخول وقراءة/كتابة البيانات الفعلية في Firebase.

---

## أولويات التطوير المقترحة بعد إكمال الربط
- **الدفعة 1:** تسجيل الدخول بالبريد وكلمة المرور + تحسين الملف الشخصي والبحث.
- **الدفعة 2:** نقل الصور إلى Firebase Storage + تحسين ضغط ومعاينة الصور.
- **الدفعة 3:** تحسين الغرف الصوتية (WebRTC + TURN) وتحديات PK والإشعارات اللحظية.
- **الدفعة 4:** لوحة الإدارة والهدايا والتقارير وطلبات السحب.
- **الدفعة 5 (اختياري):** تنظيف `@google/genai` من `package.json` أو ربط بديل ذكاء اصطناعي عند الحاجة (أو Supabase لاحقاً).
