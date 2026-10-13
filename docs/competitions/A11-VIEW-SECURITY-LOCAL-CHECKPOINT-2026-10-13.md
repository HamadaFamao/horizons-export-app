# FAMO — A11 VIEW DISCLOSURE — LOCAL CHECKPOINT
2026-10-13. إصلاح محلي فوق checkpoint `2e38d4261045e9d729d3559536a7b5dce5e24fb6`. لا Cloud access أو Production mutation أو نقل بيانات حقيقية أو deploy أو push.

## النتيجة
راجعنا **كل 27 ERROR: عدد 26 view، مع إنذار إضافي على v_users_admin**. أثبتنا التسريبات قبل الإصلاح باستخدام PostgreSQL + GoTrue + PostgREST فعليين بحسابات وبيانات صناعية.

**27 ERROR / 620 WARN → 11 ERROR / 620 WARN** على نفس تركيب A11 + الهوية والصور الخاصة.
16 إنذار owner-context اختفت بتحويل views إلى security_invoker. خمس views أخرى تم تقييدها مع الاحتفاظ بصلاحية المالك للحاجة الوظيفية. لم نخْفِ أي إنذار؛ الـ11 المتبقية تخص 10 views لها أسباب ومجال تحقق موثّقان في ledger، وليست شهادة أمان شاملة.

**47/47 PASS**: 15 صلاحيات views + 6 فحوص إغلاق Global transport وحفظ استدعاءات الهدايا + 12 صلاحيات A11/private media + 14 متصفح Quality Wizard.
الـbuild نجح، 3224 modules؛ JS الرئيسي `index-36cf56b1.js`.
الأرقام النهائية وSHA-256 في [validation.json](evidence/view-security-2026-10-13/validation.json).

## قرار Product المسجل
**سجل هدايا الغرفة وترتيبها للمقبولين في الدخول فقط. الـGlobal ticker يعرض أحداثًا عامة معتمدة فقط.**

القبول يستخدم room_admission_access / voice_room_admitted الموجودين بالفعل، بما فيه صلاحية الغرفة والحظر وadmitted_at والمغادرة. صلاحية Staff وحدها ليست قبول دخول.
المقصود هنا سجل وترتيب الغرف؛ قواعد نقاط المسابقة وsettled_at والاقتصاد لم تتغير.

## الإصلاحات في Security
وُضحت قبل تنفيذها في المحادثة. SQL candidate خارج supabase/migrations، والـinstaller يقبل فقط قاعدة الاختبار المحلية 127.0.0.1 / competition_test ويفحص الـpredecessor. العملية transaction واحدة؛ اختبار drift أثبت عدم التطبيق الجزئي.

| المسار | التسريب/المشكلة المثبتة | الإصلاح والتحقق |
|---|---|---|
| live_room_gift_events + v_live_room_gift_events_full + 4 Sender/Receiver rankings | الزائر والعضو غير المقبول يقرأان أحداث المقفولة والمخفية والمؤرشفة عبر owner-context views؛ سياسات authenticated=true تفتح الجدول | سياسة SELECT restrictive تستخدم القبول الحالي؛ إلغاء SELECT للزائر على الجدول، وviews invoker/authenticated read-only. اختُبر الخروج والحظر والتوكن القديم وrefresh وإعادة القبول والأرشفة. الهدايا الأربع بقيت محفوظة. |
| v_live_rooms_rank_1h / rank_24h / v_rooms_by_gift_activity_24h / v_live_room_mic_seat_earnings | aggregates تكشف نشاط غرف لم يقبل دخول القارئ إليها | invoker مع قيد قبول صريح حتى على صفوف room/seat التي لا أحداث لها؛ المحافظة على القيم الأصلية للمقبول. |
| v_live_room_participants / v_live_room_mic_requests | تجاوز RLS وعرض أعضاء/طلبات/notes الغرف المخفية والمؤرشفة للزائر والعادي | invoker، authenticated read-only، وidentity من v_user_profile_public. احتفظنا بسياسة roster/mic الحالية؛ لم نخلطها بقرار Gift admission. |
| v_active_recharge_agents_dropdown | contact_info متاح للزائر والعادي | invoker يطبق RLS الخاص بمالك الوكيل. دليل RPC القائم الخالي من contact_info ما زال يعمل. |
| v_agencies_with_members_count | ban_reason وبيانات الإدارة متاحة للجميع | auth + Staff الحالي أو صاحب العائلة، security_barrier/read-only؛ العدد الصحيح للأعضاء محفوظ. |
| v_agency_chat_map | خريطة الشات متاحة للجميع، والربط بمالك العائلة يمكن أن يضيف عائلة تاريخية لنفس المالك | chat_role الحالي يقيّد الوصول؛ الربط بالـagency_id الفعلي للشات. اختبار active/banned Families لنفس المالك، ومغادرة/عودة العضو. الاحتفاظ بصلاحية المالك يمنع دورة RLS مع agency_chats. |
| v_user_agency | شارة عضوية عائلة محظورة/غير نشطة ظاهرة | شارة العائلة العامة المقصودة محفوظة، مع اشتراط active/unbanned وQuality visibility لصاحبها. |
| v_active_vip | بديل يعرض VIP لبروفايل يحجبه Quality عن القارئ | invoker فوق المصدر العام المعتمد؛ لا تغيير entitlement أو grant. |
| v_posts_with_stats / v_live_room_messages | profile joins الخام تتجاوز Quality لاسم/صورة صاحب الحدث | join بالمصدر العام المعتمد. بوابات خصوصية Posts والحظر وقبول رسائل الغرفة باقية؛ الاسم والصورة المحجوبان لا يظهران من المسار البديل. |
| v_gift_catalog / v_active_gift_catalog / vw_discover | صلاحية المالك غير لازمة لهذه القراءات | invoker مع الحفاظ على النتائج العامة وQuality وgrants أعمدة profiles. |

