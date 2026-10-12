# FAMO WEEKLY GIFT CHAMPIONSHIP — AUTHENTICATED READS LOCAL CHECKPOINT

التاريخ: 2026-10-12. الحالة: **LOCAL READ INTEGRATION READY**. العمل على `codex/weekly-gift-continuation` فقط.

## ما تم

- ربط Championships Hub وصفحة الأسبوع وSender/Receiver والنتائج المجمدة بقراءة PostgreSQL فعلية داخل الـhost المحلي، تحت `gift_acceptance_v1`.
- إظهار الهدية المثبتة للأسبوع والعد التنازلي وUpcoming وFinished/history، مع Reward tiers منفصلة لكل leaderboard.
- Top 50 يعرضون كمنافسين، ومراكز 1–10 فقط ضمن جوائز بيانات الاختبار. المصدر يدعم الحدود ومراكز الجوائز القابلة للضبط في الـfoundation.
- «ترتيبي» يأتي من هوية الجلسة المتحقق منها على السيرفر؛ الاختبار أثبت المركز 53 خارج القائمة، ثم الانتقال للمركز الأول بعد زيادة النقاط.
- كل قراءة للترتيب تحمل نسخة البطولة والجوائز من نفس SQL snapshot. العرض يستخدم تلك النسخة لمراكز الجوائز وعلامات الفائزين، حتى عند تغيّر lifecycle بين الطلبات.
- rank/score/Gift ID تعبر كـdecimal strings. الأوقات تحتفظ بدقة PostgreSQL؛ تنسيق النقاط يستخدم BigInt.
- تغيير الحساب أو التوكن يفصل الطلبات السابقة. رد متأخر لحساب سابق لا يعيد ترتيبه. 401/403 يمسح بيانات القراءة؛ فشل الشبكة يحتفظ بآخر ترتيب مع تنبيه واضح وإعادة محاولة.
- واجهة Admin الحالية ما زالت منفصلة بصلاحياتها؛ أثبتنا الاحتفاظ بالمسودة dirty بعد refresh، وإخفاء المحرر بعد سحب الصلاحية، مع استمرار القراءة العادية للحساب المؤهل.

## حدود Security قبل التنفيذ وبعده

تم توضيح إضافة مسارات GET المحلية واشتقاق هوية صاحب الترتيب ورفض الحساب غير المؤهل قبل كتابة التغييرات. لا تعديلات جديدة في Gift functions أو Staff SQL أو session bridge أو AuthContext أو VIP أو migrations أو App composition.

المسارات تحت `/__competition_local/api`: `/competitions`، `/competitions/:id`، `/competitions/:id/leaderboards/sender|receiver`. تشغيلها يتطلب `enablePublishedReads: true` داخل host الاختبار. القيمة الافتراضية false، والتطبيق المبني ما زال يستخدم unavailable adapter؛ لا تبديل من URL أو environment أو localStorage.

السيرفر يتحقق من JWT والجلسة وrefresh family، ثم من وجود profile وعدم الحظر، ويعيد الفحص قبل COMMIT. البيانات تُقرأ باستعلام واحد تحت READ COMMITTED داخل transaction للقراءة فقط. هذا يسمح بفحص logout جديد أثناء الطلب؛ لا ندّعي إلغاءً متسلسلًا حتى لحظة وصول الرد للمتصفح.

المخرجات allowlist فقط: لا source IDs أو XIDs أو wallet fields أو بريد أو بيانات Staff أو حقول catalog خاصة. لا أسماء أو صور للمتنافسين حاليًا؛ تظهر placeholders حتى اعتماد public-profile projection يحترم الخصوصية والحذف. reward catalog فارغ حتى اعتماد مصدره.

تم تثبيت Gift/Staff candidates المقبولة سابقًا داخل قاعدة مؤقتة فقط لاختبار التكامل. اختبارات المقارنة أثبتت ثبات تعريفات Security وACLs بعد ذلك التثبيت طوال مسار القراءة. لا endpoint أو زر Publish/Freeze/Grant جديد.

## عقد الوقت والجوائز

العقد المحلي الحالي **gift_acceptance_v1** وحقله **accepted_at**؛ ليس إعادة تسمية لعقد settled_at الأصلي. القبول قبل النهاية يمكن أن يُحتسب بعد COMMIT لاحق، وتثبيت النتائج ينتظر عمليات القبول الموجودة وفق العقد البديل المقبول سابقًا.

في هذا التشغيل، انتظرنا نهاية الدورة الفعلية في PostgreSQL. الهدية التالية للنهاية نجحت في Gift ledger ولم تغيّر نقاط البطولة. اختبرنا البداية الشاملة والنهاية المستبعدة ودقة microsecond. Retry لنفس Gift احتفظ بوقت القبول الأصلي ولم يكرر النقاط؛ rollback والهدية غير المميزة لم تضيفا نقاطًا. استُخدم freeze الداخلي على بيانات صناعية للاختبار فقط؛ كلا leaderboard أصبحا نهائيين والجوائز ظلت غير مصروفة.

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

