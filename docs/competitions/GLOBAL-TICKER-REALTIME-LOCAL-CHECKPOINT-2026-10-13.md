# FAMO — GLOBAL TICKER / REALTIME LOCAL CHECKPOINT

الحالة: **مصدر السيرفر جاهز كـLOCAL Security candidate، واختبارات منع وصول غير المقبولين نجحت على Realtime فعلي.**

`GLOBAL TICKER SERVER SOURCE = LOCAL VERIFIED CANDIDATE`

`ROOM GIFT REALTIME = LOCAL ADMISSION / SESSION ENFORCEMENT VERIFIED`

`PRODUCTION ADAPTER = DISABLED`

العمل على `codex/weekly-gift-continuation`، انطلاقًا من `4f6aa1aa0417dac82c7fde7eff05bd9d78b560a8`. نقطة التسليم: `codex/global-gift-realtime-local-20261013`. الـcommit الذي يشير إليه هذا الـtag هو مرجع هذا التقرير. لا Cloud mutation أو deployment أو بيانات حقيقية.

تعديلات Security اتوضحت قبل التنفيذ في [إشعار التغيير](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/GLOBAL-TICKER-SECURITY-CHANGE-NOTICE-2026-10-13.md). الـSQL موجود خارج `supabase/migrations` في [الـcandidate](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/server/security/local-candidate/20261013013924_approved_gift_activity_local_candidate.sql)، مع [installer يفشل عند اختلاف عقد Gift السابق](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/server/security/local-candidate/install-approved-gift-activity.mjs).

- المصدر يربط الحدث بإيصال `sent_gifts` الحقيقي، ويتحقق من تطابق المرسل والمستقبل والهدية. الالتقاط داخل معاملة Gift نفسها؛ لا يظهر حدث عند rollback، ولا يُنشأ حدث جديد عند replay لنفس الطلب.
- الأهلية تعتمد على وحدة Gift المسجلة على السيرفر: قيمة لا تقل عن 5000 حسب large/global الحالي، و`show_in_global_ticker`، ومصدر عام نشط؛ غرفة الصوت يجب أن تكون غير مقفولة. كل وحدة تسوية لها حدث مستقل. لا استيراد تاريخي، ولا احتساب من payload أو quantity يرسله عميل إلى Realtime.
- إشعار Global في Realtime يحتوي فقط على `id` و`recorded_at`. قراءة التفاصيل تعيد فحص الجلسة والحظر وحالة الحساب والغرفة/البث والكتالوج. الأسماء تستخدم `famo_identity.can_disclose` الحالي. الصور `null` إلى أن يوجد قارئ صور خاص بسياق Global؛ لا تمرير لروابط الصور القديمة.
- قفل المصدر بعد الحدث يمنع قراءته. فتح غرفة كانت مقفولة وقت الهدية لا يحوّل هديتها إلى حدث Global.
- `recorded_at` وقت حداثة العرض، **ليس settled_at أو أساس ترتيب المسابقة**. نافذة العرض 15 ثانية، والمصالحة بعد انقطاع الاتصال تقرأ آخر 20 حدثًا مؤهلًا خلال النافذة. الـticker عرض مؤقت، وليس سجل تسوية مضمون التسليم.

Realtime المحلي يستخدم Postgres Changes وRLS عند تسليم السجل. أُضيف فحص الجلسة الفعلية إلى سياسة قراءة أحداث هدايا الغرف، مع إبقاء شرط القبول السابق. الـpublication المحلي يرسل INSERT فقط لتجنب تسريب DELETE الذي لا يخضع لنفس فحص الصف. إعداد tenant المحلي يسمح بقنوات خاصة فقط، وسياسة `realtime.messages` تسمح بالاستماع إلى قناة CDC المحددة دون INSERT للعملاء. نجح رفض محاولة تجاوز ذلك بموضوع عام أو موضوع غرفة قديم أو إرسال HTTP مباشر.

ده لا يعني أن كل أحداث الغرف الأخرى نُقلت إلى السيرفر. **Legacy Broadcast مقفول في بيئة الاختبار**؛ بقية أحداث الألعاب/الميكروفون/الإدارة تحتاج adapters معتمدة قبل اعتماد هذا الإعداد على التطبيق كله. لم نغيّر إعداد Realtime على Cloud، ولم نفعّل هذا المسار في التطبيق المنشور. تعطيل القنوات العامة في Production يحتاج خطة انتقال للوظائف الأخرى وموافقة منفصلة.

الواجهة المحلية تستخدم [adapter القراءة](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/src/lib/createApprovedGiftActivityAdapter.js) وhook التطبيق و`GiftActivityBanner` الموجودين. الحساب أو الجلسة الجديدة تلغي الردود القديمة وتمسح عرض Global. تجديد التوكن لا يكرر الحدث. الوضع الافتراضي يبقى unavailable، والتفعيل متاح فقط من مدخل تطوير loopback مستقل.

