# FAMO — PRIVATE IMAGE QUALITY WIZARD — LOCAL CHECKPOINT

2026-10-13 · branch `codex/weekly-gift-continuation` · LOCAL ONLY.

`PRIVATE IMAGE QUALITY WIZARD = LOCAL INTEGRATED / BROWSER VERIFIED`

الـQuality Wizard الفعلي أصبح يقبل adapter للصورة الخاصة، ويرتبط بـQualityGate وAuthContext الفعليين داخل المعاينة المحلية. تم اختبار الرفع والتغيير والحذف، حفظ الاسم، تجديد التوكن قبل وأثناء الرفع، الحسابات المختلفة والجلسة الجديدة لنفس الحساب، وفشل الاتصال والحظر. لا بيانات حقيقية أو Cloud/Production mutation أو deployment/push.

## ما تغير

- `QualityWizard.jsx` يختار المسار الخاص فقط عند تمرير `profileAdapter` صراحة. تنفيذ المسار القديم محفوظ، و`App.jsx` لم يتغير ولا يمرر هذا الـadapter.
- `QualityGateContext.jsx` يقرأ نتيجة الاكتمال من الـadapter عند حقنه، ويحتفظ بعرض الـWizard إذا توجد مسودة مستعادة من نفس الجلسة حتى لو البروفايل المحفوظ مكتمل.
- `PrivateQualitySession` يوقف صلاحية handles السابقة فور تغير token. لا يستعيد المسودة إلا بعد رد السيرفر باسم المستخدم و`session_id` الموثقين. تغيير الحساب أو session_id، تسجيل الخروج أو 401/403 يمحو المسودة. التخزين في ذاكرة الـprovider فقط، وليس localStorage أو ملفات.
- `PrivateQualityWizard` يدعم اختيار صورة PNG/JPEG/WebP حتى 2 MiB، معاينة ملف مختار مع وصف أنه غير محفوظ، حفظ/تغيير/حذف الصورة الخاصة، تعديل الاسم، رسائل التعارض والفشل، العربية وRTL.
- الاسم يُحفظ أولًا؛ ثم الصورة عبر عقد الرفع المقبول. العمليتان ليستا transaction واحدة، ولا ندّعي ذلك. نجاح الاسم وفشل الصورة يبقيان حالة Quality التي حسبها السيرفر والمسودة لإعادة المحاولة.
- نفس عملية الصورة تحتفظ بـIdempotency-Key والملف والنسخة المتوقعة عبر فشل الرد وتجديد التوكن في نفس الجلسة. 409 يعرض تعارضًا ويحمّل الحالة الحالية، والمحاولة التالية فعل صريح.
- تنزيل الصورة المحفوظة يتم كـBlob عبر طلب موثق، مع إلغاء الطلبات وإبطال object URLs عند تغيير المصدر أو إزالة المكوّن. لا public URL أو service-role في المتصفح.
- مصدر الحكم يظل `public.profile_quality_status()` وشرط Quality المقبول في checkpoint السابق. اختيار ملف أو وجوده في Storage وحده لا يمنح الاكتمال.

## تعديل Security الذي أُعلن قبل التنفيذ

أضيفت دالة واحدة في candidate محلي منفصل:

`server/security/local-candidate/20261012223658_private_quality_wizard_owner_read_local_candidate.sql`

الدالة `famo_identity.read_my_avatar_object(uuid)` تقرأ مرجع صورة صاحب الجلسة فقط، بعد `require_viewer()` وفحص المرجع الحالي المعتمد. لا تقبل target user من العميل، ولا تحتاج مشاركة في المسابقة أو ظهورًا في leaderboard. صلاحية التنفيذ لدور host الداخلي فقط؛ anon/authenticated/service_role/GC لا يملكونها.

مسار HTTP المحلي يعيد bytes فقط، وليس object key/digest. يتحقق من الصلاحية والمرجع قبل Storage IO وبعده، ومن digest، ويرسل `private, no-store`. الحظر أو الحذف أو تبديل الصورة أثناء IO يمنع الرد القديم عبر نفس authority.

