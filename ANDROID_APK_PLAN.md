# خطة تحويل «موج لايف» (Mawj Live) إلى تطبيق Android APK و Google Play

> **آخر تحديث:** 2026-12-27  
> **الموقع المباشر:** https://www.maoouj.space/  
> **الهدف:** تحويل التطبيق الحالي إلى ملف **APK** (للتثبيت المباشر) و**AAB** (للنشر على Google Play) **بدون خسارة أي ميزة أو بيانات** (نفس قاعدة بيانات Supabase، نفس الدفع Stripe، نفس WebRTC + Metered TURN، نفس لوحة الإدارة).

---

## مقارنة الطريقتين المتاحتين

| المعيار | المسار 1: PWABuilder (TWA) — الأسرع | المسار 2: Capacitor Android — الاحترافي (الأفضل) |
|---|---|---|
| الوقت المطلوب | 15–30 دقيقة | 1–2 ساعة (إعداد أول مرة فقط) |
| التحديثات المستقبلية | فورية (تحدّث الموقع فيتحدث التطبيق تلقائياً) | فورية للواجهة عبر Web أو تحديث APK عند تغيير الإضافات الأصلية |
| الصوت في الخلفية والميكروفون | جيد (يعمل عبر Chrome) | **ممتاز ومستقر جداً** (صلاحيات Android أصلية `RECORD_AUDIO` + Foreground Service) |
| الإشعارات (Push) | محدودة على بعض الأجهزة | **إشعارات أصلية كاملة (Firebase FCM)** |
| رفع إلى Google Play | نعم (`AAB`) | نعم (`AAB`) |

---

## المسار 1: السريع (PWABuilder — 15 دقيقة بدون أي تعديل كبير)
**الجاهز بالفعل في المشروع:**
- `public/manifest.json` ✅
- `public/sw.js` ✅
- `public/icon-192.png` و `public/icon-512.png` و `public/apple-touch-icon.png` ✅

**الخطوات:**
1. افتح https://www.pwabuilder.com
2. أدخل الرابط: `https://www.maoouj.space`
3. اضغط **Start** ثم **Package For Stores → Android**
4. أدخل بيانات التطبيق:
   - **Package ID:** `space.maoouj.app`
   - **App name:** `موج لايف`
   - **Short name:** `موج لايف`
   - **Theme color:** `#090A0F`
   - **Background color:** `#090A0F`
   - **Signing key:** إنشاء جديد وحفظه في مكان آمن (**مهم جداً لعدم فقدان تحديثات التطبيق مستقبلاً!**)
5. حمّل الحزمة (تحتوي على `app-release-signed.apk` للتجربة المباشرة + `app-release-bundle.aab` لمتجر Google Play).
6. **مهم جداً لإخفاء شريط المتصفح داخل التطبيق:**
   - انسخ قيمة `SHA-256 fingerprint` من ملف `assetlinks.json` المرفق في الحزمة.
   - أضفه في `public/.well-known/assetlinks.json` داخل المشروع وارفعه على Vercel.

---

## المسار 2: الاحترافي الكامل (Capacitor Android — الموصى به للإطلاق الرسمي)

### المرحلة 1 — تنظيف وتسريع المشروع أولاً (قبل التغليف)
- [ ] إزالة/فصل `agora-rtc-sdk-ng` لتخفيض `main.js` من **`1,990 KB`** إلى **`~400 KB`** (أسرع 5× على الجوال!).
- [ ] تطبيق `React.lazy` على `VoiceRoomStage.tsx` و`FriendsChatView.tsx`.
- [ ] تنظيف الغرف المغلقة القديمة و`peer_signals` القديمة في Supabase.

### المرحلة 2 — تثبيت وتهيئة Capacitor داخل نفس المشروع
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "موج لايف" "space.maoouj.app" --web-dir dist
npx cap add android
```
- إعداد `capacitor.config.ts`:
  - `server.androidScheme: 'https'` (ضروري لعمل `WebRTC` و`getUserMedia` و`Stripe` بشكل آمن).
  - الإبقاء على `webDir: 'dist'` بحيث يستخدم التطبيق نفس بناء `vite build`.

### المرحلة 3 — صلاحيات الصوت والميكروفون في `android/app/src/main/AndroidManifest.xml`
إضافة الصلاحيات المطلوبة للغرف الصوتية والمكالمات ولودو:
```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
```

### المرحلة 4 — الأيقونة وشاشة البداية (Splash Screen)
- استخدام `public/icon-512.png` لتوليد أيقونات Android (`mipmap-*`) بـ `@capacitor/assets`.
- شاشة بداية داكنة `#090A0F` مع شعار موج لايف الذهبي.

### المرحلة 5 — الإشعارات الأصلية (اختياري بعد الإطلاق)
- ربط `@capacitor/push-notifications` مع مشروع **Firebase (FCM)** لإرسال إشعارات المتابعة وفتح الغرف والرسائل الخاصة حتى لو كان التطبيق مغلقاً.

### المرحلة 6 — استخراج ملف الـ APK والـ AAB
```bash
npm run build
npx cap sync android
npx cap open android
```
من داخل **Android Studio**:
- **للتجربة المباشرة:** `Build → Build Bundle(s) / APK(s) → Build APK(s)`.
- **للرفع على Google Play:** `Build → Generate Signed Bundle / APK → Android App Bundle (AAB)`.

---

## قائمة التحقق قبل توزيع الـ APK على الزباين
- [ ] تسجيل الدخول وإنشاء حساب جديد (مع توليد `numeric_id` تلقائي).
- [ ] تعديل الاسم والدولة والصورة الشخصية وحفظها بنجاح.
- [ ] دخول غرفة صوتية + فتح المايك + سماع الصوت عبر **Metered TURN** على بيانات الجوال.
- [ ] دخول زائر غير مسجل وسماع الصوت + عمل خيار «منع الزوار».
- [ ] قفل المايك وحماية مقعد المضيف (`seatIndex === 0`).
- [ ] تصغير الغرفة الصوتية (`DraggableMiniRoom`) + اللعب في **لودو** بنفس الوقت بدون انقطاع.
- [ ] اختبار عملية شحن واحدة حقيقية (Stripe / Google Pay) والتأكد من وصول العملات والتوثيق التلقائي.
- [ ] اختبار الإشعارات (متابعة / متابعة متبادلة = صداقة / فتح غرفة / مسح الإشعارات).
- [ ] حفظ **مفتاح التوقيع (`keystore`)** وكلمة مروره في مكانين آمنين خارج الجهاز (ضروري لتحديث التطبيق لاحقاً).

---

## ملاحظة أمان مهمة
- **لا تغيّر أبداً** مفاتيح Stripe أو Supabase عند بناء الـ APK.
- **لا ترفع** ملف التوقيع `*.jks` أو `*.keystore` إلى GitHub أبداً.
