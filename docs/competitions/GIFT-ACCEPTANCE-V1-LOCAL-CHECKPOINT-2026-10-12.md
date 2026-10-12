# FAMO — Gift/Security acceptance v1 / LOCAL checkpoint
Date: 2026-10-12

**تم ربط العقد البديل بنسخ Gift/Security المحلية: 28 حالة سلوكية نجحت، أي 29/29 Node test entries، في 43.154 ثانية.** الاختبارات تستخدم PostgreSQL محليًا ودوال الهدايا المحفوظة فعليًا، مع حسابات وأرصدة صناعية.

## القرار المسجل

- GIFT ACCEPTANCE V1 PRODUCT CONTRACT = ADOPTED FOR LOCAL INTEGRATION
- GIFT/SECURITY ACCEPTANCE V1 = LOCAL CANDIDATE VERIFIED
- WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY
- VIP COMPETITION REWARD CONTRACT = CLOSED
- VIP GRANT ADAPTER = NOT IMPLEMENTED YET
- ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

الاعتماد المحلي هنا يتبع موافقة المستخدم «ممتاز يا صاحبى . استمر» على اقتراح اعتماد البديل وربطه بالنسخ المحلية. القاعدة المعتمدة لهذه النسخة:

    starts_at <= accepted_at < ends_at

accepted_at عينة وقت من السيرفر عند مرحلة القبول المنطقية، ولا تصبح حقيقة ناجحة ودائمة إلا إذا نجحت نفس المعاملة. القبول قبل النهاية مع COMMIT بعدها يُحتسب. الإغلاق ينتظر معاملات دخلت القبول؛ مهلة القفل تلغي محاولة الإغلاق وحدها وتطلب إعادة المحاولة، دون إلغاء Gift.

هذا تعديل Product صريح للنطاق المحلي. لا نسمّي accepted_at باسم settled_at ولا نزعم أنها لحظة COMMIT الفعلية. تقرير التجربة السابق الذي يقول NOT ADOPTED يظل سجلًا تاريخيًا؛ هذا التقرير هو اعتماد وربط النسخة المحلية التالية. لا يجيز أي تفعيل Production.

## ما تغير في Gift/Security

سبق التنفيذ توضيح النطاق للمستخدم: سبع نقاط لالتقاط هوية الوحدة، قبول مؤجل داخل نفس المعاملة، وتصحيح فحص status:error في Legacy. لم تتغير الأسعار أو معادلات الأموال أو صلاحيات الاستدعاء.

| الدالة | التعديل المحلي |
|---|---|
| famo_private.settle_stage_gift | التقاط sent_gift_id بعد الآثار التابعة؛ يخدم Room وBroadcast ومسارات PK التي تستدعيه |
| public.send_gift_secure | RETURNING id والتقاط وحدة Chat بعد الأثر المالي والـtriggers |
| public.send_profile_gift | التقاط هوية السجل بعد الإشعار |
| public.send_post_gift | التقاط post_gifts.id وصاحب المنشور المحسوم داخل الدالة |
| public.use_bag_gift | التقاط حدث Bag الحقيقي، بلا خصم Coins جديد وبلا عدّ مرآة Room مرة أخرى |
| public.send_gift(text, integer overload) | التقاط gifts.id وv_catalog_id المحسوم؛ لا إعادة تخمين من الاسم لاحقًا |
| public.send_gift(bigint, text overload) | التقاط v_sent_gift.id فقط في مسار status:ok |
| famo_private.legacy_gift_request | status:error يفشل ولا يحصل على إيصال نجاح محفوظ؛ النجاح الصريح مطلوب |

الـinstaller يطابق تعريفات وACLs الدوال الـ15 مع لقطة 12 أكتوبر المحفوظة. يراجع حقول owner/security_definer/config المتاحة في اللقطة، ثم يثبت أن metadata جميع الدوال الأصلية ظل كما كان قبل التعديل. فحص before/after شمل **297 دالة**: تغيرت الأجسام الثمانية المحددة فقط، وبقيت كل ACL/owner/security_definer/search_path الأصلية، وصلاحيات الجداول وRLS والسياسات والـtriggers الأصلية كما كانت.

هذه مطابقة للقطة محفوظة وليست قراءة حديثة من Production. شاهد [التعريفات والـhashes](evidence/gift-integration-2026-10-12/function-verification.json)، و[diff الدوال](evidence/gift-integration-2026-10-12/gift-functions.patch). التعريف الكامل قبل وبعد محفوظ بجوارهما.

## بروتوكول القبول والإغلاق