| التحقق | النتيجة |
|---|---|
| GoTrue + PostgREST + Realtime حقيقيون، وقاعدة جديدة صناعية | 17/17، وتشمل فحص advisors |
| حالات UI لتبديل الحساب، الرد المتأخر، logout، refresh، dedupe | 6/6 |
| حفظ العقود ومقارنة المصدر والأدلة | 6/6 |
| متصفح Edge: وصول إطار `postgres_changes` فعلي | نجح |
| عرض 320 / 390 / 1280 | لا overflow، لا page errors أو طلبات خارجية |
| Vite/PWA build | نجح؛ 3225 modules |
| دوال public/famo_private الموجودة | 668 محفوظة بالتعريف والـACL والمالك والإعدادات |

الاختبارات تشمل: غير المقبول مقابل المقبول في غرفة مقفولة، سحب القبول والحظر أثناء اتصال مفتوح، rollback وفشل دفعة Gift، retry، تزوير JWT وBroadcast عبر WebSocket وHTTP، التوكن القديم بعد logout، reconnect، إعداد حذف الحساب، الخصوصية والكتالوج، وطلبات Gift الفعلية للبث العام والخاص. اختبار حذف الحساب يغيّر `auth.users.deleted_at` في fixture صناعي؛ ليس اختبار حذف حساب Production. بيانات البث وحضوره صناعية، ولا يوجد اختبار SFU أو إرسال مدفوع حقيقي.

التركيب المختبَر هو أرشيف A11 الكامل + إصلاحات الـviews السابقة + مصدر الهوية المقبول + candidate النشاط وموفّر Realtime. ليس إعادة اختبار كاملة لخدمة Storage أو Quality Wizard؛ ملفاتها وعقودها لم تتغير. المصدر يستدعي قارئ الخصوصية الحالي دون نسخ تعريفاته.

فحص advisors: **11 ERROR / 590 WARN**. الـ11 ERROR مطابقة للنقطة السابقة. فرق الـ30 WARN عن تركيب 11/560 هو تكرار سياسات قديمة للـrole المقبول `famo_identity_host` المضاف لهذه التركيبة؛ لم نحذف أو نخفي تنبيهات. لا تنبيه يشير إلى كائنات candidate الجديدة. هذه ليست شهادة إغلاق لكل مشكلات Security القديمة.

[نتائج التكامل](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/results.json) · [دليل المتصفح](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/browser.json) · [فروق advisors](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/advisor-delta.json) · [الملفات وSHA-256 والتحقق](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/validation.json)

![Global ticker — 390px، بيانات صناعية](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/screenshots/global-ticker-390.png)

[صورة 320](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/screenshots/global-ticker-320.png) · [صورة 1280](C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app/docs/competitions/evidence/approved-gift-realtime-2026-10-13/screenshots/global-ticker-1280.png)

موفّرات الاختبار مثبتة بالـdigest: Realtime v2.134.10، PostgreSQL 17.6.1.136 مع wal2json، GoTrue v2.197.0، PostgREST v13.0.7. مفاتيح المستخدمين صدرت من GoTrue؛ مفتاح tenant المجهول محلي فقط، دون service-role token للعملاء. أُزيلت حاويات الاختبار الخاصة بالمهمة بعد الفحص. الحاوية القائمة `famo-studio-receipts-local` لم تُمس.

تشغيل الأدلة: `node tests/competitions/approved-gift-realtime.mjs`، `node tests/competitions/approved-gift-adapter.mjs`، `node tests/competitions/approved-gift-validation.mjs`. يحتاج اختبار المتصفح `COMPETITION_PLAYWRIGHT` و`COMPETITION_BROWSER` الموجودين محليًا. الـfixture لا يقبل DB URL خارجيًا.

الخطوة التالية قبل التفعيل الأوسع: نقل أحداث الغرف المتبقية من Broadcast العميل إلى مصادر سيرفر محددة، ثم اختبار صفحة الغرفة كاملة على هذا الإعداد. صور Global الخاصة، اختبار الأحمال/الاحتفاظ، وطرح Cloud تظل خطوات منفصلة. عقود المسابقة وVIP محفوظة:

`VIP COMPETITION REWARD CONTRACT = CLOSED`

`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`

`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`

مرجع قرار النقل: [Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization) يوضح تخزين صلاحيات Broadcast أثناء الاتصال؛ [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) يشرح فحص قراءة الصف وحدود DELETE. إثبات هذا checkpoint هو الاختبارات المحلية المرفقة.
