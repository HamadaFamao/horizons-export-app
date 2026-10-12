# FAMO WEEKLY GIFT CHAMPIONSHIP — PRIVATE IMAGE STORAGE LOCAL CHECKPOINT

2026-10-12 → 2026-10-13 · `codex/weekly-gift-continuation` · Local only.

`PRIVATE IMAGE STORAGE = LOCAL IMPLEMENTED / REAL SUPABASE STORAGE TESTED`

تم تجهيز مصدر صور خاص حقيقي وربطه بمصدر الهوية المحلي. خدمة Supabase Storage فعلية، وليست mock؛ صور الاختبار والحسابات والأرصدة صناعية فقط. لا صور حقيقية نُقلت، ولا Production/Cloud/deployment/push.

## التغييرات المعلنة قبل التنفيذ

- bucket خاص محلي، لا public URLs أو signed URLs للمشاهد، ولا كتابة Storage مباشرة من المتصفح.
- رفع موثّق لصاحب الحساب فقط، فحص وإعادة ترميز الصورة، وحفظ مرجع نسخة جديدة على السيرفر.
- إبطال النسخة السابقة عند الاستبدال أو الحذف، وإعادة فحص الخصوصية بعد تحميل bytes من Storage.
- تنظيف durable قابل لإعادة المحاولة للصور القديمة والطلبات غير المكتملة والحسابات المحذوفة.
- دور Storage محدود بالـbucket، ودور cleanup مستقل؛ لا service_role في مسار التطبيق ولا مفاتيح تخزين في المتصفح.

ملفا SQL اتولدا بـSupabase CLI، ثم اتنقلا **خارج migrations النشطة**:

1. `20261012213031_competition_private_storage_local_candidate.sql`: مرجع الصورة، revisions، receipts، طابور التنظيف ودوال داخل schema famo_identity.
2. `20261012214639_competition_private_bucket_local_candidate.sql`: bucket وRLS ودور Storage في قاعدة التخزين المحلية المنفصلة. preflight يشترط قاعدة Storage محلية خالية؛ لا يحوّل bucket قائمًا ولا يهاجر ملفات.

الدوال السابقة في public/famo_private ومصدر الهوية التسع بقيت كما هي. installer يقارن تعريفاتها وACLs ويوقف على drift. الإضافة تخص جداول جديدة وتوسعة مرجع الصورة المحلي، وليس تبديل Guard قائم أو تفعيل Privacy flags قديمة.

## مسار الرفع والتغيير

1. JWT/الجلسة/الحساب يُفحصوا تحت session bridge الحالي. صاحب الصورة مستخرج من الجلسة؛ لا owner_id أو filename أو bucket من العميل.
2. المسار يقبل PNG/JPEG/WebP حتى **2 MiB**. يفحص signature والنوع الفعلي، ويرفض الصور التالفة والتضخم فوق **16 MP**؛ decoder له حد تزامن 2 ومهلة معالجة 5 ثوانٍ.
3. Sharp **0.35.5** يفك الصورة ويعيد ترميزها إلى PNG حتى **256×256 / 64 KiB**، بدون EXIF/GPS أو ICC/تعليقات الأصل. الأصل لا يُحفظ في Storage. الـthumbnail قد يستخدم palette للحفاظ على حد الحجم.
4. السيرفر يحجز object ID ومسارًا غير قابل للاختيار من العميل. الطلب يحتاج **Idempotency-Key** و**If-Match revision**. الاسم الأصلي للملف لا يدخل storage key.
5. الملف يُرفع دون upsert. على retry لنتيجة مجهولة، يتم التحقق من digest الملف الموجود.
6. مرجع الصورة الحالية وreceipt الطلب يتغيران ذريًا في PostgreSQL، بعد فحص الجلسة مجددًا. لا محاولة لجعل Storage وPostgres transaction واحدة؛ الصورة الحالية تظل سليمة حتى نجاح خطوة الاعتماد.
7. تعارض revision يرجع 409؛ لا آخر-كاتب-يفوز بصمت. إعادة نفس المفتاح بمحتوى أو سياق مختلف تفشل. إعادة طلب قديم بعد الحذف ترجع receipt القديمة دون استعادة الصورة.
8. حد محلي هندسي **3 pending uploads** و**30 mutation requests/hour/account**؛ إعادة المحاولة المطابقة لا تضيف طلبًا جديدًا. ليست سياسة quota إنتاجية معتمدة.

المسارات opt-in فقط:

- `GET /__competition_local/api/identity/avatar`: حالة الصورة الحالية لصاحب الجلسة.
- `POST` على نفس المسار: body الصورة، Idempotency-Key وIf-Match.
- `DELETE`: حذف المرجع الحالي بتلك الضمانات.
- مسار الصورة المحمي السابق محفوظ؛ لا عنوان Storage أو مفتاحه أو digest يُكشف في leaderboard DTO.

