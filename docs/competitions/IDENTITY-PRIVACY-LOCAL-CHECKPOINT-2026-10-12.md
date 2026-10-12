# FAMO WEEKLY GIFT CHAMPIONSHIP — COMPETITOR IDENTITY LOCAL CHECKPOINT

2026-10-12 · `codex/weekly-gift-continuation` · Local only.

`COMPETITOR IDENTITY CONSUMER = LOCAL READY`

`APPROVED IDENTITY SOURCE = SECURITY DEPENDENCY / NOT CONNECTED`

## اللي اتنفذ

- ربط اختياري للأسماء والصور في نفس صفوف Top 50 و«ترتيبي» خارج القائمة، مع Sender/Receiver منفصلين. النقاط والمراكز ومراكز الجوائز تفضل من المصدر السابق؛ معلومات الهوية لا تغيّرهم.
- الاسم البديل واحد عند غياب أو إخفاء الهوية. لا سبب حظر/حذف، ولا بريد أو wallet أو رابط بروفايل يُضاف للصف.
- صور بمصدر مسموح فقط، بدون referrer، وبديل بالحرف لو الصورة فشلت. أسماء عربية/إنجليزية مع bidi isolation وكسر الأسماء الطويلة على الموبايل.
- الرد مربوط بالحساب؛ تغيير الحساب أو التوكن أو source يفصل الطلب السابق. نفس الحماية عند تبديل Sender/Receiver، وlogout، ورفض الجلسة.
- فشل التحديث يحتفظ بالترتيب والنقاط ويخفي الأسماء والصور القديمة. مصدر الهوية له مهلة 4 ثوانٍ؛ الرد بعد المهلة أو بعد إلغاء الطلب لا يعيد التفاصيل.
- تفاصيل الهوية لها صلاحية عرض محلية 30 ثانية، وتختفي أثناء التحديث أو إخفاء الصفحة. الترتيب المقفول يستمر في طلب بيانات حديثة عند توصيل مصدر هوية؛ أسماء الفائزين لا تتجمد مع النتائج.
- التوصيل الافتراضي مقفول. الـHTTP المحلي الموثق ما زال يرجع مراكز مجهّلة. الـpreview المنفصل وحده يزوّد قرارات هوية صناعية معلنة، مع Auth وGift محليين فعليين.

## Security قبل التنفيذ

وضّحنا الاعتماد قبل تنفيذ الربط: الـpublic profile view الحالية لا تثبت تركيب الحظر المتبادل مع عقد الخصوصية الكامل. لم نجد تنفيذًا معتمدًا لـ`social_identities_v1` في الـbaseline المحلي؛ ملفات Task 3B القديمة تصف خطة غير مفعلة وتحذّر من تشغيل الـcandidate السابق.

[التعديل المطلوب وحدوده بالتفصيل](IDENTITY-SOURCE-SECURITY-DEPENDENCY-2026-10-12.md): مصدر هوية server-side مرتبط بالجلسة، يطبق عقد الخصوصية المعتمد والحظر والحذف، ويرجع whitelist صغيرة، مع اعتماد وصول الصور وسحبها. **لم ننفذ هذا المصدر أو نغيّر Security.**

لم نقرأ Cloud، ولم نعدّل Gift/Security/Staff/AuthContext/session bridge/VIP/migrations/ACL/RLS أو أي حالة Production. التطبيق الأساسي يحتفظ بالـunavailable adapter. لا زر أو endpoint Publish/Freeze/Grant جديد.

## الأدلة وحدودها

