# FAMO — LOCAL SERVICE / PRIVATE MEDIA CLEANUP CHECKPOINT
التاريخ: 2026-10-13. التنفيذ محلي فقط؛ حسابات وصور صناعية، بلا Cloud أو Production أو نقل بيانات حقيقية.

## النتيجة
خدمة HTTP المحلية وعامل تنظيف الصور الخاصة أصبحا تحت دورة تشغيل واحدة. يبدأ عامل واحد بعد نجاح تشغيل المستمع، وله pool منفصل عن طلبات المستخدم. الإيقاف يمنع الطلبات الجديدة، يوقف الدورات، ينتظر العمليات الجارية ثم يغلق الاتصالات التي يملكها.

**14/14 اختبار للخدمة + 14/14 سيناريو Quality Wizard عبر الخدمة الجديدة نجحوا.** اختبارات المتصفح شغّلت AuthContext وSDK وWizard الفعليين أمام GoTrue/PostgreSQL/Supabase Storage محليين. واجهة App المنشورة لم يتغير ربطها.

## التعديل المعلن في Security وحدوده
قبل التنفيذ تم توضيح أن الخطوة لا تحتاج تغيير SQL أو RLS أو grants أو predicates. التغيير داخل Security اقتصر على lifecycle/status لعامل التنظيف القائم: فصل validation، وتسجيل آخر دورة ناجحة وآخر حذف وآخر فشل بسبب عام.

المصدر والدور لم يتغيرا: claim/ack من الدوال الحالية بدور famo_identity_gc، والحذف عبر Storage API بدور famo_media_worker. لا service_role أو BYPASSRLS جديد، لا مفاتيح مسارات من العملاء، ولا endpoint لتشغيل/إيقاف التنظيف أو قراءة حالته. الوضع في terminal فقط، أو status() داخل كود السيرفر.

الاختبار أثبت بقاء **303 دالة public/famo_private و19 دالة identity، مع ACLs والسياسات والـtriggers كما هي**. لا تغيير على Gift/settled_at أو Staff أو VIP أو grants.