## الخصوصية والحظر والحذف

الـbucket `competition-private-avatars` غير عام. الـworker `famo_media_worker` ليس service_role، ولا يملك BYPASSRLS أو LOGIN أو صلاحية UPDATE/upsert. صلاحيات objects والـRLS محدودة بالـbucket. الـJWT الداخلي للخدمة موقّع بمفتاح التثبيت المحلي نفسه؛ ليس انتحالًا لجلسة مستخدم أو Production key.

المشاهد يظل محتاجًا جلسة صالحة + سياق بطولة/لوحة صالح + سياسة الهوية الحالية والحظر في الاتجاهين وQuality guard. المصدر يفحص المرجع قبل Storage وبعد رجوع bytes، ويطابق digest والنسخة. حظر أثناء التنزيل أو تغيير الصورة أثناء الطلب يمنع تسليم الصورة القديمة.

حذف الصورة يسقط المرجع فورًا ويترك مهمة إزالة bytes. حذف profile أو Auth soft/hard delete يمنع العرض ويُكتشف في sweep؛ ledger التنظيف لا يسقط بـAuth cascade قبل إزالة الملفات. حظر الحساب لا يعني إتلاف صورته نهائيًا؛ يمنع الوصول والكتابة حسب guard.

الـcleanup:

- role مستقل `famo_identity_gc` لا يتاح للعملاء أو host المستخدم.
- claim بحد 50 وSKIP LOCKED؛ الملفات الحديثة المطلوب حذفها تسبق tombstones القديمة.
- pending تنتهي بعد 10 دقائق؛ claim يمنع اعتمادها لاحقًا.
- محاولات حذف فاشلة تبقى قابلة للإعادة بعد lease دقيقة.
- يحتفظ بـtombstones ويعيد فحصها حتى يلتقط كتابة Storage متأخرة بعد cleanup.
- يُنفّذ الحذف عبر Storage API، وليس DELETE مباشرًا من storage.objects.
- اختبارات removal تحققت من خلو جدول objects **ومن ملفات backend الفعلية داخل container**.

الـworker المحلي قابل للاستدعاء عبر `createLocalMediaCleanup` واختُبر تنفيذًا. لم يُنشأ scheduler أو job في Cloud؛ تشغيله الدوري وسياسة retention للتاريخ يحتاجان تجهيز البيئة المستهدفة. metadata receipts لا تختفي لمجرد نجاح حذف الملف.

لا يمكن سحب صورة سبق تنزيلها بإذن صحيح. تفاصيل الهوية المعروضة تستخدم مهلة العرض السابقة 30 ثانية؛ لا ادعاء بإشعار Realtime فوري. لم تصبح الصور العامة القديمة خاصة بهذا العمل.

## واجهة LOCAL والأدلة

Preview منفصل فيه اختيار ملف وSave/Remove/Reload، وإظهار تعارض النسخة بوضوح. يجلب head جديدًا بعد النجاح أو التعارض، ويعزل الملف وreceipt والرد عند تبديل الحساب/التوكن. لا تعديل في uploader البروفايل العام أو App Production wiring.

