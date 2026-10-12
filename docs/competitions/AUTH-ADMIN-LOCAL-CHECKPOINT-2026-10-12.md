# FAMO — Authenticated Competition Admin / LOCAL checkpoint
Date: 2026-10-12

**تم توصيل جلسة ذات JWT متحقق منه وصلاحيات Staff الفعلية بواجهة مسودات Competition محليًا، مع بقاء التطبيق المنشور غير متصل بالـendpoint.**

الدليل المحلي: **14/14 HTTP + 11/11 browser + 21/21 presentation tests**. المقاسات 320 / 390 / 1280 اجتازت الإنجليزية والعربية RTL، بلا تجاوز أفقي. لا runtime errors ولا طلبات متصفح خارجية في التشغيل النهائي.

## التعديل المطلوب في Security — وُضّح قبل التنفيذ

المسار الجديد يحتاج جسرًا موثوقًا بين JWT وسياق transaction المميز: تحقق التوقيع/issuer/audience/المدة، ثم مطابقة session_id بصاحبها في auth.sessions، ثم SET LOCAL لهوية المستخدم المتحقق منها قبل استدعاء الحارس. لا actor_id من العميل ولا service_role impersonation.

النسخة المنفذة **LOCAL candidate فقط**:
- تتطلب 127.0.0.1 وdatabase session/current user = competition_test. لا تقبل Production pool أو issuer بعيدًا.
- JOSE 6.1.3 مثبتة بإصدار محدد للتحقق من ES256 بمفاتيح عامة تُمرر من تركيب الخادم. لا اكتشاف issuer/JWKS من محتوى التوكن ولا قبول خوارزمية يختارها العميل.
- تقرأ auth.sessions(id,user_id,not_after) ولا تعدّلها أثناء الطلب. تعيد فحص الجلسة والتوكن قبل COMMIT.
- تضع sub/session_id/role=authenticated transaction-locally فقط بعد التحقق؛ هذه claims هوية مصادق عليها، وليست تغييرًا لدور قاعدة البيانات إلى service_role.
- المصدر المفقود أو التوكن غير الصحيح يرفض الطلب؛ لا fallback يسمح بالعمل.
- لم تتغير أي دالة Gift/Security أو Staff، ولا ACL/RLS موجودة، ولا schema/migration تشغيلية. auth.sessions في قاعدة الاختبار فقط تمثل الأعمدة ذات الصلة من عقد Supabase؛ ليست نسخة كاملة من قاعدة Auth الهدف.

صلاحيات Competition تقرأ مباشرة من famo_private.competition_permissions / require_competition_permission. لم نغيّر v_staff_users ولم نفترض ACL أو owner له. لذلك عرض صلاحيات المسابقة لم يعد يعتمد على الـview الناقص؛ تعديل صلاحيات Staff من محرر Staff نفسه ما زال خارج هذا الربط.

## ما يعمل محليًا

| المسار | السلوك |
| --- | --- |
| GET permissions | يرجع هوية التوكن المتحقق منها وأربع قدرات Competition لصاحبها فقط |
| GET workspace | يحتاج view، ويرجع DTO لمسودات السلسلة المحددة وcan_edit_drafts من resolver الحقيقي |
| POST drafts | يحتاج manage؛ ينشئ أسبوعًا بالدوران أو override صريح، ويعيد نفس الدورة عند retry |
| POST save | يحتاج manage؛ يحفظ aggregate بمراجعة متوقعة وفحص Pool conflict وحارسي Staff داخل transaction |
| Publish / Freeze / Grant / Staff mutation | لا endpoints لها في هذا المضيف |

كل الردود no-store، ولا cookies. Origin/Host والاتصال loopback مقيدة، وJSON محدود الحجم، والمدخلات قيم parameterized. لا SQL/raw authority details في أخطاء HTTP.

المضيف في هذه المرحلة يعرض **مسودات فقط**. معاينة عقدها المقفول هي gift_acceptance_v1؛ لا ينشئ acceptance window أو نشرًا بمجرد وجود هذا الوصف. history/final rankings ومصدر accepted_at يظلان في المسارات السابقة غير المتصلة بهذا المضيف. عرض cosmetics يستخدم catalog فارغًا حتى توصيل المرجع المعتمد؛ حفظ cosmetic غير معتمد يُرفض. إعداد Coins/VIP لا يصرف أي قيمة.

## ربط Admin

