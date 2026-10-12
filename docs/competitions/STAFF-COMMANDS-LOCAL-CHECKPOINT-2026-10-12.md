# FAMO — Competition Staff Commands / LOCAL checkpoint
Date: 2026-10-12

**ربط حارس Staff الحقيقي بطبقة أوامر المسابقة المحلية تم واختُبر داخل transaction الأمر نفسه.** هذه طبقة أوامر داخلية فقط؛ ليست HTTP host موثقًا ولا adapter متصلًا بالتطبيق.

## النتيجة

- 23 حالة سلوكية / **24 من 24 Node test entries** في 45.810 ثانية.
- اختبارات foundation وrepository السابقة: **30 من 30** في 102.975 ثانية.
- ESLint (no-unused-vars / no-undef) وgit diff --check ناجحان.
- لا تعديل في أي تعريف SQL أو ACL أو RLS أو schema ضمن هذا التغيير. مرشح Staff السابق رُكّب كما هو على النسخة المحلية، وأثبت installer الحفاظ على 299 دالة سابقة.
- اختبارات الأوامر قارنت تعريفات وACL/owner/config جميع الدوال الموجودة قبل الأوامر وبعدها؛ كلها محفوظة.

## التغيير الدقيق

repository.mjs يحتفظ بعملياته الداخلية الحالية، ويقبل authorizeTransaction من تركيب الخادم الموثوق فقط. يجري فحصه بعد BEGIN وقبل أي وصول لبيانات Competition، ويشترط أن يعيد دالة إعادة تحقق تُنفذ قبل COMMIT. خطأ أي من الفحصين يؤدي إلى rollback. الكتابات تستخدم READ COMMITTED صراحة حتى ترى إعادة التحقق سحب الصلاحية الذي تم تثبيته أثناء انتظار قفل.

staff-commands.mjs يركّب هذا المسار على famo_private.require_competition_permission الحقيقي، دون evaluator بديل أو allow-all. يرفض أي pool غير 127.0.0.1 / competition_test، ويطابق أيضًا عنوان قاعدة البيانات وsession_user وcurrent_user الفعليين. يأخذ الهوية من auth.uid() الموجودة في سياق الاتصال الموثوق، ويتأكد من ثباتها حتى إعادة التحقق. لا يكتب JWT claims، لا يغيّر database role، ولا يقبل actor أو permission من بيانات الأمر.

| الأمر المتاح | الصلاحية المطلوبة |
| --- | --- |
| readDraftWorkspace | can_view_competitions |
| createWeeklyDraft | can_manage_competitions |
| saveDraft | can_manage_competitions |

هذه القدرات مستقلة؛ manage لا يمنح قراءة workspace ضمنيًا. publish وreview لا يمنحان صلاحية إدارة draft. لا methods للـleaderboard الخام أو publish أو freeze أو منح الجوائز أو تعديل Staff في هذه الطبقة.

الـrepository منخفض المستوى يظل مكونًا داخليًا بصلاحيات قاعدة البيانات، ويظل استعماله دون authorizeTransaction غير محروس. لا يجوز تعريضه للعملاء؛ المرشح الجديد يغلق تركيب الحارس ويعرض فقط الأوامر الثلاثة. مخرجات workspace هنا بيانات داخلية، وليست DTO عامة أو قرار صلاحيات واجهة.

## أدلة مهمة

[النتائج](evidence/staff-commands-2026-10-12/results.json) / [خرج Node](evidence/staff-commands-2026-10-12/test-output.txt):

- رفض الهوية الغائبة والمستخدم العادي والـAdmin دون capability صريحة.
- فصل العرض والإدارة ورفض محاولة حقن actor/permissions في payload.
- رفض pool يعلن إعدادات صحيحة بينما database role الفعلي مختلف.
- غياب دالة Staff الحقيقية يرفض الأمر قبل قراءة أو كتابة Competition؛ لا fallback.
- إثبات مرور الحارسين والكتابة وCOMMIT على اتصال واحد: [ترتيب الاستعلامات](evidence/staff-commands-2026-10-12/transaction-order.json).
- override=false يتقدم على role=true، وnull يعيد التوريث. سحب الصلاحية والحظر يظهران في الأمر التالي.
- حفظان بنفس revision: نجاح واحد وتعارض واحد.
- خطأ متأخر في reward tiers يرجع cycle وpool وaudit كلها.
- أمر ينتظر قفل series فعليًا، ثم تُسحب صلاحية صاحبه بمعاملة مستقلة. بعد فك القفل تُنفذ كتابة مؤقتة، ويرفض الحارس النهائي COMMIT؛ تعود كل القيم وسجل التدقيق للحالة السابقة: [دليل rollback](evidence/staff-commands-2026-10-12/revocation-rollback.json).
- تبديل principal داخل dependency موثوقة يُكتشف ويرجع الحفظ.
- إنهاء backend محلي بعد كتابة cycle يترك aggregate بلا تغييرات.
- ضياع رد COMMIT بعد نجاحه جرى حقنه على مستوى driver: إعادة القراءة تجد revision الجديدة، وretry بالمراجعة القديمة يُرفض. هذا لا يدّعي اختبار شبكة Production.
- retry لإنشاء نفس الأسبوع بعد ضياع الرد يحتفظ بنفس cycle وGift rotation.
- catalog adapter غير الموصول يرفض cosmetic references؛ grants بقيت فارغة.
- authenticated لا يزال ممنوعًا من الجداول والـlifecycle functions الخاصة مباشرة.