- **19/19** سيناريو تكامل/متصفح: الرفع الصحيح والخاطئ، MIME/size/pixel limits، stripping، raw/signed/list bypass، retry وتعارض مفتاح، concurrency، انقطاع رد Storage، الحظر والخصوصية أثناء التنزيل، logout أثناء الرفع، الحذف والإعادة، orphan cleanup وعدالة الطابور، quota، restart، واجهة الرفع وتبديل الحساب، وحذف profile/Auth.
- **41/41** focused Competition regressions.
- **13/13** سيناريو Auth/Admin HTTP regression؛ Node يسجل **14/14** باحتساب parent.
- Edge viewports **320 / 390 / 1280** بدون horizontal overflow. ليست أجهزة هاتف فعلية؛ الصور دوائر ألوان صناعية، وليست صور أشخاص.
- **0 browser JavaScript errors / 0 external browser requests / 0 reward grants**.
- Supabase Storage **v1.74.0** مثبت بـdigest `sha256:f1546fac6d1c7e345428ac904bfaa7be7cecd50a1f549fe1cf38c628a7b15c85`، GoTrue **v2.197.0**، PostgREST **v13.0.7**، وقاعدتا PostgreSQL محليتان مؤقتتان.
- build/lint/diff checks محفوظة في validation. dependency audit للمكتبة الجديدة: **0 reported vulnerabilities** وقت الفحص.
- Local Supabase advisors اكتمل على قاعدة Famo التجريبية: **11 ERROR و169 WARN** في الـbaseline، وليس تقريرًا نظيفًا للتطبيق كله. لا finding يشير لكائن داخل famo_identity. ظهرت سياسات permissive قائمة في public أيضًا باسم الدورين الداخليين؛ لم نغير تلك السياسات.
- محاولات harness السابقة محفوظة: انتظار readiness بعد restart كان قصيرًا؛ واختبار refresh وصل بعد سحب الواجهة تلقائيًا؛ والتقاط الموبايل كان سابقًا لاكتمال التحميل بعد تبديل الحساب. عُولجت المزامنة بدون إضعاف فحص الجلسة. فصل bucket policy من fixture إلى candidate اجتاز كذلك اختبار رفع/قراءة/حذف مستقلًا على Storage حقيقي.
- تشغيل سابق فشل أثناء تجهيز الـproviders؛ وتشغيل آخر أعاد `503` في قراءة الهوية. السبب الأصلي لـ503 لم يُحسم، ولم يتكرر في التشغيل الكامل التالي مع تشخيص SQL غير المتوقع. النتيجة النهائية دليل صحة وظيفية محلية، وليست اعتماد performance أو load؛ آثار المحاولات السابقة محفوظة، والمهلات والحواجز لم تُخفّف لإخفاء الفشل.
- خدمات الاختبار المملوكة لهذا التشغيل فقط أُغلقت؛ لا إيقاف لخدمات أو عمل مهندس آخر.

[النتائج](evidence/private-storage-2026-10-12/results.json) · [Validation](evidence/private-storage-2026-10-12/validation.json) · [Local advisors](evidence/private-storage-2026-10-12/local-advisors.json) · [ملفات هذا checkpoint وSHA-256](evidence/private-storage-2026-10-12/manifest.json)

[موبايل 320](evidence/private-storage-2026-10-12/screenshots/upload-320.png) · [موبايل 390](evidence/private-storage-2026-10-12/screenshots/upload-390.png) · [Desktop](evidence/private-storage-2026-10-12/screenshots/uploaded-desktop.png)

## ما بقي خارج هذه الخطوة

- مراجعة واعتماد التوصيل في بيئة Supabase المستهدفة ودمجه مع buckets/RLS القائمة، ثم حساب الخدمة وأسراره وTLS وتشغيل cleanup الدوري وretention والمراقبة.
- نقل الصور العامة القديمة أو إزالة روابطها يتطلب خطة هجرة منفصلة وموافقة على البيانات الفعلية؛ لم يحدث هنا.
- `quality_complete` الحالي ما زال يعتمد على avatar_url القديم. الصورة الخاصة الجديدة لا تمنح تجاوزًا له ولا تغيّره تلقائيًا. احتساب الصورة الخاصة في Profile Quality وربط uploader البروفايل العام يحتاجان تعديلًا محددًا ومعتمدًا منفصلًا، دون صناعة رابط عام.
- نظام Privacy Settings العام لم يُفعّل. عقد الصداقة المقبول ثابت: mutual follows، والمشتركون شخص ثالث صالح صديق للطرفين.
- `VIP COMPETITION REWARD CONTRACT = CLOSED`؛ `VIP GRANT ADAPTER = NOT IMPLEMENTED YET`.
- `ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`.
- Gift acceptance/Staff/reward authority لا تغيير.

## إعادة التشغيل والملفات

ثبت dependencies المحلية بـ`npm ci --prefix server/security --ignore-scripts`، واضبط COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER كما في checkpoint السابق.

```powershell
node tests/competitions/storage-boot-probe.mjs
node tests/competitions/private-storage-browser.mjs
node node_modules/vite/bin/vite.js build
```

ملفات التنفيذ داخل `server/security/local-candidate/`: SQL candidates، installers، normalize-avatar، private-object-store، avatar-commands وavatar-http؛ والتعديل المحدود في identity-source وauthenticated-http. الـpreview/tests تحت tests/competitions/storage-preview وprivate-storage-*.mjs.

Base: `bb25db4c9a4399aeb04cc8dbd9d265c9ca99f887`.
Tag المحلي المقصود: `codex/competition-private-storage-local-20261012`.
استخرج الـcommit النهائي بـ`git rev-parse codex/competition-private-storage-local-20261012`.

المراجع التي روجعت: [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)، [private downloads](https://supabase.com/docs/guides/storage/serving/downloads)، [Sharp constructor](https://sharp.pixelplumbing.com/api-constructor/) و[output/metadata](https://sharp.pixelplumbing.com/api-output/). التنفيذ المحلي واختباراته هما دليل هذا checkpoint، وليسا نتيجة تدقيق Production.