- CompetitionAdminSessionBridge يستقبل session من AuthContext الحالي دون تعديل AuthContext أو تسجيل الدخول القديم. endpoint يظل null في App، فلا يُفعّل اتصالًا محليًا أو Production تلقائيًا.
- CompetitionAdminSessionProvider وadmin-api يرسلان Bearer token إلى المسار المحلي المصرح به، ثم يستخدمان flags الخادم. لا يأخذان صلاحية من isAdmin أو user_metadata أو fallback القديم.
- AdminLayout يعرض رابط Competition فقط عند can_view_competitions=true من السياق المستقل. باقي صلاحيات Admin القديمة لم تتغير.
- المشاهد يرى مسودة مقفلة؛ المحرر ينشئ ويحفظ. تمت إضافة اختيار تاريخ الأسبوع والـGift override إلى إنشاء المسودة على الخادم، مع بقاء المعاينة القديمة المدعومة بالـmock كما هي.
- تغيير session/token يمسح سياق المحرر السابق. الردود القديمة للقراءة والحفظ لا تعيده. تغيّر القدرات يعيد تحميل workspace، و401/403 يسقطان المحرر. رد permissions قديم بعد سحب الصلاحية لا يعيد منح الواجهة.
- استعادة الصلاحيات تأتي من طلب جديد للخادم؛ التحديث كل 30 ثانية، وعند العودة للتبويب، وبزر Refresh access.
- تغيير التوكن نفسه يعيد تحميل سياق التحرير احترازيًا، ويزيل المسودة غير المحفوظة؛ الاحتفاظ بالمسودة عبر refresh لنفس جلسة Supabase يحتاج تجربة مزوّد Auth الحقيقية قبل تحسينه.
- لا تغيير في AdminPermissionsContext أو ProtectedRoute أو محرر Staff. بوابة Admin القديمة تبقى كما هي؛ ليست بديلًا عن فحص Competition في الخادم.

## نتائج الاختبار

[HTTP results](evidence/auth-admin-2026-10-12/http-results.json) / [Node output](evidence/auth-admin-2026-10-12/http-test-output.txt):

- رفض missing/unsigned/tampered JWT وkid غير معروف.
- رفض issuer/audience خاطئين، exp منتهية، iat/nbf مستقبليين، sub/session_id غير صالحين، service_role وanonymous.
- توقيع صحيح لا يسمح باستعمال session تخص مستخدمًا آخر.
- claims مزوّرة حول isadmin/capabilities لا تتقدم على قواعد Staff.
- view-only وpublish/review-only لا يكتبان مسودات.
- حفظ فعلي + 409 عند revision قديمة + retry أسبوعي يحتفظ بالدوران.
- Origin وHost غير مسموحين، ومسارات نشر/منح غير موجودة، وهوية محقونة في جسم الأمر تُرفض.
- حذف الجلسة وانتهاء not_after يمنعان الاستخدام، وغياب auth.sessions يرجع unavailable.
- الحظر وسحب الصلاحية يظهران في الأمر التالي.
- حذف session أثناء انتظار قفل حقيقي يمنع COMMIT ويرجع كتابة المسودة.
- الاتصالات المعادة إلى pool لا تحتفظ بـauth.uid، وgrants تظل فارغة.

[Browser results](evidence/auth-admin-2026-10-12/browser-results.json) / [Browser output](evidence/auth-admin-2026-10-12/browser-output.txt):

- signed out، editor، viewer، ordinary user، سحب الصلاحية وحذف session.
- حفظ حقيقي في PostgreSQL وإنشاء الأسبوع التالي بGift rotation.
- تأخير استجابة workspace، أو save، ثم تبديل الحساب: لا رجوع للمحرر القديم.
- تأخير permissions المسموحة ثم رفض save بعد revocation: لا إعادة فتح الواجهة بواسطة الرد القديم.
- logout يمسح التعديلات غير المحفوظة، ولا Publish/Grant/Settle buttons.
- ست حالات عرض: EN/AR × 320/390/1280. لا overflow ولا external requests.

صور:
- [Editor 390](evidence/auth-admin-2026-10-12/screenshots/editor-390-viewport.png)
- [Arabic 390](evidence/auth-admin-2026-10-12/screenshots/editor-ar-390-viewport.png)
- [Desktop editor](evidence/auth-admin-2026-10-12/screenshots/editor-1280.png)
- [Viewer](evidence/auth-admin-2026-10-12/screenshots/viewer-1280.png)
- صور كل المقاسات كاملة داخل screenshots/.

## حدود الإثبات والبوابات الباقية