1. كل دالة Gift موثوقة تلتقط نوع المصدر وهويته والهدية والمرسل والمستقبل وكمية الوحدة 1. كمية طلب Room/Broadcast تتحول إلى الوحدات الفعلية، ولا تُستنتج من آخر إيصال أو عدد الطلبات.
2. تتجمع وحدات المعاملة في group دائم بهوية UUID. source_xid وtransaction_started_at لتحديد سياق المعاملة فقط؛ لا يُستخدم وقت بدايتها في cutoff.
3. constraint trigger مؤجل يأخذ أقفال قبول مشتركة للمسابقات المعنية بترتيب ثابت، ثم يأخذ clock_timestamp واحدًا للمجموعة، ويكتب القبول ونقاط المسابقة في نفس المعاملة.
4. لا يوجد إيصال منفصل بعد COMMIT. الفشل أو ROLLBACK يزيل المصدر وآثاره والقبول والـattribution معًا. الـretry من بوابة gift_requests يحتفظ بالهوية والوقت والوحدات الأصلية.
5. الإغلاق يأخذ القفل الحصري المقابل، ثم يقرأ بعبارات READ COMMITTED جديدة. يجمّد Sender وReceiver ويغلق النافذة ذريًا. الأسماء الواضحة last_accepted_at وcontract_version تمنع خلطها بعقد settled_at القديم.
6. الـadapter المحلي يرجع retry_required عند lock_timeout. بعد الإغلاق لا يعاد فتح attribution؛ Gift متأخر يظل صحيحًا وتُحفظ تسويته العادية ووقت قبوله، دون تغيير ترتيب المسابقة المغلق.
7. final=true يعني أن الترتيب مجمّد؛ الحالة تظل settlement_pending وrewards_granted=false. لا صرف، ولا VIP mutation.

تسجيل/نشر نافذة مسابقة مستقبلًا يحتاج Staff authority معتمدًا وتكوينًا مجمدًا ذريًا. لا يوجد Publish API في هذا المرشح.

## الدليل المنفذ

[نتائج الحالات والأثر المالي](evidence/gift-integration-2026-10-12/integration-results.json) تسجل:

- Chat / Profile / Post / Room / Bag / Legacy بالنوعين: مقارنة فرق Coins/Gems/XP والمخزون والرسائل والعمولات قبل الربط وبعده باستخدام نفس الدوال الأصلية. كل الفروق متطابقة.
- Classic Broadcast: admission الحقيقي، 3 وحدات و3 أحداث مرآة، 3 نقاط فقط، ثم replay دون خصم أو إضافة أخرى. مدخل PK غير المتاح يظل مرفوضًا.
- نفس request key بالتوازي ينفذ مرة واحدة؛ إعادة استخدامه بمحتوى مختلف تفشل. Legacy status:error لا يحفظ إيصالًا ولا قبولًا.
- رفض المرسل المزور، self، block، catalog غير الموجود، Room غير الموجود؛ منع العميل من كتابة الحقائق أو الوقت أو الإغلاق أو استدعاء الدوال المقيدة.
- فشل وحدة لاحقة من طلب Room متعدد الوحدات يرجع الوحدات السابقة والأموال والقبول المؤقت. فشل الإيصال وROLLBACK بعد أخذ العينة لا يتركان قبولًا.
- وقت واحد للمرسل والمستقبل، Top 50، عشر مراتب فائزة فقط، own rank خارج الخمسين، وجوائز Receiver من VIP دون Coins.
- cutoff دقيق بالـmicrosecond: starts_at مشمول، ends_at مستبعد. بداية المعاملة قبل النهاية لا تنقذ قبولًا حدث بعدها. الهدية قبل starts_at تظل صحيحة دون نقاط.
- انقطاع socket قبل COMMIT، ثم retry؛ وفقد رد COMMIT الحقيقي بعد نجاحه، ثم replay بنفس الوقت دون مضاعفة.
- قفل tail داخل المعاملة بعد القبول وقبل COMMIT؛ finalizer ينتظر، ثم timeout يرجع دون نتيجة جزئية، والمحاولة التالية تُدرج الهدية بعد نجاح COMMIT.
- المعاملة التي لم تدخل القبول لا تمنع الإغلاق. REPEATABLE READ يرفض عند ingestion/freeze، وقراءة leaderboard وحدها يمكنها استخدام snapshot ثابت.
- تعطل PostgreSQL المحلي بأسلوب immediate ثم WAL redo؛ تبقى الحقائق والوقت والأموال كما هي، والـretry لا يكرر الأثر.

شواهد التشغيل الأخير:
- COMMIT reply مفقود: accepted_at = 2026-10-12 18:37:24.481463+02.
- قبول مع COMMIT متأخر: accepted_at = 2026-10-12 18:37:29.739569+02؛ closed_at = 2026-10-12T18:37:34.220764+02:00.
- محاولة الإغلاق المحددة بمهلة 80ms رجعت retry بعد نحو 92.3ms في هذه العينة. هذا قياس اختبار، وليس SLA.
- آخر Gift قبل اختبار التعطل احتفظ بـ2026-10-12 18:37:38.809215+02 بعد recovery.
- ESLint no-undef/no-unused-vars نجح للملفات الستة الجديدة من JavaScript.

