# FAMO WEEKLY GIFT CHAMPIONSHIP — SECURITY IDENTITY LOCAL CHECKPOINT

2026-10-12 · Local only · branch `codex/weekly-gift-continuation`.

`COMPETITOR IDENTITY SOURCE = LOCAL SECURITY CANDIDATE IMPLEMENTED AND CONNECTED`

`RELATIONSHIP PRIVACY CONTRACT = CONNECTIONS MUTUAL FOLLOWS / ACCEPTED`

المصدر المحلي الحقيقي بقى يقرأ الاسم من `profiles` وسياسة العرض المحفوظة على السيرفر، تحت جلسة GoTrue متحققة. لم يعد الـpreview الجديد يعتمد على قرارات إظهار/إخفاء صناعية. الحسابات والصور والأرصدة نفسها بيانات اختبار صناعية فقط. ده مش تشغيل Production ولا اعتماد لنظام الخصوصية في التطبيق كله.

## التغييرات التي وُضحت قبل التنفيذ

- إضافة schema خاصة `famo_identity`، وجدولي `visibility` و`avatars`. سياسة مفقودة أو غير مفهومة تمنع الكشف لغير صاحب الحساب.
- دور داخلي `famo_identity_host` بدون login أو bypass RLS أو قراءة مباشرة للجداول. له أربع دوال دخول فقط؛ المساعدات لا تُتاح له أو للعملاء.
- تسع دوال خاصة، SECURITY DEFINER/search_path فارغ ومراجع مؤهلة بالكامل؛ لأن القراءة تجمع Auth والخصوصية والحظر والترتيب داخل حدود السيرفر. لا دوال public أو RPC عميل جديد ولا انتحال service_role.
- HTTP محلي opt-in، وربط الاسم والصورة بنفس الحساب والتوكن والبطولة وSender/Receiver.
- مصدر صور خاص يراجع الإذن عند طلب bytes الصورة، بدل استخدام أو نسخ `profiles.avatar_url` العام.

بعد ظهور تعارض النص القديم، اعتمد المستخدم أن الصداقة هي المتابعة المتبادلة، والمشتركون شخص ثالث صديق للطرفين. التنفيذ يستخدم `connections_mutual` الحالي؛ لا يستخدم طلب صداقة قديمًا أو pending invite لإثبات الإذن. الشخص الثالث يجب أن يكون حسابًا صالحًا وغير محظور من الطرفين، ولا تُكشف هويته في الرد.

الـcandidate اتولد بـSupabase CLI ثم نُقل إلى `server/security/local-candidate/`، **خارج migrations النشطة**. لا تعديل في Gift/Staff/VIP/AuthContext/session bridge أو دوال Security الحالية. installer يقارن أسلاف Connections/Quality وتعريفات وACLs والسلطات الحالية ويوقف عند drift.

## العقد المحلي

- المصدر يستخرج المشاهد من الجلسة المتحققة؛ لا يقبل viewer/user/role من body أو query string.
- حفظ سياسة Competition identity خاص بصاحب الحساب فقط: everyone/friends/mutual/nobody وfull/hidden. ليس تطبيقًا لإعدادات 18 قسمًا أو تفعيلًا للـprivacy flags القديمة. لا استيراد تلقائي لمسودات localStorage.
- لغير صاحب الحساب: يجب أن تسمح السياسة الجديدة **و**إعداد profileVisibility القديم بالقيمة public **و**Quality guard. Staff لا يتجاوز سياسة الخصوصية الجديدة.
- الحظر في الاتجاهين، profile blocked، Auth banned/deleted، وuser_bans الفعّال يمنعون الكشف. حساب محذوف أو صف profile مفقود يصبح هوية مبهمة دون تغيير النقاط.
- إجابة الهوية تحتوي فقط viewer_id وهوية Top 50 + ترتيبي إن وُجد: user_id/visible/display_name/avatar_url. لا email/wallet/settings/سبب حظر أو حذف.
- سياق الدورة ومسار Sender/Receiver على السيرفر يحددان الأشخاص المسموح طلبهم. لا endpoint عام للاستعلام عن IDs عشوائية.
- القراءة تستخدم READ COMMITTED مع فحص جديد في statement أخير قبل التسليم؛ session bridge يعيد فحص JWT والجلسة وعائلة refresh tokens قبل COMMIT. اختبارات الوقف بين القراءتين تثبت سحب الإذن أثناء الطلب.
- ranking/freeze مستقلان عن الهوية. النتائج النهائية تعيد قراءة هوية حالية؛ أسماء وصور الفائزين لا تتجمد في snapshot.

