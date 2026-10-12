# FAMO — Competition Staff Authority / LOCAL checkpoint
Date: 2026-10-12

**تم بناء مرشح محلي لصلاحيات المسابقة على مصادر Staff الأصلية، بدون توصيله بالتطبيق أو Production.** الإضافة تبدأ بالرفض، وتفصل عرض المسابقات وإدارتها ونشرها ومراجعة النتائج.

نجحت **26 حالة سلوكية / 27 من 27 Node test entries** في 20.239 ثانية. فحص ESLint ناجح.

## ما نُفذ

- إضافة أربعة حقول لكل من staff_user_permissions وadmin_role_permissions في قاعدة الاختبار فقط:
  can_view_competitions / can_manage_competitions / can_publish_competitions / can_review_competition_results.
- الـoverride الفردي nullable: true يسمح، false يرفض حتى لو الدور يسمح، وnull يرجع إلى الدور. إعدادات الدور الجديدة false افتراضيًا. لا صلاحية مسابقة تلقائية لأي Staff أو Admin.
- famo_private.competition_permissions() يقرأ صلاحيات صاحب auth.uid() فقط. لا actor أو role قادم من payload.
- famo_private.require_competition_permission(text) يرفض الأسماء المجهولة، غياب الهوية، الحساب المحظور، أو عدم وجود الصلاحية المطلوبة. إزالة دور Staff تُبطل overrides المتبقية لحساب لم يعد مؤهلًا.
- famo_private.set_competition_staff_overrides(uuid,jsonb) يستخدم public.is_admin(auth.uid())، أي سلطة محدّث Staff الحالي، مع فحص أهلية وحظر الحساب. يكتب حقول المسابقة فقط ويحدّث updated_by وupdated_at. الحقول المحذوفة من الطلب تبقى كما هي؛ null يلغي override. تغيير الصف وبيانات التدقيق ذريان.
- famo_private.competition_actor_is_eligible() helper داخلي بلا EXECUTE للعميل.
- كل الدوال الجديدة لها owner=postgres وsearch_path فارغ. EXECUTE متاح لـauthenticated للدوال الثلاث المحروسة فقط؛ لا PUBLIC/anon/service_role. لا endpoint في public ولا اختيار mock داخل التطبيق.

أسماء الـcapabilities وتنفيذها هنا مرشح LOCAL. توافر can_publish_competitions لا ينشئ Publish API، وcan_review_competition_results لا يسمح بالتجميد أو صرف الجوائز.

## لماذا لم نغيّر دوال Staff القديمة؟

التعريفان القديمان يكتبان قوائم حقول صريحة، ولذلك يحافظان على حقول المسابقة الجديدة دون تعديلهما. جرى إثبات ذلك بالتنفيذ. الاستدعاء ذي 16 boolean نجح قبل الإضافة وبعدها؛ الاستدعاء ذي 7 boolean كان ويظل ملتبسًا بسبب الـoverloads وDEFAULTs (42725). لم نصلح هذا السلوك القديم ضمن المسابقة؛ المحدّث الجديد له اسم مستقل.

public.is_admin الحالي أوسع من require_user_management_access الأحدث. احتفظنا بسلطة تعديل Staff الفعلية نفسها، ولم نحول can_manage_users أو can_manage_staff إلى صلاحية إدارة overrides جديدة. أهلية Admin وحدها لا تمنح قدرات المسابقة.

## أدلة الاختبار

[النتائج](evidence/staff-authority-2026-10-12/results.json) و[خرج Node](evidence/staff-authority-2026-10-12/test-output.txt) يسجلان:

- الفصل بين القدرات الأربع، والرفض الافتراضي حتى للـAdmin.
- منع anonymous والهوية الغائبة وservice-role من تشغيل الحارس أو المحدّث الجديد.
- منع المستخدم العادي وuser_metadata المزوّرة وحقول actor_id/can_grant_rewards.
- أولوية override، العودة إلى الدور، سحب الصلاحية في الطلب التالي، وإزالة دور Staff.
- حظر profiles وauth.users وuser_bans؛ انتهاء الحظر يعيد الأهلية وفق الحالة الحالية.
- رفض المدخلات غير الصحيحة دون أثر جزئي، وحفظ الحقول غير المذكورة والصلاحيات القديمة.
- عدم قدرة العميل على الكتابة المباشرة في جداول الصلاحيات. محاولة تغيير staff_role ذاتيًا لم تؤثر في أي صف تحت RLS.
- rollback يعيد override وحقول التدقيق معًا؛ تحديثان متزامنان لحقول مختلفة يحتفظان بكليهما.
- رفض drift في التعريف أو ACL قبل الإضافة، ورفض إعادة التركيب.
- rollback للتركيب كله إذا منحت default privileges غير متوقعة حق تنفيذ دالة جديدة.