## حدود السلطة والاختبار

الهويات صناعية: fixture الاختبار فقط يمرر request.jwt.claim.sub بواسطة SET LOCAL في BEGIN. لم ننشئ توثيقًا بديلًا أو نزعم أن كتابة GUC تثبت هوية. تشغيل بيانات Competition يتم بهوية database مالكة لقاعدة الاختبار competition_test؛ هذه ليست Production role مقترحة ولا منحة جديدة للعملاء. الحارس الحقيقي يحسب قدرات المستخدم الصناعي من مصادر Staff الموجودة.

فحص الحفظ النهائي يرى revocation المثبتة قبل ذلك الاستعلام، لكنه **لا يقفل صلاحيات Staff حتى لحظة COMMIT**؛ لا ندعي منع سحب الصلاحية في الفجوة بعد آخر فحص. القراءة REPEATABLE READ وتمثل snapshot واحدًا؛ الطلب التالي يعيد التحقق. أي مطلب أقوى لمزامنة revocation مع COMMIT يحتاج عقدًا إضافيًا مع Security.

سجل audit الحالي محفوظ دون تغيير؛ database_actor يبقى دور الاتصال وليس durable Staff-user audit. لم نضف حقل actor أو receipt إلى schema المقبولة.

## البوابات التالية

1. عقد host موثق يثبت principal من جلسة مصادق عليها، ويربطه transaction-locally بالاتصال المميز، ويمنع تسرب السياق بين الطلبات. لم ننفذ JWT verification أو HTTP/PostgREST أو privileged Production pool، ولا نمرر actor_id من العميل أو ننتحل service_role.
2. مطابقة metadata/ACL/owner الخاصة بـv_staff_users قبل ربط AdminPermissionsContext وStaff editor. لم تتغير هذه الملفات.
3. DTO آمنة للواجهة وإسقاط قدراتها من resolver الحقيقي. src/features/competitions/adapter.js يظل unavailable دون تغيير.
4. التنفيذ المعتمد للنشر والتسوية والجوائز مستقل. VIP adapter غير منفذ. لا كشف لمسار منح فعلي أو تجميد من هذه الأوامر.

Gift acceptance-v1 ودوال Gift/Security وحساب accepted_at لم تتغير. لم نعد تشغيل مجموعة Gift cutoff/crash الكاملة في هذه المرحلة؛ أدلتها السابقة تظل في checkpoint Gift. اختبار foundation يستخدم حقائق settlement صناعية، ولا يثبت settled_at حقيقيًا. لا رجوع ضمني إلى عقد cutoff التاريخي.

لا تغييرات UI أو screenshots جديدة. لا اتصال بمشروع Cloud، لا Production mutation، لا deployment ولا push. قواعد الاختبار المؤقتة أوقفت وحُذفت؛ preview الحالي بقي كما هو.

COMPETITION STAFF COMMANDS = LOCAL TRANSACTION CANDIDATE VERIFIED
AUTHENTICATED HOST / ADMIN INTEGRATION = NOT CONNECTED
VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

## الملفات وإعادة التشغيل

- server/competitions/repository.mjs
- server/competitions/local-candidate/staff-commands.mjs
- tests/competitions/staff-commands.test.mjs
- server/competitions/README.md
- tests/competitions/README.md
- هذا التقرير وevidence/staff-commands-2026-10-12/

اضبط COMPETITION_PG_BIN لمسار PostgreSQL 17 المحلي، ثم:
```powershell
node --test tests/competitions/staff-commands.test.mjs
node --test tests/competitions/repository.test.mjs tests/competitions/foundation.test.mjs
```

Branch: codex/weekly-gift-continuation
Parent: 205627dfea2d630421252c7a34ae97b99e9a9d34
Tag: codex/competition-staff-commands-local-20261012
Commit: the commit resolved by this tag.
Exact file hashes: [manifest](evidence/staff-commands-2026-10-12/manifest.json).

مرجع مراجعة privileges/search_path: [Supabase Database Functions](https://supabase.com/docs/guides/database/functions). راجعت changelog العام أيضًا؛ تغييرات HTTP TLS الأخيرة لا تخص الاختبار المحلي المباشر.
