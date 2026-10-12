# FAMO WEEKLY GIFT CHAMPIONSHIP — UI / ADMIN LOCAL CHECKPOINT
Date: 2026-10-12

**واجهة المستخدم وAdmin بقت تدعم العقد المحلي gift_acceptance_v1، وتفصل الترتيب النهائي عن صرف الجوائز.** هذه خطوة UI وربط عقد القراءة؛ الـadapter الحقيقي للتطبيق ما زال unavailable.

## النتيجة

- صفحة البطولة وAdmin يشتركان في الترتيب النهائي عند final=true وclosed_at صحيح، حتى لو الحالة settlement_pending. يظهر بوضوح أن الجوائز لم تُصرف وأن Winner يعني المركز فقط.
- حالة الدورة وعدّاد النهاية لا يعلنان أن النتائج مؤقتة إذا كانت بالفعل مجمّدة؛ حالة الترتيب التفصيلية تأتي من قراءة leaderboard.
- القواعد تعرض تفسير العقد الخاص بالدورة. v1 يوضح أن القبول قبل النهاية يُحتسب إذا نجحت المعاملة، حتى لو اكتمل حفظها بعد النهاية؛ والإغلاق ينتظر عمليات دخلت القبول. الدورات القديمة بدون version تحتفظ بقواعد settled_at التاريخية.
- رفض نسخة عقد غير متطابقة أو غير معروفة، اختلاف Sender/Receiver أو حالة الدورة، وبيانات إغلاق غير متسقة. فشل التحديث يحتفظ بآخر قراءة سليمة مع تحذير صريح؛ تغيير التبويب لا يعرض بيانات التبويب السابق.
- Top 50 يظل منفصلًا عن 10 مراكز Sender و3 مراكز Receiver في العينات، مع own rank خارج Top 50. Receiver rewards لا تتطلب Coins.
- المسودة الجديدة ترث سياسة القراءة الخاصة بالمساحة لعرض القواعد فقط؛ لا يوجد محرر يختار عقد التسوية ولا صلاحية يمنحها حقل client.
- Home → Hub، الحالات Active/Upcoming/Finished، تحرير المسودة والـGift pool والـoverride وأنواع الجوائز الستة، وبانر Rooms ظلت سليمة في اختبارات regression.

## الدليل المحلي المنفذ

| الدليل | النتيجة |
| --- | --- |
| Node model tests | 21/21 |
| متصفح acceptance-v1 | 15/15؛ 9 فحوص layout |
| regression للواجهات السابقة | 14/14؛ 14 فحص layout |
| Admin state/async continuation | 12/12؛ 4 فحوص layout |
| ESLint | React/model/preview + الوحدات الجديدة: ناجح |
| Vite/PWA build | ناجح؛ 3215 modules؛ 48.08s |
| أخطاء runtime / طلبات خارجية في متصفح الاختبارات | 0 / 0 |

إجمالي **41 اختبار متصفح**، بعروض 320 / 390 / 1280، مع العربية RTL عند 320. هذه محاكاة viewport في Edge 155.0.4283.45 وليست أجهزة فعلية أو جلسات مستخدمين موثقة. فُحصت الصور بصريًا، بدون خروج أفقي في العناصر المختبرة.

- [نتائج v1](evidence/acceptance-ui-2026-10-12/browser-results.json)
- [Regression](evidence/acceptance-ui-2026-10-12/regression/browser-results.json)
- [Admin async](evidence/acceptance-ui-2026-10-12/continuation/browser-results.json)
- [اختبارات النموذج](evidence/acceptance-ui-2026-10-12/unit-output.txt)
- [Manifest وملفات التحقق](evidence/acceptance-ui-2026-10-12/manifest.json)

![User at 320](evidence/acceptance-ui-2026-10-12/screenshots/user-frozen-320.png)
![Arabic at 320](evidence/acceptance-ui-2026-10-12/screenshots/user-rtl-320.png)
![Admin at 1280](evidence/acceptance-ui-2026-10-12/screenshots/admin-frozen-1280.png)

## حدود الربط

المتصفح يستخدم بيانات صناعية مستقلة داخل tests فقط، ولم يُربط بقاعدة البيانات الخاصة بمرشح Gift/Security. نتيجة PostgreSQL والانقطاع/retry/cutoff من [checkpoint السابق](GIFT-ACCEPTANCE-V1-LOCAL-CHECKPOINT-2026-10-12.md) تظل دليلًا منفصلًا؛ لم تُعَد تلك الاختبارات ولم تتغير الدوال هنا.

لا تغيير schema أو Gift/Security أو Staff أو grants. لا publish/grant path، لا Cloud access خاص بالمشروع، لا Production ولا deploy ولا push. أسماء المشاركين والجوائز في الصور صناعية. بناء التطبيق لا يحتوي preview fixtures أو أدوات fault injection.

[عقد الـadapter المحدّث](ADAPTER-INTERFACE.md) يحدد إسقاط النسخة وحالة الإغلاق وهوية صاحب own-rank ومعالجة الخصوصية عند توصيل host مصادق عليه. بعد هذا العمل يبقى اعتماد التشغيل المستهدف لمرشح Gift، وربط Staff، وتنفيذ صرف الجوائز بوصل دائم ذري.

سُجل [نطاق Staff/Security المطلوب قبل تنفيذه](STAFF-AUTHORITY-LOCAL-INTEGRATION-SCOPE.md): الجداول/الـview ومحدّثا الصلاحيات وserver resolver ثم استهلاك الأعلام في Admin. لا ادعاء بتنفيذ أو اعتماد هذه السلطة.

VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM
WEEKLY GIFT CHAMPIONSHIP FOUNDATION = LOCAL CORE READY

## الملفات والنسخة

التغييرات التطبيقية محصورة في model.js وCompetitionViews.jsx وCompetitionLeaderboard.jsx وAdminCompetitions.jsx تحت src/features/competitions. بقية الملفات اختبارات/preview أو توثيق وأدلة. القائمة الدقيقة والـSHA-256 في manifest.

Branch: codex/weekly-gift-continuation
Parent: 52a0e50cf12ddf811619ed10063124aa617616b5
Local tag: codex/competition-acceptance-ui-local-20261012
Commit: the commit containing this report, resolved by the local tag.

للمعاينة المحلية: http://127.0.0.1:4178/championships/local-finished-week?contract=acceptance-v1
تعليمات إعادة الاختبار في tests/competitions/README.md. استُخدم Vite مباشرة لأن npm run build في هذه النسخة يعتمد على fallback غير متاح على Windows.
