# FAMO — A11 / QUALITY WIZARD / PRIVATE MEDIA — ADVISOR LOCAL CHECKPOINT
2026-10-13. محلي فقط، metadata مؤرشفة وحسابات وصور صناعية. لا Cloud project access أو Production أو deployment أو push.

## النتيجة
تم تصنيف **كل 654 finding** من checkpoint السابق، مع إصلاح ما يؤثر في مسار A11/هوية Staff/البروفايل محليًا، ثم إعادة اختبار Quality Wizard والصور الخاصة فوق الإصلاح.

**37/37 PASS = 11 اختبار advisor/authority + 12 صلاحيات A11/private media + 14 متصفح.**

الفحص النهائي على نفس تركيب A11 الكامل مع أدوار الهوية والصور:
**28 ERROR / 626 WARN → 27 ERROR / 620 WARN.**
7 findings اختفت؛ لا findings جديدة. إغلاق قراءة v_staff_users غير المصرّح بها لا يزيل إنذار owner-context الثابت، لذلك انخفاض العدد وحده لا يقيس الإصلاح كله.

هذه مراجعة أثر محددة وإصلاحات محلية، وليست إغلاقًا لجميع ملاحظات التطبيق أو اعتماد Production A11.

## التعديلات في Security
وُضحت قبل التنفيذ في المحادثة. جميعها في candidate خارج supabase/migrations، يطبقه installer مقيد بـ127.0.0.1 وcompetition_test بعد فحص predecessor.

1. **v_staff_users:** النسخة السابقة أعادت أدوار وpermissions ثلاث حسابات Staff صناعية إلى anon وإلى مستخدم عادي عبر PostgREST. ألغينا وصول anon وكل كتابة client، وأبقينا SELECT للمستخدم الموثق بشرط صفه الخاص أو is_staff_member() الموجود بالفعل في سياسة قراءة staff_user_permissions. أضفنا security_barrier؛ لا role model أو capability جديد. Staff الحالي يستطيع قراءة الدليل وصلاحياته، والمستخدم العادي يرى صفوفًا صفرية. سحب staff_role يسري بالتوكن القديم وبعد refresh.
2. **counters / next_profile_id():** أثبت الاختبار كتابة anon وتعديل المستخدم العادي واستدعاء RPC قبل الإصلاح. أُغلق المسار القديم بإلغاء grants/execute للعملاء وتفعيل RLS بلا سياسة client تسمح بالمرور. profile_id الحالي مصدره profile_id_seq، ولم يتغير؛ signup الفعلي وتخصيص ID والـreferral/search triggers استمروا.
3. **search_path:** ثُبّت إلى pg_catalog, public, pg_temp في auto_generate_agent_code_on_update، block_referred_by_changes، give_referral_rewards، profiles_tsv_update، set_referral_code، is_staff_member. فحص CREATE على public يمنع التركيب إن كان متاحًا للعميل. احتُفظ بالـbodies وowners وACLs وSECURITY DEFINER status. اختبار SQL صناعي أثبت أن جدول profiles مؤقتًا كان يضلل is_staff_member قبل الإصلاح وأصبح مرفوضًا بعده. هذا اختبار lookup داخل اتصال SQL؛ ليس ادعاء وجود SQL execution عام من Data API.
4. الـinstaller يفشل عند predecessor drift قبل أي تعديل جزئي. اختُبر بتغيير config لدالة، ثم التأكد أن counters لم يتغير عند الرفض. التنفيذ transaction واحدة.

لا تغيير في grants أعمدة profiles أو policies أو triggers أو Source archive. 31 view أخرى بقيت كما هي. قبل تركيب private Quality: أجسام 668 دالة محفوظة، و661 دالة بلا أي تعديل، و6 تغير config فقط، وواحدة تغير execute فقط. بعد التركيب تظل quality_complete هي تغيير الجسم المقبول سابقًا؛ لا تغيير جديد لمنطق reward/referral أو Gift/VIP.

## تصنيف الملاحظات الأصلية