الحذف الفعلي يستمر عبر [Storage API حسب توثيق Supabase](https://supabase.com/docs/guides/storage/management/delete-objects)، لا بحذف metadata فقط. راجعت [changelog](https://supabase.com/changelog)؛ لم أغيّر نسخة SDK أو صور الخدمات المثبتة.

## الملفات والتنفيذ
- `server/competitions/local-candidate/local-service.mjs`: يمتلك listener على 127.0.0.1 فقط، وpool للطلبات وآخر للتنظيف. يتحقق من scope/config/Auth قبل بدء التنظيف. يحافظ على فحص الجلسة وHost/Origin الحاليين.
- `server/competitions/local-candidate/run-local-service.mjs`: runner صريح للبيئة الصناعية. يحصل على JWKS من GoTrue المحلي؛ token الخاص بـStorage يأتي من environment فقط. SIGINT/SIGTERM أو IPC من parent يطلب إيقافًا منظمًا.
- `server/security/local-candidate/media-cleanup-worker.mjs`: lastCycleAt / lastSuccessfulCycleAt / lastRemovalAt / lastFailure. الاستثناءات الخام والمسارات والتوكنات لا تدخل السجل.
- `tests/competitions/local-service.mjs`: اختبارات HTTP وعمليات Node الفعلية مع الأعطال.
- `tests/competitions/quality-wizard-browser.mjs`: خيار managed service للـregression، مع reverse proxy محلي يحافظ على Host/Origin وBearer الحقيقي.

`stop()` متكرر وآمن، ويعيد نفس الوعد. بعد نافذة grace تُفصل اتصالات HTTP العالقة، لكن pools تظل متاحة حتى تنتهي معالجة السيرفر. فقد الرد أثناء الإيقاف لا يعني أن الرفع اتلغى؛ retry يحتفظ بنفس request_key ويرجع الإيصال المقبول. إذا سُحبت الجلسة قبل قبول المعاملة يُرفض الرفع.

الـstatus يصف الدورات المرصودة فقط. دورة فارغة ناجحة لا تعني انتهاء كل مهمة ذات lease مؤجل، وآخر فشل يظل مسجلًا. لا قياس backlog مخترع ولا وعد بأن كل الصور القديمة حُذفت فورًا.

## الاختبارات
اختبارات الخدمة 14/14 شملت:
1. رفض scope غير صناعي وAuth/origin غير محليين والإعدادات غير الصالحة.
2. التشغيل التلقائي والصلاحيات وغياب مسارات cleanup/status/stop للعملاء.
3. فشل حجز port دون worker إضافي أو إيقاف الخدمة الأخرى.
4. الرفع ثم التغيير: حذف القديم تلقائيًا وبقاء الصورة الحالية وQuality.
5. الحذف: سحب Quality وحذف الملف الفعلي.
6. عطل Storage مع backoff وlease دائم، ثم التعافي.
7. حذف نجح وضاع رده، ثم retry آمن وإقرار نفس المهمة.
8. إيقاف أثناء حذف جارٍ، ومنع دورة أخرى وغلق pools.
9. فصل HTTP أثناء رفع جارٍ ثم restart/retry دون تكرار الإيصال.
10. logout أثناء الرفع والإيقاف يمنع قبول الصورة.
11. بقاء الصورة الحالية عند restart.
12. SIGKILL لعملية الخدمة بعد claim دائم، ثم restart يحذف الهدف ويحفظ الصورة الحالية.
13. فشل runner بدون opt-in، وفحص السجلات ضد التوكنات ومعرفات المستخدم ومسارات الصور.
14. تطابق authority snapshots وعدم تنفيذ rewards.

اختبارات Wizard 14/14 أعادت الرفع والتغيير والحذف، draft عبر refresh، refresh أثناء upload، نفس مفتاح retry بعد فقد الرد، تعارض revision، تبديل الحساب، تسجيل خروج وجلسة جديدة، حماية الصور والحظر أثناء القراءة، وreload.

- **0 browser JavaScript errors / 0 external browser requests / 0 reward grants**.
- المقاسات **320 / 390 / 1280** والعربية RTL عند 390 بلا horizontal overflow. راجعت صور 320 و390 العربية بصريًا.
- عامل التنظيف أثناء اختبار Wizard نفذ 266 دورة وحذف 6 objects بلا فشل، وتوقف مع 0 طلب جارٍ.
- fault injection معلن: تأخير PUT/DELETE، فقد رد، عطل transport، SIGKILL، وتقديم موعد lease في البيانات الصناعية بدل الانتظار دقيقة في كل مرة.
- Auth وStorage والحذف والـSQL والجلسات فعلية محليًا. لا تمثيل مصطنع لصلاحية Security كي يمر الاختبار.
- Local advisors: 11 ERROR / 170 WARN، و0 finding في famo_identity؛ نفس baseline السابق. ليست نتيجة audit نظيفة للتطبيق كله.
- ESLint موجه للملفات الخمسة: 0 errors / 0 warnings. build وsyntax وbundle scope في validation.json.

[نتائج الخدمة](evidence/local-service-2026-10-13/results.json) · [نتائج Wizard](evidence/local-service-2026-10-13/wizard/results.json) · [Validation](evidence/local-service-2026-10-13/validation.json) · [Manifest/SHA-256](evidence/local-service-2026-10-13/manifest.json)

[320](evidence/local-service-2026-10-13/wizard/screenshots/wizard-320.png) · [390](evidence/local-service-2026-10-13/wizard/screenshots/wizard-390.png) · [1280](evidence/local-service-2026-10-13/wizard/screenshots/wizard-1280.png) · [Arabic 390](evidence/local-service-2026-10-13/wizard/screenshots/wizard-ar-390.png)

## إعادة الاختبار والتشغيل
بنفس COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER الموضحة في checkpoint السابق:
```powershell
node tests/competitions/local-service.mjs
$env:COMPETITION_MANAGED_SERVICE='true'
node tests/competitions/quality-wizard-browser.mjs
node node_modules/vite/bin/vite.js build
```
الاختبارات تنشئ ثم تزيل قواعد وخدمات وملفات صناعية مملوكة لها فقط.

لـrunner على قاعدة محلية صناعية **مجهزة مسبقًا بالعقود المقبولة**:
```powershell
node server/competitions/local-candidate/run-local-service.mjs
```
يحتاج environment التالي؛ لا يجهز schema أو يثبت OS service أو يبدأ خدمات شخص آخر:

| Environment | المعنى |
| --- | --- |
| COMPETITION_MEDIA_LOCAL_ONLY | القيمة المطلوبة synthetic |
| COMPETITION_MEDIA_PG_PORT | port لقاعدة loopback باسم مستخدم competition_test |
| COMPETITION_AUTH_ISSUER | origin خدمة GoTrue على http://127.0.0.1 |
| COMPETITION_SERIES_ID | UUID السلسلة الصناعية الموجودة |
| COMPETITION_MEDIA_STORAGE_URL | origin Storage المحلي |
| COMPETITION_MEDIA_STORAGE_TOKEN | credential الحالي للدور المحلي المقيد؛ لا يُحفظ في التقرير أو arguments |
| COMPETITION_HTTP_PORT | اختياري؛ الافتراضي 0 لاختيار port متاح |
| COMPETITION_UI_ORIGIN | origin معاينة محلية خلف reverse proxy يحافظ على Host/Origin؛ الافتراضي عنوان الخدمة |
| COMPETITION_MEDIA_INTERVAL_MS | اختياري؛ 30000 افتراضيًا |
| COMPETITION_QUALITY_WIZARD | true لتفعيل endpoints الخاصة بالـWizard |
| COMPETITION_PUBLISHED_READS | true لقراءات Competition المعتمدة؛ لا Publish أو Grant |

سجل local_service_started يعلن عنوان loopback؛ media_cleanup_cycle يعرض النتائج الآمنة؛ local_service_stopped يؤكد انتهاء الإيقاف. الخدمة تستمر ما دامت عملية runner تعمل. القتل المفاجئ يعالج عند التشغيل التالي عبر الـlease الحالي؛ لا auto-restart أو جدولة على مستوى نظام التشغيل ضمن هذه الخطوة.

## الباقي قبل أي rollout
دمج A11 الكامل ما زال غير مثبت: اختبار Wizard يستخدم شريحة self-edit المؤرشفة الموضحة في checkpoint السابق. لا تغيير صامت على عقدها. كذلك لم يُفعّل الربط داخل App المنشور أو تعميم عرض الصور الخاصة بكل الشاشات أو إنشاء profile مفقود. اختيار استضافة/الإشراف المستمر على worker واعتماد نشر Security يحتاجان خطوة مستقلة.

كل العمليات المحلية الخاصة بالاختبارات أُوقفت، وملفاتها المؤقتة أزيلت. لا Cloud mutation أو deployment أو push.

`VIP COMPETITION REWARD CONTRACT = CLOSED`
`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`
`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

Base: `ad2b9d6c4eea08b2e38a98b91302594385ac482e`
Local tag: `codex/competition-local-service-cleanup-20261013`
Commit النهائي: `git rev-parse codex/competition-local-service-cleanup-20261013`.
