# FAMO — PRIVATE IMAGE PROFILE QUALITY & PERIODIC CLEANUP — LOCAL CHECKPOINT

2026-10-13 · branch `codex/weekly-gift-continuation` · LOCAL ONLY.

`PRIVATE IMAGE PROFILE QUALITY = LOCAL INTEGRATED`

`PERIODIC PRIVATE MEDIA CLEANUP = LOCAL IMPLEMENTED / RECOVERY TESTED`

الصورة الخاصة المعتمدة أصبحت تُحسب في شرط اكتمال البروفايل محليًا، وعامل التنظيف الدوري أصبح قابلًا للتشغيل كعملية محلية. الاختبارات تستخدم GoTrue وSupabase Storage فعليين مع حسابات وصور وقواعد مؤقتة صناعية. لا بيانات حقيقية نُقلت ولا Cloud/Production/deployment/push.

## تغيير Security المعلن قبل التنفيذ

الشرط السابق كان اسمًا غير فارغ + `profiles.avatar_url` غير فارغ. التعديل المعلن يضيف بديل الصورة الخاصة المعتمدة، ويحافظ على شرط الاسم وسلوك الصور القديمة.

الملف `server/security/local-candidate/20261012221205_private_avatar_profile_quality_local_candidate.sql` اتولد عبر Supabase CLI ثم نُقل خارج migrations النشطة. يُطبق محليًا عبر `installPrivateQuality` فقط:

- تعديل `famo_private.quality_complete(uuid)`: الاسم + (الصورة العامة الحالية أو المرجع الخاص الحالي المعتمد).
- تعديل `famo_identity.my_avatar()`: إضافة `profile_complete` محسوبة لصاحب الجلسة الحالي.
- إضافة helper خاص `famo_identity.has_current_private_avatar(uuid)`، مملوك لـpostgres مع search_path فارغ، غير قابل للاستدعاء من anon/authenticated/service_role أو دوري host/GC.

الـinstaller يقارن تعريف Quality وACL السابقين بالـsnapshot المقبول، ويتحقق من predecessor دالة حالة الصورة. يرفض drift قبل التعديل. ثم يتحقق من بقاء **302 دالة public/famo_private** و**16 دالة هوية** الأخرى كما هي، وبقاء ACLs وowners وRLS policies/triggers كما هي. الاختبار جرّب drift متعمدًا في قاعدة الاختبار ثم أعاد المصدر المقبول قبل التطبيق.

لا public URL جديد، ولا قيمة `profile_complete` يكتبها العميل. مرجع الصورة وreceipt وhead يجب أن يتطابقوا، وأن تكون العملية upload بحالة active والحساب غير محذوف. الملف المرفوع وحده أو العملية pending لا يكفيان. الاعتماد داخل قاعدة التطبيق يبقى ذريًا كما في checkpoint التخزين السابق.

الحالة تنتقل إلى incomplete فور حذف الصورة الخاصة إذا لا توجد صورة قديمة مستوفية للشرط. إعادة receipt قديمة لا تعيد الصورة ولا تعيد الاكتمال. تغيير الصورة يحتفظ بالاكتمال بالصورة الحالية إلى أن يُعتمد البديل. حذف الاسم يمنع الاكتمال حتى لو الصورة صحيحة.

الاكتمال يظل قرار جودة، وليس تصريح عرض: إخفاء الصورة، الحظر في الاتجاهين، حظر الحساب والجلسة وحماية التنزيل كلها تستمر عبر authority الحالية. الصورة الخاصة وحدها لا تغيّر audience أو display. فحص Quality يستخدم المرجع الموثوق داخل قاعدة البيانات ولا ينفذ اتصال Storage في كل فحص؛ تنزيل bytes يظل محميًا بفحص الصلاحيات والنسخة وdigest قبل وبعد IO.

هذا التغيير ينعكس على **كل callers الحاليين لـquality_complete محليًا**، ومنها القراءة والإنشاء وConnections. لم نبدّل حواجزهم أو صلاحيات Staff أو قواعد Gift/VIP، ولم نغيّر أعمدة avatar_url أو ننقل الصور القديمة. RPC الحالي `public.profile_quality_status()` أعاد complete=true مع avatar_url=null بعد قبول صورة خاصة، ثم false بعد حذفها؛ لم نحتج لتغيير RPC نفسه.

## العامل الدوري المحلي

`startLocalMediaCleanupWorker` يبدأ sweep فورًا، ثم ينتظر **30 ثانية بعد انتهاء الدورة**. ينتظر انتهاء IO قبل بدء الدورة التالية، ويستخدم دور `famo_identity_gc` وStorage worker المقيد بالـbucket القائمين.