| القاعدة | العدد الأصلي | القرار |
|---|---:|---|
| auth_users_exposed | 1 ERROR | v_users_admin لديه require_user_management_access؛ اختُبر السماح والرفض والحظر وسحب capability. الإنذار باقٍ. |
| security_definer_view | 26 ERROR | v_staff_users مقيد الآن؛ قارئ A11 الذاتي وAdmin اختُبرا، public profile راجعنا عقده من المصدر؛ 22 view أخرى متابعة خصائص منفصلة. |
| rls_disabled_in_public | 1 ERROR | counters أُغلق محليًا؛ الإنذار اختفى. |
| function_search_path_mutable | 94 WARN | 6 أُصلحت؛ next_profile_id أُغلق أمام العملاء مع بقاء تحذيره؛ 87 دالة خارج المسار المختبر تحتاج مراجعة منفصلة. |
| rls_policy_always_true | 17 WARN | profiles Staff WITH CHECK true مقترن بـUSING مقيد وcolumn grants وguards؛ اختُبرت الكتابة المسموحة والمرفوضة. 16 سياسة أخرى بقيت للمراجعة. |
| auth_rls_initplan | 202 WARN | تحسين أداء مؤجل، لا تغيير دلالات سياسات معتمدة لمجرد العدد. |
| multiple_permissive_policies | 305 WARN | تحسين أداء/تكرار حسب الأدوار؛ وجود finding لا يمنح role صلاحية جدول. لا دمج سياسات بلا تدقيق خصائصها. |
| duplicate_index | 7 WARN | إزالة indexes تحتاج فحص workload/constraints؛ خارج إصلاح هذا الدمج. |
| extension_in_public | 1 WARN | pg_trgm مؤرشف؛ النقل يحتاج مراجعة dependencies/provider مستقلة. |

**514 WARN تخص الأداء**؛ منها 62 على اعتماديات profiles/user_bans/blocks/user_follows/wallets. لم نُجرِ benchmark إنتاجيًا أو نثبت أن الملاحظات الأخرى آمنة. **103 WARN Security** بقيت لمراجعة منفصلة، بالإضافة إلى placement الخاص بـpg_trgm وتحذير allocator المغلق. كل finding له scope وقرار وسبب وstillReported في triage.json، مع تعريفات/ACLs الـviews الأصلية لكل ERROR.

الـ22 view المؤجلة تشمل Rooms وGift aggregates وAgency/Finance وDiscover/Posts القديم. بعض القرّاء لديهم guards وبعضهم owner-context بلا predicate كافٍ ظاهر؛ لم نغيّر عقود تلك الخصائص أو نعتبرها false positives. هي بوابات مراجعة قبل نشر عام، وليست عائقًا مثبتًا لتدفق private-avatar المحلي الذي لا يكتب object key أو URL عامة في profiles.avatar_url.

لا نحول v_user_profile_with_wallet إلى security_invoker تلقائيًا: العقد المعتمد يستخدم صلاحية المالك لقراءة حقول الذات المحمية وlookups السياسات مع p.id=auth.uid() وsecurity_barrier. أثبت الاختبار عدم قراءة حساب آخر. v_users_admin منع anon والعادي وStaff بلا capability، وسمح بالمخوّل، ثم رفضه بعد سحب capability أو الحظر. لا suppression لأي advisor.

## الأدلة
- [التصنيف الكامل](evidence/a11-advisor-2026-10-13/triage.json): 654 finding، مصدر SHA-256، 7 محذوفة، 0 جديدة.
- [Advisors النهائي](evidence/a11-advisor-2026-10-13/wizard/local-advisors.json): تركيب A11 + الهوية + الصور، 27/620.
- [اختبارات الإصلاح](evidence/a11-advisor-2026-10-13/advisor-permissions.json): 11/11.
- [صلاحيات A11 والصور](evidence/a11-advisor-2026-10-13/permissions.json): 12/12.
- [المتصفح](evidence/a11-advisor-2026-10-13/wizard/results.json): 14/14، 0 JS errors، 0 external browser requests.
- [320](evidence/a11-advisor-2026-10-13/wizard/screenshots/wizard-320.png) / [390](evidence/a11-advisor-2026-10-13/wizard/screenshots/wizard-390.png) / [1280](evidence/a11-advisor-2026-10-13/wizard/screenshots/wizard-1280.png) / [Arabic 390](evidence/a11-advisor-2026-10-13/wizard/screenshots/wizard-ar-390.png). راجعت 320 والعربية 390 بصريًا؛ لا horizontal overflow. Edge headless، لا أجهزة هاتف فعلية.
- [Validation](evidence/a11-advisor-2026-10-13/validation.json) / [Manifest](evidence/a11-advisor-2026-10-13/manifest.json).