## حدود الأدلة والمداخل التي ما زالت مغلقة

- قاعدة الاختبار جديدة ومؤقتة على 127.0.0.1، بمالك competition_test. تُستعاد owner/ACL الأصلية تحت postgres داخلها فقط؛ لم نستخدم service-role claim لتنفيذ Gifts.
- ملفات Security التاريخية وحواجز predecessors تُطبق كما هي. بيانات الحسابات تُزرع كـfixtures ثم تُعاد كل triggers قبل أي Gift. انتقال draft إلى active هو إعداد بيانات اختبار محصور؛ ليس تنفيذًا مزيفًا لصلاحية Staff.
- تخزين Chat وcron وخدمات account provisioning وmedia observations تمثل حدود البيئة المحلية؛ cron يسجل ولا ينفذ. ليست هذه اختبارات Auth provider أو LiveKit أو جهاز حقيقي.
- قواعد room_voice_access الأصلية محفوظة؛ هذا الاختبار لا يدّعي أن كل Gift في Room عامة يحتاج عضوية joined، ولا يغير تلك السلطة.
- اختُبر Classic إيجابيًا وPK غير المتاح سلبيًا. لم نصطنع battle في Team2v2 لتجاوز الحاجز الموجود؛ التشغيل التنافسي الكامل لـPK ليس مُثبتًا بهذا التقرير.
- idempotent replay يخص البوابة القائمة ذات request key. الاستدعاءات الداخلية المباشرة بلا request key لم تحصل على عقد retry جديد مختلق.
- قبول الساعة يعتمد على clock_timestamp وبيئة السيرفر. لم نغير ساعة الجهاز أو نثبت سياسة انحراف الساعة/HA/replication/توقف السيرفر الحقيقي. لا يوجد وعد بحد أقصى لمدة إغلاق النتائج.
- الوحدات وattribution المحفوظان يدعمان إعادة بناء leaderboard والتدقيق، حتى لو حذف منشور مصدره. لا backfill لهدايا أو إيصالات قديمة، ولا ترحيل بيانات حقيقية.
- المرشح خارج supabase/migrations، ولا يستورده التطبيق أو preview. unavailableCompetitionAdapter يظل حد التطبيق الحقيقي. لا endpoint جديد ولا زر Publish/Grant يوحي بسلطة حقيقية.
- Staff competition permissions، adapter إنتاجي مصادق عليه، وربط صرف الجوائز بالنتائج المجمدة لا تزال أبوابًا منفصلة. جداول grants القديمة لم تُملأ ولم تُنفذ. VIP adapter مؤجل بعقده المغلق.
- لا تغييرات UI/Rooms banner في هذه الخطوة، ولا صور متصفح جديدة؛ دليل هذه الخطوة source + PostgreSQL + TCP/recovery محلي.
- لا Cloud read/mutation خاص بالمشروع، لا Production، لا deploy، لا push، لا مكافآت أو Gift مدفوعة حقيقية.

## الملفات وإعادة التشغيل

الملفات التنفيذية الجديدة:
- server/competitions/local-candidate/gift-acceptance-v1.sql
- server/competitions/local-candidate/install-gift-acceptance.mjs
- server/competitions/local-candidate/accepted-adapter.mjs
- tests/competitions/gift-security-baseline.mjs
- tests/competitions/gift-broadcast-baseline.mjs
- tests/competitions/gift-integration.fixture.mjs
- tests/competitions/gift-integration.test.mjs

[manifest بالـSHA-256 بعد توحيد نهايات الأسطر إلى LF](evidence/gift-integration-2026-10-12/manifest.json) يضم الملفات الجديدة وأدلة المراجعة. لم تتغير migration سابقة أو source التطبيق.

    $env:COMPETITION_PG_BIN = 'C:\path\to\postgres17\bin'
    node --test tests/competitions/gift-integration.test.mjs

يتطلب مكتبة pg الموجودة في server/competitions/node_modules. لا يقبل DATABASE_URL ولا اتصالًا بعيدًا. استخدم نفس worktree مع binaries PostgreSQL 17 وtest_decoding المطابقين؛ تستعمل أداة crashRestart إمكانات الـharness الموجودة وتزيل cluster الخاص بها فقط.

Branch: codex/weekly-gift-continuation
Parent: 07425d422013208758e7ddbf28d5fbb1e5660b8a
Local tag: codex/competition-gift-acceptance-v1-local-20261012
Revision: commit containing this report, resolved by the tag above.

الخطوة التالية: مراجعة هذا diff كحزمة Gift/Security محددة واعتماد متطلبات التشغيل والصلاحيات للبيئة المستهدفة، ثم بناء Staff/server adapters مع استمرار منع النشر والصرف حتى التفويض الخاص بهما.