كل views المعدلة read-only للعملاء. الـinstaller أثبت بقاء **668 دالة** بكامل أجسامها وACL/config/owners، **3114 عمودًا** وتعريفها وcolumn grants، **كل triggers والسياسات السابقة**، و**11 view أخرى** دون تعديل. التغيير الوحيد بالسياسات هو إضافة قيد قراءة Gift؛ لا تعديل settlement أو VIP أو Staff capability أو Auth أو private Storage.
تركيب private Quality اللاحق يبقي فقط تغيير quality_complete المقبول في checkpoint السابق.

## الـ11 ERROR المتبقية
- v_users_admin: إنذاران static؛ حاجز require_user_management_access وsecurity_barrier موجودان. اختبار يمنع الزائر والعادي وStaff بلا capability، ويسمح بالمخوّل ثم يمنعه بعد السحب وrefresh. A11 regression يتضمن الحظر.
- v_user_profile_with_wallet: auth.uid/self + Quality؛ owner context مطلوب للحقول الذاتية الخاصة واعتماديات السياسات. لا قراءة حساب آخر.
- v_user_profile_public: projection العام المعتمد وderived badges وQuality، بلا private object keys.
- v_staff_users: حواجز checkpoint السابق باقية؛ لم ننشئ authority جديدة.
- v_profiles_discover: عقد Discover القائم وQuality/is_blocked باقٍ، والحالات المختبرة موثقة.
- v_user_agency، v_agencies_with_members_count، v_agency_chat_map، v_posts_with_stats، v_live_room_messages: حواجز محلية محسنة مع owner context مقصود كما في الجدول.

[triage.json](evidence/view-security-2026-10-13/triage.json) يسجل كل finding أصلي وقراره ونتيجة كل actor وما إذا ظل ظاهرًا، بدون suppression.

## Global ticker: إغلاق المسار غير المعتمد
الكود القديم نشر أسماء وصور وهدايا/إعلانات ألعاب على global_large_gifts من العميل، واستقبل payloads دون اعتماد سيرفر.
أُزيل الاشتراك والنشر من Voice Room وBroadcast وuseRoomGiftActivity محليًا. العرض داخل الغرفة واستدعاءات Gift/Bag/wallet والاقتصاد بقيت مطابقة بفحص AST.

المصدر البديل **approvedGlobalGiftActivity.status = unavailable**، read-only وبلا publish أو fallback إلى Broadcast.
**لم ننفذ مصدر Global معتمدًا ولم نضف سياسة Realtime مصطنعة.** الأثر الوظيفي المقصود محليًا: لا إعلانات هدايا أو ألعاب عابرة للغرف عبر المسار القديم؛ البانرات المحلية باقية.

إكمال الـGlobal يحتاج عقد Security لمصدر السيرفر العام: provenance من أحداث موثوقة، قواعد أهلية الغرفة العامة، اعتماد الهوية المعروضة وسحبها، ومنع نشر العميل على قناة البيانات المعتمدة. تعديل الواجهة لا يسحب صلاحيات العملاء القدامى ولا يغلق قناة Realtime القديمة عندهم. هذا gate صريح قبل أي rollout، وليس ادعاء بإصلاح transport على Production.