لا تغيير في بانرات Rooms أو قاعدة VIP المقبولة.

## الأدلة

- **13/13** سيناريو تكامل عبر GoTrue v2.197.0 وPostgREST v13.0.7 وPostgreSQL محلي، مع AuthContext الفعلي وGift functions الفعلية بحسابات وأرصدة صناعية. إنشاء الحسابات تم عبر GoTrue signup؛ استدعاءات Gift داخل harness وليست paid sends من واجهة Production.
- **29/29** اختبارات model/presentation/draft continuity.
- **14/14** Node HTTP entries لحماية Admin، تشمل 13 حالة وparent. هذه المجموعة تستخدم issuer صناعيًا موقعًا وحارس Staff الفعلي؛ مجموعة التكامل أعلاه تستخدم GoTrue الحقيقي.
- EN/AR عند **320 / 390 / 1280**: 12 قياسًا للـHub والنتائج، بلا overflow. صور Edge Desktop بviewports مختلفة؛ ليست أجهزة هاتف فعلية.
- browser JavaScript errors: **0**. external browser requests: **0**. Competition grants: **0**.
- build وlint وdiff check نجحوا. bundle الرئيسي: `dist/assets/index-9d952047.js`. فحص الـbundle لم يجد بيانات الاختبار أو الربط المحلي الجديد.
- أُغلقت containers وقواعد الاختبار المؤقتة. preview القديم على 4178 لم يتغير؛ ليس هو جلسة التكامل الموثقة هنا.

[نتائج التكامل](evidence/published-reads-2026-10-12/results.json) · [Admin HTTP](evidence/published-reads-2026-10-12/admin-regression/http-results.json) · [Build/scope/hashes](evidence/published-reads-2026-10-12/validation.json)

[الترتيب الفعلي ومركزي 53](evidence/published-reads-2026-10-12/screenshots/active-own-rank-53.png) · [نتائج عربية 390](evidence/published-reads-2026-10-12/screenshots/finished-ar-390.png) · [Hub 320](evidence/published-reads-2026-10-12/screenshots/hub-en-320.png) · [نتائج 1280](evidence/published-reads-2026-10-12/screenshots/finished-en-1280.png)

أثناء إعداد harness صححنا مقارنة نفس timestamp بين UTC والمنطقة المحلية، ومحدد disclosure يشمل الرمز الزخرفي. رفض حارس overlap دورة متداخلة، فصار السيناريو يتابع دورة واحدة حتى نهايتها الفعلية. لم نُضعف الحارس أو عقد التوقيت لتجاوز الاختبارات.

## المتبقي

اعتماد public profile/reward catalog projection، واعتماد host وACLs وAuth contract للبيئة المستهدفة، ثم إجراء اعتماد Gift/Staff candidates هناك بشكل مستقل. تنفيذ الجوائز على السيرفر وVIP grant adapter ما زالا غير منفذين. لم يحدث Cloud mutation أو نشر أو push أو استخدام بيانات/أرصدة حقيقية.

الخطوة العملية التالية هي تجهيز ربط الأسماء والصور بمصدر عرض معتمد، ومراجعة عقد صلاحيات host المستهدف قبل أي توصيل حقيقي.

## الملفات والإعادة

[كل الملفات وSHA-256](evidence/published-reads-2026-10-12/manifest.json). المصدر الرئيسي:
- `server/competitions/local-candidate/published-reads.mjs` ومسارات القراءة في `authenticated-http.mjs`.
- `src/features/competitions/CompetitionReadSession.jsx` و`read-api.js` وshared leaderboard/model.
- `tests/competitions/published-read-fixture.mjs` و`published-read-browser.mjs` و`published-read-preview/` و`published-model.test.mjs`.

لتشغيل التكامل، استخدم نفس متغيرات runtime الموثقة في full Auth checkpoint: `COMPETITION_PG_BIN` و`COMPETITION_PLAYWRIGHT` و`COMPETITION_BROWSER`، ثم `node tests/competitions/published-read-browser.mjs`. الـharness لا يقبل database URL بعيدًا.

الـbase: `3361e2a5c4ac987a43248d618e70fa23f007990c`.
الـcheckpoint النهائي محدد بالـlocal tag `codex/competition-published-reads-local-20261012`، ويمكن استخراج الـcommit بـ`git rev-parse codex/competition-published-reads-local-20261012`.

مصادر تصميم snapshot والجلسات: [PostgreSQL isolation](https://www.postgresql.org/docs/17/transaction-iso.html)، [Supabase sessions](https://supabase.com/docs/guides/auth/sessions). راجعنا [Supabase changelog](https://supabase.com/changelog) قبل التنفيذ؛ الصور والأدلة أعلاه تخص الإصدارات المحلية المثبتة.