- **14/14** سيناريو تكامل/متصفح، باستخدام GoTrue v2.197.0 وPostgREST v13.0.7 وقاعدة PostgreSQL مؤقتة. الحسابات والأرصدة صناعية، وإنشاء الحسابات عبر GoTrue.
- **41/41** اختبارات focused models/identity/draft continuity/acceptance UI، منها **12** خاصة بحدود الهوية.
- فحص فعلي للحظر في الاتجاهين وحظر profile عبر `connections_allowed`، وحذف صف profile صناعي مع بقاء Gift facts والمراكز. هذا ليس اختبار مسار حذف حساب Production بالكامل.
- تبديل حسابات وتوكنات وlogout فعلية في AuthContext؛ رد هوية متأخر، فشل الشبكة، timeout، ورد له viewer مختلف لم يعيدوا البيانات القديمة.
- قرارات إخفاء اسم/صورة المنافس نفسها **صناعية لاختبار المستهلك**؛ لا ندّعي اختبار نظام خصوصية غير موجود أو جاهزية المصدر الحقيقي. لا fake RPC أو RLS أو guard محلي لتمرير الاختبار.
- freeze داخلي لدورة صناعية أثبت استمرار إخفاء الهوية مع الحفاظ على النقاط وعلامة المركز النهائي. لا جوائز صُرفت. ليس اعتمادًا لمسار lifecycle أو settlement جديد.
- **6 قياسات** EN/AR بعرض **320 / 390 / 1280**، كلها بدون horizontal overflow. أدلة Edge بviewports؛ ليست أجهزة هاتف فعلية.
- browser JavaScript errors: **0**، external browser requests: **0**، Competition grants: **0**.
- build وfrontend/test lint وdiff check ناجحون. الـbundle لا يتضمن مصدر الهوية التجريبي أو transport القراءة الجديد أو حسابات الاختبار. نص endpoint الخاص بـAdmin المحلي موجود أصلًا في البناء السابق؛ الـApp يمرّر endpoint افتراضيًا null، ولم يتغير هذا الربط. ملفات Security المحمية لم تتغير؛ المقارنة داخل قاعدة الاختبار أثبتت ثبات التعريفات وACLs.
- أُغلقت PostgreSQL وGoTrue/PostgREST وVite الخاصة بالتشغيل. preview القديم على 4178 لم يتغير.
- أول محاولة توقفت عند timeout لاتصال PostgreSQL قبل سيناريوهات العرض؛ محفوظة في `attempt-1-startup-timeout.json`. إعادة التشغيل نجحت دون إضعاف الحراس.

[نتائج المتصفح](evidence/identity-privacy-2026-10-12/results.json) · [التحقق وbuild hashes](evidence/identity-privacy-2026-10-12/validation.json) · [مصادر مراجعة الهوية وhashes](evidence/identity-privacy-2026-10-12/authority-audit.json)

[أسماء وصور desktop](evidence/identity-privacy-2026-10-12/screenshots/names-avatars-desktop.png) · [العربية 390](evidence/identity-privacy-2026-10-12/screenshots/identity-detail-ar-390.png) · [الإنجليزية 320](evidence/identity-privacy-2026-10-12/screenshots/identity-detail-en-320.png) · [هوية مخفية مع بقاء المراكز](evidence/identity-privacy-2026-10-12/screenshots/opaque-preserved-ranks.png)

## Admin والعقود المحفوظة

الـLeaderboard component مشترك مع عرض النتائج في Admin. التغيير لا يعطي Admin صلاحية هوية إضافية؛ توصيله الحقيقي ينتظر نفس المصدر المعتمد. اختبارات draft continuity وparity الخاصة بالـmodels نجحت؛ لم نكرر رحلة تحرير Admin الكاملة في المتصفح في هذا الـcheckpoint.

`gift_acceptance_v1` / `accepted_at` ثابتان كما في الـcheckpoint السابق؛ لا إعادة تسمية إلى strict `settled_at`.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

## الملفات والإعادة

- `src/features/competitions/identities.js`: تنقية الهوية، allowlist الصور، المهلة والإلغاء.
- `CompetitorAvatar.jsx` و`useIdentityFreshness.js`، مع تعديلات shared views/read API/session داخل نفس المجلد.
- `tests/competitions/identities.test.mjs` و`identity-browser.mjs` و`identity-preview/`. الـpublished fixture فقط أضيف له اختيار مدة الدورة مع الاحتفاظ بالافتراضي السابق.
- [كل ملفات هذا checkpoint وSHA-256](evidence/identity-privacy-2026-10-12/manifest.json).

الإعادة: اضبط `COMPETITION_PG_BIN` و`COMPETITION_PLAYWRIGHT` و`COMPETITION_BROWSER` كما في الـAuth checkpoint، ثم `node tests/competitions/identity-browser.mjs`. لا يقبل الـharness عنوان قاعدة بعيدًا.

الـbase هو `9f2c22be5e7948dd1b323b3a73c55f6164773045`. الـtag المحلي النهائي:
`codex/competition-identities-local-20261012`.
استخرج الـcommit بـ`git rev-parse codex/competition-identities-local-20261012`.

المتبقي قبل أسماء وصور فعلية: اعتماد وتنفيذ مصدر Security المذكور ثم اختباره محليًا تحت جلسات متعددة وطلبات media فعلية. الجوائز وVIP والتنفيذ في البيئة المستهدفة تظل gates مستقلة. لا deployment أو push أو Production mutation.