## حدود وملاحظات أخرى
- WARN الـ620 لم تُخفَ أو تُحل في هذه الجولة. بدون أدوار private-media يعرض الفحص 560 WARN؛ فرق تركيب roles معروف، فلا نقارن العددين كتحسن.
- سياسة mic requests القائمة تسمح للمستخدم المسجل بقراءة requests/notes في الغرفة العامة النشطة، ومنها locked. هذه دلالة مستقلة عن قرار سجل وترتيب Gift؛ تضييق الـnotes أكثر يحتاج قرار عرض مستقل.
- direct SELECT على agency_chats يفشل أصلًا بـ42501 بسبب سياسة قديمة تقرأ أعمدة referral خاصة من profiles. اختُبر نفس الرفض قبل/بعد؛ لم نوسع column grants لإخفاء المشكلة. خريطة الشات المقيدة تعمل. إصلاح سياسة الـlegacy المباشرة متابعة مستقلة.
- public-profile/Discover القديم ما زال يعمل بعقده الحالي؛ فحص views ليس نقلًا لعقد private-avatar إلى كل أسطح التطبيق ولا تدقيقًا شاملًا للحذف وخصوصية الاكتشاف.
- قناة الغرفة الداخلية lr_<roomId> ما زال مصدرها يستخدم Broadcast بدون private:true. صلاحيات خدمة Realtime الفعلية لم تُختبر هنا؛ RLS الخاص بـData API ليس إثباتًا لعزل قناة Broadcast. هذا gate مستقل قبل اعتماد خصوصية الغرف عبر كل transports؛ لم نغيّر قناة الصوت/الرسائل أو ندّعِ ثبوت تسريب حي عليها.
- لم نرسل هدايا مدفوعة ولم ننفذ Competition settlement. لا دليل على جهاز فعلي أو Realtime delivery؛ الأدلة: source، SQL/Data API محلي، ومتصفح Edge آلي محلي.
- عقد VIP مغلق؛ grant adapter لم يُنفّذ. لا تغيير cutoff أو Foundation/Competition UI. Rooms Lobby crop يبقى final polish item.

## الأدلة وإعادة التشغيل
- [Baseline قبل الإصلاح](evidence/view-security-2026-10-13/baseline-probe.json)، [بعده](evidence/view-security-2026-10-13/after-probe.json)، [15 اختبار صلاحيات](evidence/view-security-2026-10-13/results.json).
- [حفظ الاقتصاد وإغلاق النقل غير المعتمد](evidence/view-security-2026-10-13/global-transport.json).
- [A11/private media — 12 اختبارًا](evidence/view-security-2026-10-13/a11/permissions.json).
- [Wizard — 14 اختبارًا](evidence/view-security-2026-10-13/wizard/results.json)، [الفحص النهائي](evidence/view-security-2026-10-13/wizard/local-advisors.json).
- [320px](evidence/view-security-2026-10-13/wizard/screenshots/wizard-320.png)، [390px](evidence/view-security-2026-10-13/wizard/screenshots/wizard-390.png)، [1280px](evidence/view-security-2026-10-13/wizard/screenshots/wizard-1280.png)، [Arabic RTL 390px](evidence/view-security-2026-10-13/wizard/screenshots/wizard-ar-390.png). لا overflow ولا JS errors ولا external browser requests.

بعد إعداد أدوات PostgreSQL وPlaywright وEdge المحلية كما في checkpoint السابق:
```powershell
node tests/competitions/view-security-permissions.mjs
node tests/competitions/global-gift-quarantine.mjs
$env:COMPETITION_A11_FULL='true'
$env:COMPETITION_A11_ADVISOR_FIXES='true'
$env:COMPETITION_VIEW_DISCLOSURE_FIXES='true'
node tests/competitions/a11-quality-permissions.mjs
node tests/competitions/quality-wizard-browser.mjs
node tests/competitions/view-security-triage.mjs
node node_modules/vite/bin/vite.js build
```

## الملفات والنسخة
Worktree: C:/Users/Yousef/.codex/worktrees/weekly-gift-continuation/horizons-export-app
Branch: codex/weekly-gift-continuation
Tag: codex/competition-view-security-local-20261013

الـSQL والـinstaller وscope: server/security/local-candidate/20261013005947_view_disclosure_local_candidate.sql، install-view-disclosure.mjs، view-disclosure-scope.json.
الواجهة: LiveRoomPage.jsx، LiveActivityBar.jsx، useRoomGiftActivity.js، approvedGlobalGiftActivity.js.
الاختبارات: view-security-{fixture,probe,permissions,triage}.mjs، global-gift-quarantine.mjs، وتفعيل candidate صريح في full-auth-fixture / a11-quality-permissions / quality-wizard-browser.
القائمة الدقيقة وhashes في validation.json. Tag يشير إلى commit الذي يضم هذا التقرير والأدلة. لا deployable migration أُضيفت.

مرجع سبب استخدام invoker بحذر: [PostgreSQL CREATE VIEW](https://www.postgresql.org/docs/current/sql-createview.html)، [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security). invoker يطبق grants وRLS للمستدعي؛ owner context ليس وحده إثبات تسريب، ولا يجوز توسيع grants خاصة لمجرد جعله يعمل.