أضيف `enableQualityWizard=false` افتراضيًا لمسار HTTP المحلي. تشغيله صريح في الاختبار فقط:
- GET/POST `/__competition_local/api/identity/profile`: حالة البروفايل/حفظ name فقط، للمستخدم الموثق، مع رفض الحقول الإضافية.
- GET `/__competition_local/api/identity/avatar/image/<asset>.png`: صورة صاحب الجلسة الحالية.
- الرفع والحذف يظلان على مسار `identity/avatar` السابق.

حفظ الاسم يتم بدور authenticated وRLS الموجود، بلا SECURITY DEFINER جديد للكتابة ولا تجاوز صلاحيات. التحقق من الجلسة يسبق التحول للدور المقيد، ويعاد قبل قبول المعاملة. لا تعديل على Staff/Gift/VIP أو grants/rewards.

الـinstaller أثبت أن **303 دالة public/famo_private و18 دالة هوية قائمة لم تتغير**، وأن تركيب candidate الجديد لم يغيّر سياسات أو triggers قائمة.

## حدود fixture الخاصة بتعديل الاسم

قاعدة اختبارات Competition القديمة لم تكن تستعيد سياسات profiles الذاتية، ولذلك أعاد حفظ الاسم 403. تم العثور على المصدر المؤرشف في:
`security-independent-readiness/tests/a11-user-bans/poststate.json` عند commit
`946e83fca69084718cb67024d47b17e3aa6f2d5f`.

تم نسخ metadata فقط، مع SHA-256 المصدر، إلى `quality-wizard-self-edit-snapshot.json`. الـfixture يستعيد نص سياسة `Users can update their own profile` وسياسة القراءة المؤرشفة كما هما، ويحافظ على restrictive Quality predicate. منح الاختبار أضيق من المصدر: authenticated له SELECT(id) وUPDATE(name) فقط على profiles؛ لا صلاحيات Staff/VIP/حقول أخرى.

هذه **شريحة self-edit من عقد A11 المؤرشف، وليست إثبات دمج A11 بالكامل أو تحققًا من Production الحالي**. لم يُعدَّل Security worktree أو أي policy منشورة، ولم يُبتكر predicate لإجبار الاختبار على النجاح. الدمج الكامل مع A11 في البيئة المستهدفة يظل خطوة مستقلة قبل أي rollout.

## الاختبارات والأدلة

**14/14 سيناريو ناجح** باستخدام GoTrue الفعلي، SDK وAuthContext الفعليين، PostgreSQL وSupabase Storage محليين، وحسابات وصور صناعية فقط:

1. حفظ الاسم للمستخدم الموثق ورفض الضيف والحقول المزورة واستدعاء helper من أدوار العملاء.
2. بقاء الاسم غير المحفوظ والملف المختار بعد تجديد التوكن داخل نفس session_id.
3. إعادة فتح الصورة المحمية لصاحبها بدون أي Gift entries أو مشاركة في leaderboard، ومنع حساب آخر.
4. تغيير الصورة ثم حذفها، إبطال عنوان النسخة القديمة وسحب Quality.
5. ضياع رد Storage بعد PUT ناجح، ثم تجديد token وretry بنفس المفتاح دون أمر إضافي.
6. تجديد token أثناء رفع فعلي مع إعادة نفس الأمر.
7. فشل نقل حفظ الاسم ثم retry، مع بقاء الملف والاسم وعدم إعلان نجاح مبكر.
8. تعارض revision ثم تحميل الحالة والمحاولة الصريحة.
9. تبديل الحساب أثناء الرفع، ومنع انتقال المسودة/الأمر/الرد المتأخر للحساب الجديد.
10. جلسة تسجيل دخول جديدة لنفس المستخدم تمحو المسودة السابقة.
11. تسجيل خروج أثناء الرفع يمنع قبول الصورة، وتسجيل الدخول التالي يبدأ دون الملف القديم.
12. عرض 320/390/1280 والعربية RTL بلا overflow.
13. الحظر أثناء تنزيل الصورة يمنع الرد؛ الطلب التالي يمحو واجهة ومسودة الجلسة المرفوضة.
14. بقاء الصورة المقبولة بعد reload، مع عدم تغيير authority snapshots أو منح rewards.