[تدقيق المصدر](evidence/staff-authority-2026-10-12/source-verification.json) يثبت أن تركيب Staff أبقى **299 دالة أصلية** دون تغيير، مع ACL/owner/config والـRLS والسياسات والـtriggers الأصلية. يحتوي أيضًا تعريفات وحقوق الدوال الجديدة الفعلية. حقول الجداول القديمة وقيودها وفهارسها محفوظة.

[اختبار التعايش](evidence/staff-authority-2026-10-12/coexistence.json): رُكّب مرشح Gift acceptance-v1 السابق بجانب Staff. أُرسلت Profile Gift صناعية بالدوال الحقيقية المحفوظة، ثم أُعيد نفس request key. بقي accepted_at الأصلي، وانخفض رصيد المرسل 10 Coins مرة واحدة، وسجّل Sender وReceiver نقطة واحدة لكل منهما. حارس Staff ظل فعالًا، وطلب التجميد المباشر من العميل رُفض. هذه ليست إعادة لاختبارات الانقطاع/cutoff الكاملة؛ دليلها يبقى في checkpoint Gift السابق.

## حدود البيئة والبوابات الباقية

هذه قاعدة PostgreSQL مؤقتة على 127.0.0.1 باسم competition_test، وليست Supabase/Production. التثبيت يرفض المضيف أو المستخدم المختلفين، ويقارن fingerprint محفوظًا قبل التعديل. لم تُنشأ migration ولم تُستعمل مفاتيح أو بيانات حسابات حقيقية.

أُعيدت دوال Staff من تعريفات وACL المحفوظة في 6 أكتوبر. fixture Gift كانت تفتقد مفاتيح staff_user_permissions(user_id) وadmin_role_permissions(role)، فأُعيدت من fixture Staff الأصلية قبل الاختبار. ذلك استكمال للبنية المحلية المحفوظة، وليس إثباتًا لحالة قاعدة حية اليوم. أول تشغيل كشف هذا النقص؛ لم نغيّر شرط ON CONFLICT أو نستبدل السلطة بدالة allow-all لتجاوز الاختبار.

لم نغيّر v_staff_users: تعريفه محفوظ لكن بيانات ACL/owner الكاملة اللازمة لمطابقة الهدف غير موجودة في هذه الحزمة. الربط معه ومع AdminPermissionsContext وStaff editor والـhost الموثق ما زال بوابة مستقلة. إعدادات الأدوار تُزرع صناعيًا في الاختبارات؛ لا يوجد Role policy editor جديد.

هوية الاختبار تُمرر في GUC محلي كما يفعل harness SQL السابق، مع SET LOCAL ROLE authenticated. لم نختبر توقيع JWT أو مزوّد Auth أو HTTP/PostgREST أو جلسات متصفح حقيقية. لم تُزَوَّر service-role authority لتنفيذ العملية. الحارس نفسه والدوال التابعة حقيقية داخل القاعدة المحلية.

لا تغييرات UI أو صور جديدة؛ الواجهة الحالية ما زالت تستخدم unavailableCompetitionAdapter. لا منح VIP/Coins حقيقي، لا نشر أو تسوية جوائز، لا Cloud project access، لا deploy ولا push. لم تُشغّل Supabase advisors على مشروع بعيد؛ التحقق هنا من كتالوج PostgreSQL والاختبارات المحلية فقط.

COMPETITION STAFF AUTHORITY = LOCAL CANDIDATE VERIFIED
STAFF HOST / ADMIN INTEGRATION = NOT CONNECTED
VIP COMPETITION REWARD CONTRACT = CLOSED
VIP GRANT ADAPTER = NOT IMPLEMENTED YET
ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM

## النسخة وإعادة التشغيل

- server/competitions/local-candidate/staff-authority.sql
- server/competitions/local-candidate/install-staff-authority.mjs
- tests/competitions/staff-authority-baseline.mjs
- tests/competitions/staff-authority-predecessors.json
- tests/competitions/staff-authority.test.mjs

شغّل node --test tests/competitions/staff-authority.test.mjs بعد ضبط COMPETITION_PG_BIN إلى PostgreSQL 17 المحلي. كل تشغيل ينشئ cluster مستقلًا ويحذفه بعد الإيقاف. لا يقبل DATABASE_URL.

Branch: codex/weekly-gift-continuation
Parent: 90eb822a8178c78d46d0febce213c7755d320df8
Local tag: codex/competition-staff-authority-local-20261012
Commit: commit containing this report, resolved by that tag.
Exact files and SHA-256: [manifest](evidence/staff-authority-2026-10-12/manifest.json).

الخطوة التالية هي ربط الحارس بالـrepository داخل معاملة الأمر نفسها، ثم استكمال إسقاط الصلاحيات في Admin بعد مطابقة metadata الـview. يظل صرف الجوائز وتفعيل Production خارج هذه المرحلة.

مرجع تنفيذ الصلاحيات الجديدة ومراجعة EXECUTE/search_path: [Supabase Database Functions](https://supabase.com/docs/guides/database/functions).