اختبارات الصور أعادت الرفع والتغيير والحذف، الحظر أثناء PUT وأثناء قراءة bytes، retry وفقد الرد، refresh أثناء الرفع وحفظ المسودة، تبديل الحساب، جلسة جديدة، logout، revision conflict وإعادة التحميل. Auth/DB/PostgREST/Storage حقيقية محليًا؛ تأخير الردود والفشل صناعيان. الـworker حذف 6 objects، وتوقف بلا طلبات جارية أو إخفاقات.

الفحص المبكر بدون أدوار private-media أعطى 27/560؛ **ليس** الرقم المستخدم للمقارنة، لأن multiple_permissive_policies يتكرر حسب role inventory. المقارنة المعتمدة 27/620 من تركيب المتصفح الكامل.

فشل أول تشغيل لاختبار سلبي لأن PostgreSQL أعاد 55000 (view غير قابلة للتحديث) قبل فحص ACL، ثم صُحح توقع الاختبار مع إثبات غياب UPDATE privilege؛ لا تسهيل صلاحية لتمريره.

## الحدود والثوابت
- المصدر المؤرشف عند Security commit 946e83fca69084718cb67024d47b17e3aa6f2d5f؛ لم نقرأ حالة Cloud الحالية أو ننسخ بيانات حقيقية.
- Security checkout الأصلي نظيف وبنفس commit. الأرشيف وأدلة checkpoint السابق لم تتغير.
- src / api / supabase/migrations لم تتغير؛ hashes ملفات JavaScript الناتجة من build مطابقة للـcheckpoint السابق. الـcandidate ليس في Production bundle.
- لا VIP grant أو Competition settlement. signup الأصلي أنشأ أرصدة/welcome bootstrap صناعية فقط داخل disposable DB.
- private Storage فعلي؛ legacy photos/Storage contracts بقيت منفصلة، دون migration أو cutover للصور القديمة.
- بنية provider الداخلية وnon-profile sequence ACLs تحتفظ بحدود fixture الموثقة سابقًا. اختبارات user_bans تستخدم IDs صناعية صريحة.
- توقفت كل موارد الاختبارات المملوكة لهذه المهمة؛ famo-studio-receipts-local غير متعلق وتُرك كما هو.
- قبل نشر مستقبلًا: current-state preflight ومراجعة Security والتوافق للخصائص المتبقية وموافقة Production مستقلة.

## إعادة التشغيل
بعد إعداد COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER كما في checkpoint السابق:
```powershell
node tests/competitions/a11-advisor-permissions.mjs
$env:COMPETITION_A11_FULL='true'
$env:COMPETITION_A11_ADVISOR_FIXES='true'
node tests/competitions/a11-quality-permissions.mjs
node tests/competitions/quality-wizard-browser.mjs
node tests/competitions/a11-advisor-triage.mjs
node node_modules/vite/bin/vite.js build
```
التشغيل serial لأن كل مجموعة تملك قواعدها وcontainers الخاصة. الوضع الافتراضي للـfixture لم يتغير؛ الإصلاح opt-in في تركيب A11 المحلي.

## الملفات وGit
- server/security/local-candidate/20261013000939_a11_quality_advisor_local_candidate.sql
- server/security/local-candidate/install-a11-advisor.mjs
- tests/competitions/a11-advisor-permissions.mjs
- tests/competitions/a11-advisor-triage.mjs
- tests/competitions/full-auth-fixture.mjs
- tests/competitions/a11-quality-permissions.mjs
- tests/competitions/quality-wizard-browser.mjs
- هذا التقرير وdocs/competitions/evidence/a11-advisor-2026-10-13.

Base: fd17de1cb0705325ae7281311cdd1bd76f1f57d5.
Tag: codex/competition-a11-advisor-local-20261013.
Commit: `git rev-parse codex/competition-a11-advisor-local-20261013`.

المراجع: [Supabase grants/RLS/views](https://supabase.com/docs/guides/database/postgres/row-level-security) و[PostgreSQL function search_path](https://www.postgresql.org/docs/current/sql-createfunction.html). راجعنا [changelog](https://supabase.com/changelog) ولم نغيّر CLI/SDK/provider versions.

`A11 / QUALITY WIZARD / PRIVATE MEDIA ADVISOR FIXES = VERIFIED LOCALLY`
`GLOBAL SECURITY / PRODUCTION A11 CLOSURE = NOT CLAIMED`
`VIP COMPETITION REWARD CONTRACT = CLOSED`
`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`
`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`