## حماية الصور وحدودها

المخزن المحلي `famo_identity.avatars` يحفظ PNG محدودًا بـ64 KiB، ومعرّف نسخة فريد. لا وصول عميل مباشر أو upload أو fetch لرابط خارجي. PNGs الاختبار صغيرة صناعية لإثبات النقل وفك الصورة، وليست صور مستخدمين.

المسار `/competition-identity-media/:cycle/:mode/:user/:asset.png` يحتاج Bearer موثّق وsame-origin. يفحص الحساب والحظر والخصوصية وعضوية القائمة والنسخة الحالية من جديد، ويرجع 404 مبهمًا للهدف غير المتاح. لا token في URL ولا signed/public fallback. إخفاء/تغيير نسخة الصورة يسقط الرابط القديم. blurPhotosForNonMatches=true أو مجهول يمنع الصورة لغير صاحبها؛ لم نخترع عقد matches جديدًا.

الواجهة تطلب bytes بـAuthorization ثم تنشئ Blob URL محليًا؛ تفصل ملكيته عند تبديل الحساب/التوكن/المصدر/الرابط، تلغي الطلب السابق وتسحب Object URL عند التنظيف. لا referrer أو third-party tracking request.

هذه الحماية **لا تسترجع صورة سبق لمشاهد مسموح تنزيلها**، ولا تجعل روابط الصور العامة القديمة خاصة. التفاصيل المعروضة بالفعل لها صلاحية المستهلك السابقة حتى 30 ثانية؛ تختفي عند التحديث أو إخفاء الصفحة أو انتهاء الصلاحية. لا ندّعي invalidation فوريًا عبر Realtime أو حظرًا يسبق فحص الإذن الأخير لكل سباق ممكن.

## الأدلة

- **22/22** سيناريو source/HTTP/متصفح نجحت: صلاحيات الجداول والدوال، سياسات العرض، mutual follows/shared friend، الحظر، Quality، حذف profile وحذف Auth الناعم والنهائي، session revocation، حماية media، الردود المتأخرة، تبديل Sender/Receiver والحساب والتوكن وlogout.
- GoTrue **v2.197.0** وPostgREST **v13.0.7** مثبتان بالـdigest، PostgreSQL محلي مؤقت؛ إنشاء الحسابات وتسجيل الدخول والتوكنات من Auth الفعلي. الـAuthContext bootstrap DTO التجريبي السابق بقي كما هو؛ مصدر الهوية الجديد ليس ذلك الـDTO.
- Top 50 / Top 10 winner zone / own rank 53 من Gift facts فعلية داخل fixture محلي. Final freeze داخلي لدورة صناعية فقط؛ **0 reward grants**.
- **41/41** focused regression tests للهوية وUI models وdraft continuity وacceptance presentation.
- **13/13** سيناريو regression للـauthenticated HTTP القديم؛ Node يسجل **14/14** باحتساب الـparent test. شملت draft save/create/retry وسحب الصلاحية أثناء lock wait، وكلها نجحت.
- build وfrontend/server/test lint وdiff check نجحوا. فحص bundle يستبعد المصدر المحلي الجديد وحسابات الاختبار؛ default Competition adapter ما زال unavailable.
- ستة قياسات Edge: EN/AR × **320 / 390 / 1280**، جميعها بدون horizontal overflow. ليست أجهزة هاتف فعلية.
- **0 JavaScript errors** و**0 external browser requests**.
- مقارنة **303** دوال سابقة مع بقاء السلطات القائمة unchanged. لا مساس بالـProduction adapter الافتراضي أو وصلة Admin الافتراضية.
- الاختبار الأول احتاج تصحيح تمثيل rank bigint كنص، ثم تجهيز profile ناقص فعليًا لاختبار Quality، ثم توجيه pause إلى صورة المنافس المقصود لأن صورة «ترتيبي» قد تطلب أولًا. التشغيل النهائي كامل وناجح؛ لقطة المحاولة السابقة محفوظة باسم attempt-before-targeted-media-pause.
- الفحص المحلي `supabase db advisors --db-url 127.0.0.1... --type all` اكتمل. **ليس تقريرًا نظيفًا للـbaseline كله**: 11 ERROR و165 WARN، منها v_users_admin وsecurity_definer views وصلاحيات/فهرسة قائمة في public. أربع WARN الخاصة بتعدد permissive policies ظهرت أيضًا باسم الدور الجديد على جداول public قائمة؛ لا تعني منحه صلاحية عليها. لم نعدل تلك السياسات. لا finding يشير إلى كائن داخل schema famo_identity؛ الـACL/RLS والدخول المحدود فُحصت مباشرة أيضًا.