Docker daemon لم يكن يعمل. لم نشغّل GoTrue/Supabase Auth كاملًا، ولم نستعمل حسابًا أو مفتاحًا أو بيانات من Production. issuer الاختبار يولد مفاتيح P-256 عشوائية وتوكنات صناعية موقعة، وfixture تزرع مستخدمين وصفوف جلسات في قاعدة مؤقتة. **التوقيع والجلسة وحارس Staff تُفحص فعليًا؛ إصدار جلسة Supabase وتدوير refresh token والمزود الكامل غير مثبتين بهذا الدليل.** لا private signing key أو token محفوظ في ملفات الدليل.

قبل أي اتصال بهدف حقيقي يلزم:
1. إعداد issuer/JWKS/algorithms من Auth الموثوق واختبار rotation وتسجيل الدخول والخروج وتجديد التوكن فعليًا.
2. مطابقة auth.sessions وسياسة session timeout / MFA / OAuth لذلك الهدف. النسخة المحلية تفحص JWT expiry وsession existence/owner/not_after فقط، ولا تدعي تنفيذ جميع سياسات GoTrue.
3. اعتماد دور backend بأقل صلاحيات للـrepository وقراءة الجلسات. competition_test هو مالك fixture محلية، وليس دور Production مقترحًا.
4. مراجعة تفعيل endpoint وDTO واستكمال Staff editor إذا أصبح مطلوبًا؛ metadata/ACL/owner لـv_staff_users لم تُخترع.
5. صلاحيات النشر، التجميد، منح الجوائز، durable reward mapping وVIP adapter ما زالت مستقلة.

الفحص الأخير لا يقفل session/Staff permissions حتى لحظة COMMIT؛ لا ندعي منع revoke يقع بعد آخر فحص. القراءات snapshot، والطلبات التالية تعيد التحقق.

أخطاء أثناء التطوير عولجت: فصل import الجسر الخاص بالتطبيق منع معاينة الاختبار من تهيئة Supabase بلا env؛ اختبار Host استُبدل فيه fetch بطلب HTTP مباشر لأن fetch لم يرسل Host المزور؛ عولج إلغاء route قديم في Playwright؛ التفاف شريط الاختبار أصلح 320px. مرة واحدة تجاوز تحميل timezone catalog البارد على Windows مهلة تجهيز المسودة؛ أصبحت fixture تسخّن الكتالوج الحقيقي قبل الأوامر، دون تغيير مهلة runtime أو أي guard.

بناء التطبيق النهائي وlint وscans وSHA-256 في [validation](evidence/auth-admin-2026-10-12/validation.json) و[manifest](evidence/auth-admin-2026-10-12/manifest.json). فحص الملفات الجديدة والمعدلة المحدد نظيف؛ فحص App سابقًا أظهر warning قديمًا حول dependency غير متعلقة بالمسابقة ولم نغيّره. لا إعادة لاختبارات Gift cutoff الكاملة؛ كودها وعقدها لم يتغيرا.

VERIFIED SESSION / COMPETITION ADMIN = LOCAL CANDIDATE CONNECTED
FULL SUPABASE AUTH PROVIDER = NOT VERIFIED
PRODUCTION ENDPOINT = NOT CONNECTED
VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

## النسخة وإعادة التشغيل

Parent: d5c6d1e473d630125266f43272ec49861f1c08f7
Branch: codex/weekly-gift-continuation
Tag: codex/competition-auth-admin-local-20261012
Commit: commit resolved by the tag. Exact files and hashes are in manifest.json.

اضبط COMPETITION_PG_BIN، ثم:
```powershell
node --test tests/competitions/authenticated-http.test.mjs
node --test tests/competitions/ui-model.test.mjs tests/competitions/acceptance-ui.test.mjs
# Also set COMPETITION_PLAYWRIGHT and COMPETITION_BROWSER:
node tests/competitions/auth-admin-browser.mjs
```
اختبار المتصفح يبدأ preview وHTTP محليين مع القاعدة الصناعية، ويلتقط الصور ثم يغلق ويحذف موارده. لا يغيّر preview الموجود على 4178. لم يحدث deploy أو push أو Cloud/Production mutation.

مراجع العقد: [Supabase JWT verification](https://supabase.com/docs/guides/auth/jwts)، [session_id and sign-out](https://supabase.com/docs/guides/auth/sessions)، [Auth session model](https://github.com/supabase/auth/blob/master/internal/models/sessions.go)، [JOSE jwtVerify](https://github.com/panva/jose/blob/main/docs/jwt/verify/functions/jwtVerify.md).