- تظل آلية claim/lease/ACK وSKIP LOCKED الحالية هي سلطة الحذف؛ لا قائمة object paths يرسلها عميل.
- استدعاءات قاعدة التنظيف لها statement_timeout=5s وlock_timeout=3s. طلب Storage له timeout=15s حسب adapter السابق.
- عند فشل الدورة أو جزء من حذفها، الحالة تتضمن failed/unavailable، ويزيد انتظار إعادة المحاولة حتى سقف 5 دقائق.
- `stop()` يوقف الانتظار ويمنع معالجة بقية batch بعد إنهاء IO الجاري. المهام التي حُجزت ولم تُعالج تظل قابلة للإعادة بعد lease.
- إيقاف العملية فجأة لا يمس receipt أو مهمة الحذف الدائمة. العملية الجديدة تستأنف المهام بعد انتهاء lease؛ الحذف لنفس immutable object قابل للإعادة.
- بيانات الحالة أعداد ونتائج دورات؛ لا tokens أو أسماء ملفات أو معرفات مستخدمين في stdout الافتراضي.
- لا endpoint يسمح للمتصفح بتشغيل التنظيف.
- tombstones تظل محفوظة لإزالة PUT متأخر؛ سياسة حذف تاريخ receipts/tombstones لم تُستحدث.
- بقاء العملية المحلية شغالة مطلوب لاستمرار الدورات. التكرار الدوري داخل عملية Node، وليس تثبيت خدمة نظام أو Cloud Cron أو ضمان إعادة تشغيل تلقائية من نظام التشغيل.

مدخل العملية: `server/security/local-candidate/run-media-cleanup.mjs`. يقبل فقط إعداد البيئة الصناعية المحلية:
`COMPETITION_MEDIA_LOCAL_ONLY=synthetic`، ومنفذ PostgreSQL عبر `COMPETITION_MEDIA_PG_PORT` (host ثابت 127.0.0.1، user=competition_test)، و`COMPETITION_MEDIA_STORAGE_URL` المقيد بـ127.0.0.1، وtoken الـworker المحلي في `COMPETITION_MEDIA_STORAGE_TOKEN`. يُمرر الـtoken ببيئة العملية ولا يُكتب في repo أو في CLI arguments. `COMPETITION_MEDIA_INTERVAL_MS` override محلي؛ الاختبارات تستخدم 100ms.

هذا يحتفظ بنموذج pool الموثوق المحلي المستخدم في checkpoints السابقة. إعداد login محدود للبيئة المستهدفة وإدارة secrets وsupervisor/monitoring يظلان من تجهيز النشر لاحقًا، ولا يُقدَّم هذا الإعداد الصناعي كإعداد Production.

## الاختبارات والأدلة