[نتائج السيناريوهات](evidence/security-identity-2026-10-12/results.json) · [Model regression](evidence/security-identity-2026-10-12/model-tests.txt) · [Local advisors](evidence/security-identity-2026-10-12/local-advisors.json) · [Validation](evidence/security-identity-2026-10-12/validation.json)

[عربي 390](evidence/security-identity-2026-10-12/screenshots/security-detail-ar-390.png) · [إنجليزي 320](evidence/security-identity-2026-10-12/screenshots/security-detail-en-320.png) · [Desktop](evidence/security-identity-2026-10-12/screenshots/security-detail-en-1280.png)

## حدود التوصيل وما تبقى

1. مصدر الصور الحالي backend محلي خاص في PostgreSQL. توصيل خدمة الرفع/التصغير والتخزين الخاصة الحقيقية، ومراجعة الروابط العامة السابقة وترحيل صور فعلية، يحتاج عقد ومراجعة مستقلة. لا هجرة بيانات فعلية في هذا العمل.
2. تعميم إعدادات الخصوصية على بقية المنتج وربط Settings UI بعقد الأقسام الكامل خارج هذا المصدر المحدود. لا تفعيل social_identities_v1 القديم أو FLAGS.
3. التشغيل الإنتاجي يحتاج مراجعة Security للـcandidate، هوية service DB بأقل صلاحيات في البيئة المستهدفة، وسياسة تخزين ومعدلات طلب وتشغيل معتمدة. اسم competition_test واتصال loopback شرط لهذا الـharness فقط؛ ليس اعتماد نشر.
4. صفحة Admin تحافظ على صلاحياتها الحالية؛ لا امتياز أسماء أو صور إضافي للموظفين. اختبارات HTTP القديمة تُراجع الحفظ وسحب الصلاحية. لم نكرر رحلة Admin المرئية الكاملة ولم نضف واجهة Staff لإدارة خصوصية الآخرين.
5. Preview محلي معزول، أُغلقت خدماته بعد الاختبار. لا نشر أو push أو Cloud mutation. preview 4178 القديم لم يتغير.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

`gift_acceptance_v1 / accepted_at` ثابتان؛ لم نُعد تسمية العقد إلى strict settled_at.

## الملفات وإعادة التشغيل

- `server/security/local-candidate/20261012210612_competition_identity_local_candidate.sql`: الجداول والدوال والصلاحيات.
- `server/security/local-candidate/install-identity.mjs`: local preflight ومقارنة authority.
- `server/security/local-candidate/identity-source.mjs`: مصدر موثّق مع فحص نهائي.
- `server/competitions/local-candidate/authenticated-http.mjs`: routes اختيارية للهوية وسياسة المالك والصور.
- `src/features/competitions/identity-source.js` و`read-api.js` و`identities.js` و`CompetitorAvatar.jsx`: نقل مرتبط بالجلسة وعرض صورة محمي.
- `tests/competitions/security-identity-browser.mjs` و`security-identity-preview/`: تكامل المصدر الفعلي واختبارات المتصفح.
- [Manifest وSHA-256](evidence/security-identity-2026-10-12/manifest.json).

الإعادة بعد ضبط COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER حسب Auth checkpoint:

```powershell
node tests/competitions/security-identity-browser.mjs
node --test tests/competitions/identities.test.mjs tests/competitions/ui-model.test.mjs tests/competitions/draft-continuity.test.mjs tests/competitions/published-model.test.mjs tests/competitions/acceptance-ui.test.mjs
node node_modules/vite/bin/vite.js build
```

Base: `82ad0eee6384280cda1e58bfc6658709ff2b4aaf`.
Tag المقصود لهذا checkpoint: `codex/competition-security-identity-local-20261012`.
الـcommit النهائي هو ناتج `git rev-parse codex/competition-security-identity-local-20261012`.