- **0 browser JavaScript errors / 0 external browser requests / 0 reward grants**.
- الخدمات والحسابات والجلسات وملفات Storage فعلية محلية؛ فقد الرد والتأخير وانقطاع حفظ الاسم fault injection معلن داخل test harness.
- المعاينة Edge headless، وليست اختبار أجهزة موبايل فعلية.
- لقطتا 320 و390 العربية تمت مراجعتهما بصريًا.
- Syntax وESLint نجحا دون errors؛ تحذير hook قائم في QualityGate حول ref داخل cleanup، الجزء نفسه سابق لهذا التعديل.
- build المحلي نجح. private adapter غير موصول في App؛ ملفات اختبار Auth وأسرار/أدوار السيرفر لا تدخل الـbundle. فحص المسارات الجديدة والـbaseline موثق في validation.
- Local advisors: **11 ERROR / 170 WARN**، و**0 finding في famo_identity**. الزيادة عن checkpoint السابق هي WARN `auth_rls_initplan` لسياسة self-update المؤرشفة؛ لم نعدّل عقدها لتحسين الأداء ضمن هذه المهمة. لا ادعاء أن audit التطبيق كله نظيف.
- محاولات التشخيص محفوظة: ترتيب بدء المعاملة، غياب سياسات fixture الذاتية، مقارنة metadata/ترتيبها، ثم إصلاح إغلاق Wizard عند refresh لبروفايل مكتمل. النتيجة النهائية في results.json.
- آخر تعديل بعد نجاح السيناريوهات كان صياغة رسالة الفشل فقط كي لا توحي أن نتيجة DELETE/رفع مجهولة مؤكدة؛ فُحص lint وأعيد build بعده.

[Results](evidence/quality-wizard-2026-10-13/results.json) · [Validation](evidence/quality-wizard-2026-10-13/validation.json) · [Advisors](evidence/quality-wizard-2026-10-13/local-advisors.json) · [Files/SHA-256](evidence/quality-wizard-2026-10-13/manifest.json)

[320](evidence/quality-wizard-2026-10-13/screenshots/wizard-320.png) · [390](evidence/quality-wizard-2026-10-13/screenshots/wizard-390.png) · [1280](evidence/quality-wizard-2026-10-13/screenshots/wizard-1280.png) · [Arabic 390](evidence/quality-wizard-2026-10-13/screenshots/wizard-ar-390.png)

## إعادة التشغيل والحدود

اضبط COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER كما في checkpoint السابق، ثم:

```powershell
node tests/competitions/quality-wizard-browser.mjs
node node_modules/vite/bin/vite.js build
```

ترتيب candidates: identity → private storage → private quality → quality wizard owner read. الاختبار يجهز قواعد loopback مؤقتة وخدمات مملوكة له، ثم ينظفها. لا نقل صور أو مستخدمين حقيقيين.

إنشاء profile مفقود، الربط في App المنشور، العرض الخاص في كل شاشات البروفايل العامة، وتشغيل عامل التنظيف كخدمة مستمرة خارج عملية الاختبار ليست أجزاء مفعلة هنا. حالة profile المفقود تظل مرفوضة بعقد identity الحالي؛ لا إنشاء بديل أو إضعاف guard. لم يُفتح Publish أو Grant.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

Base: `9633b032e7de5cae2a346d78af0320c14d687869`.

Local tag: `codex/competition-quality-wizard-local-20261013`.

الـcommit النهائي: `git rev-parse codex/competition-quality-wizard-local-20261013`.

مراجع SDK التي راجعتها: [Auth events](https://supabase.com/docs/reference/javascript/auth-onauthstatechange)، [refreshSession](https://supabase.com/docs/reference/javascript/auth-refreshsession)، [Supabase changelog](https://supabase.com/changelog). النسخة المثبتة للـSDK لم تتغير.