- **14/14** سيناريو تكامل جديد: رفض drift، RPC Quality الفعلي، الصلاحيات، رفع فاشل/معلق/ناجح وretry، تطابق receipt/head وrollback، تزاحم DB متعمد و503 ثم retry بنفس المفتاح، الحظر والخصوصية، الاستبدال والحذف والتوافق مع legacy، دورات تلقائية وإيقافها، فشل Storage/backoff/lease، عاملان متزامنان، توقف عملية worker فعلية بعد claim ثم استعادتها، واجهة Quality وتبديل الحساب، وحذف profile/Auth.
- في اختبار التوقف: جرى pause لخدمة Storage المملوكة للاختبار، ثم تشغيل worker Node منفصل، والتحقق من durable claim في DB، ثم إنهاء **تلك العملية فقط** وإعادة الخدمة وتشغيل worker جديد. تم حذف الملف المطلوب مع الاحتفاظ بالصورة الحالية.
- تم تسريع انتهاء leases بتحديث مواعيد **صفوف صناعية فقط** في حالات recovery. لا ادعاء باختبار مرور دقيقة كاملة على كل lease؛ قواعد الإنتاج نفسها لم تتغير.
- **19/19** regression لمسار التخزين السابق، محفوظة داخل مجلد مستقل في أدلة هذا checkpoint.
- عرض **320 / 390 / 1280** في Edge headless؛ لقطات 320 و390 راجعت بصريًا، والصورة المحمية ولوحة الترتيب محملتان. ليست اختبارات هواتف فعلية.
- **0 browser JS errors، 0 external browser requests، 0 reward grants**.
- الحذف اختُبر على metadata وملفات backend الحقيقية داخل container.
- lint وsyntax checks وdiff checks حسب validation. تطبيق `src/` وmigrations النشطة لم يتغيرا؛ Vite شغّل واجهة المعاينة خلال اختبار المتصفح، ولم يُعَد بناء bundle Production في هذه الخطوة.
- Local Supabase advisors: **11 ERROR / 169 WARN** من baseline الحالي، مع **0 finding داخل famo_identity**. نفس baseline السابق؛ هذا ليس audit نظيفًا للتطبيق كله.
- أثناء regression ظهر 503 مع SQLSTATE 57014 في finish_avatar_upload بسبب statement_timeout=5s؛ المحاولة محفوظة. لا يُنسب إليه السبب غير المحسوم لخطأ 503 أقدم. اختبار التزاحم المتعمد أثبت أن فشل الاعتماد لا يمنح Quality وأن retry بنفس المفتاح ينجح دون نسخة إضافية. اختبار التزامن يعيد 503 بنفس المفاتيح حتى محاولتين إضافيتين، ويظل يشترط نجاح اعتماد واحد وتعارض الآخر؛ لا يقبل 503 كنتيجة نجاح.
- فشل تجهيز آخر عند initdb=30s محفوظ أيضًا. زادت مهلة إنشاء القاعدة الصناعية فقط إلى 120s؛ مهلات طلبات التطبيق/SQL لم تتغير. الذاكرة المتاحة وقت التشخيص كانت قرابة 0.9 GiB من 11.9 GiB؛ هذا مؤشر ضغط موارد، وليس إثباتًا منفردًا لسبب SQL timeout. فصل harness بين مرحلة HTTP الفعلية ومرحلة Vite/browser لتقليل ذروة الموارد. لا اعتماد أداء/تحميل Production هنا.

[نتائج التكامل](evidence/private-quality-cleanup-2026-10-13/results.json) · [Regression](evidence/private-quality-cleanup-2026-10-13/storage-regression/results.json) · [Validation](evidence/private-quality-cleanup-2026-10-13/validation.json) · [Local advisors](evidence/private-quality-cleanup-2026-10-13/local-advisors.json) · [Manifest الملفات وSHA-256](evidence/private-quality-cleanup-2026-10-13/manifest.json)

[320](evidence/private-quality-cleanup-2026-10-13/screenshots/quality-320.png) · [390](evidence/private-quality-cleanup-2026-10-13/screenshots/quality-390.png) · [1280](evidence/private-quality-cleanup-2026-10-13/screenshots/quality-1280.png)

## التشغيل وحدود التسليم

لإعادة الاختبار اضبط COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER كما في checkpoint السابق، ثم:

```powershell
node tests/competitions/private-quality-cleanup.mjs
$env:COMPETITION_STORAGE_EVIDENCE_DIR='docs/competitions/evidence/private-quality-cleanup-2026-10-13/storage-regression'
node tests/competitions/private-storage-browser.mjs
```

تشغيل worker مستقل عند تجهيز إعدادات القاعدة والـStorage المحليين أعلاه:

```powershell
node server/security/local-candidate/run-media-cleanup.mjs
```

يجب تطبيق candidates بالترتيب: identity → private storage → private quality، مع سياسة bucket المحلية السابقة في قاعدة Storage المعزولة. tests تُنشئ كل ذلك ثم تنظف مواردها المملوكة فقط.

واجهة uploader العامة وQuality Wizard العام ومسارات عرض الصور خارج Competition لم تتغير؛ هذه خطوة ربط **مصدر الاكتمال المركزي** بالصور الخاصة وتهيئة worker محلي. تفعيل المسار في التطبيق/البيئة المستهدفة، إتاحة الرفع الخاص من الـWizard، هجرة صور حقيقية، أسرار وتشغيل دائم وretention للبيئة المستهدفة، تحتاج خطوات مستقلة واضحة. لا قرار Product جديد مطلوب للشرط المنفذ هنا.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

Base commit: `830a945cedad5a13a519875cfb558636f3a47ae8`.

Local tag: `codex/competition-private-quality-cleanup-local-20261013`.

الحصول على commit النهائي: `git rev-parse codex/competition-private-quality-cleanup-local-20261013`.

المراجع: [Supabase Storage deletion](https://supabase.com/docs/guides/storage/management/delete-objects) و[database functions](https://supabase.com/docs/guides/database/functions). مراجعة changelog بتاريخ 13 أكتوبر محليًا لم تتطلب تغيير واجهات هذه النسخ المثبتة للتجربة.
