# FAMO — A11 / QUALITY WIZARD / PRIVATE MEDIA — LOCAL CHECKPOINT
2026-10-13. محلي فقط، ببيانات صناعية. لا Cloud read/mutation أو Production أو deployment أو push.

## النتيجة
تم التحقق من تركيب **عقد A11 المؤرشف الكامل الخاص بصلاحيات البروفايل واعتمادياته** مع Quality Wizard والصور الخاصة، باستخدام GoTrue وPostgREST وSupabase Storage فعليين محليًا.

**14/14 سيناريو متصفح + 12/12 سيناريو صلاحيات = 26/26 PASS.**
شريحة self-edit والجداول المساعدة السابقة لا تدخل وضع A11 الجديد. AuthContext وWizard يقرآن القارئ الذاتي وuser_bans من public عبر PostgREST الحقيقي.

هذه نتيجة دمج محلي للمسارات المطلوبة؛ ليست إغلاقًا عامًا لتدقيق A11 الحالي في Production أو اعتماد نشر.

## مصدر A11 ومعنى «الكامل»
المصدر نسخة metadata من Security worktree عند commit:
`946e83fca69084718cb67024d47b17e3aa6f2d5f`.
تم التحقق أن checkout المصدر نظيف ولم يتغير. لم يُنسخ أي صف مستخدم أو صورة أو credential. قاعدة .gitattributes محددة لملفات الأرشيف تحفظ bytes الأصلية وتمنع تحويل line endings من كسر فحص SHA-256 عند checkout.

الملفات المؤرشفة: cloud-catalog.json، cloud-support.json، sequences-exact.json، وpoststate.json الخاص بتوافق user_bans. النسخ وSHA-256 في [source.json](../../tests/competitions/a11-archive/source.json).

الـfixture يستعيد:
- **668 دالة public/famo_private** مع تطابق body hash وowner وACL وconfig وSECURITY DEFINER.
- **216 جدول public/famo_private/storage**، مع الأعمدة والـconstraints/indexes والـpolicies/triggers. جدول Auth الحالي تديره GoTrue migrations الفعلية بدل نسخة Auth شكلية.
- **40 عمود profiles، 9 سياسات profiles، 169 FK إلى profiles، و44 سياسة Storage مؤرشفة**.
- 28 عمود قراءة عامة والعقد الأصلي لحقول العرض/التفضيلات القابلة للكتابة؛ لا استبدال بـSELECT(id)/UPDATE(name) فقط.
- القارئ الذاتي الحقيقي v_user_profile_with_wallet وسياسات user_bans المتوافقة معه.
- الـsignup triggers الأصلية مفعلة؛ حسابات GoTrue أنشأت profiles وProfile IDs فعلية وفريدة داخل القاعدة الصناعية.
- صلاحية allocator: authenticated لديه USAGE فقط؛ لا UPDATE، وanon بلا USAGE.
- profiles Realtime publication يظل غير مفعل.

Restore يأخذ الحالة النهائية المؤرشفة كما هي، ولا يعيد نشر migrations أو يتخطى guards الخاصة بمسارات أخرى. تركيب Competition Staff candidate وGift hooks ليس جزءًا من هذا الاختبار، ولا ندعي أنه اختُبر فوق هذا الـfixture؛ اختبار هذه الخطوة يخص A11/Wizard/الهوية والصور.

## Security: ما تغيّر وما ثبت
قبل التنفيذ وُضح أن التغيير المطلوب هو توسيع الـtest fixture وربط المتصفح بالمصدر الحقيقي. **لم نحتج تعديلًا جديدًا في SQL أو RLS أو grants أو runtime Security**.

شغّلنا candidates المحلية المقبولة سابقًا للهوية والصور وQuality. التغيير السابق في famo_private.quality_complete لقبول الصورة الخاصة ظل محفوظًا، مع نفس owner/ACL/config. أثبت الاختبار أن **667 دالة A11 الأخرى لم تتغير**، وأن relation authority والسياسات والـtriggers ظلت كما هي بعد تركيب adapters.

لا spoof لدور service_role، ولا policy جديدة لتمرير اختبار. الـworker الفعلي هو famo_media_worker المقيد؛ قراءة الصورة من الخادم تعيد التحقق من صاحب الجلسة والحظر قبل إرجاع bytes.

مرجع الفصل بين grants وRLS وقراءة الأعمدة: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security). ومرجع الجلسات: [Supabase sessions](https://supabase.com/docs/guides/auth/sessions). تمت مراجعة [changelog](https://supabase.com/changelog)؛ لم نغيّر نسخ الخدمات أو SDK.

## نتائج الصلاحيات والحظر
12/12 عبر Data API وHTTP المحلي:
1. اكتمال البنية المؤرشفة، triggers الفعلية، حدود allocator وعدم وجود schema المساعد القديم.
2. رفض protected fields للمستخدم العادي وStaff وanon؛ القارئ الذاتي يعرض حساب المستدعي فقط.
3. حفظ الاسم للمستخدم غير المكتمل، مع رفض تغيير VIP أو الأدوار أو UUID/Profile ID وانتحال user_id.
4. قبول الصورة الخاصة يُكمل Quality؛ الكتابة على حساب آخر ممنوعة للمستخدم العادي، وتعديل العرض بواسطة Staff يظل وفق العقد الأصلي.
5. حماية bytes والمرجع: حساب آخر لا يقرأ الصورة، ولا public URL في القارئ الذاتي، وStorage المباشر وأدوار العملاء لا تقرأ الجدول الخاص.
6. Staff يستطيع إدارة/قراءة bans حسب السياسة الحالية؛ المستخدم يرى سجله فقط ولا يدير حظر غيره.
7. الحظر الدائم والمؤقت يمنع Wizard والصورة؛ الحظر المنتهي أو غير الفعال لا يمنع.
8. refresh يحتفظ بنفس session_id وحقوقه الحالية؛ حظر يُسجّل أثناء قراءة الصورة يمنع الرد.
9. حظر أثناء PUT ناجح يمنع قبول الصورة؛ بعد رفع الحظر retry بنفس المفتاح ينتج أمرًا واحدًا.
10. سحب staff_role يسري مع التوكن القديم ويظل مسحوبًا بعد refresh.
11. الحذف يسحب Quality فورًا؛ logout يجعل التوكن القديم مرفوضًا عند مسار الصور.
12. ثبات authority snapshots وعدم منح Competition rewards.

## المتصفح
14/14 أعادت اختبار الاسم والملف غير المحفوظين عبر refresh، الرفع والتغيير والحذف، فقد رد Storage وretry بنفس المفتاح، refresh أثناء upload، تعارض revision، تبديل الحساب، جلسة جديدة، logout أثناء upload، الحظر أثناء تنزيل الصورة، وreload.

- **320 / 390 / 1280** والعربية RTL عند 390 بلا horizontal overflow.
- **0 JavaScript errors / 0 external browser requests**.
- راجعت لقطتي 320 والعربية 390 بصريًا.
- Edge headless؛ لا ادعاء اختبار أجهزة هاتف فعلية.
- الـworker أتم 393 دورة وحذف 6 objects أثناء اختبار المتصفح، بلا فشل، وتوقف مع 0 طلب جارٍ.
- القطع والتأخير مصطنعان داخل test harness، أما Auth والـSQL وStorage والحذف والتحقق من الحقوق ففعلية محليًا.

[نتائج الصلاحيات](evidence/a11-quality-2026-10-13/permissions.json) · [نتائج المتصفح](evidence/a11-quality-2026-10-13/wizard/results.json) · [Validation](evidence/a11-quality-2026-10-13/validation.json) · [Manifest](evidence/a11-quality-2026-10-13/manifest.json)

[320](evidence/a11-quality-2026-10-13/wizard/screenshots/wizard-320.png) · [390](evidence/a11-quality-2026-10-13/wizard/screenshots/wizard-390.png) · [1280](evidence/a11-quality-2026-10-13/wizard/screenshots/wizard-1280.png) · [Arabic 390](evidence/a11-quality-2026-10-13/wizard/screenshots/wizard-ar-390.png)

## حدود الأدلة
- المصدر مؤرشف، وليس قراءة لحالة Production الحالية. نجاح تركيب العقد لا يجيز نشره دون preflight وموافقة مستقلة.
- Auth tables تنتمي إلى نسخة GoTrue الفعلية. provider schema USAGE وأدوار NOLOGIN في الـfixture موثقة؛ ليست إثباتًا لتطابق ACLs الداخلية لمزود Supabase الحالي.
- ACLs الخاصة بتسلسلات غير profile_id_seq غير موجودة في الأرشيف. اختبارات INSERT على user_bans أرسلت IDs صناعية صريحة لاختبار سياسة الصف نفسها؛ لم نخترع grants للتسلسل. لا ندعي اختبار تخصيص Ban ID الافتراضي.
- تفعيل signup triggers الأصلية أنشأ wallet/reward bootstrap صناعيًا، بما فيه welcome bonus الحالي. لا مستخدم أو رصيد حقيقي، ولا Competition reward execution.
- الـStorage الخاص فعلي. سياسات legacy Storage المؤرشفة استعيدت للمقارنة البنيوية؛ لم نُعد اختبار نقل أو cutover الصور القديمة في مزود Production.
- Local advisors على البنية الموسعة: **28 ERROR / 626 WARN، و0 finding في famo_identity**. الـERROR تشمل auth_users_exposed واحدة، 26 security_definer_view، وrls_disabled_in_public واحدة. هذه ليست شهادة audit نظيفة. لا تقارن العدد مباشرة بقاعدة Competition المصغرة؛ هنا تُستعاد الجداول والدوال الأوسع، ولم نوسّع المهمة لإصلاحها.
- لم يُفعّل adapter في App المنشور، ولم يُغيّر إنشاء profile مفقود في مسار الصور، أو Gift/VIP/Staff authority الحالي، أو Realtime.

## إعادة التشغيل والملفات
بنفس إعدادات COMPETITION_PG_BIN وCOMPETITION_PLAYWRIGHT وCOMPETITION_BROWSER المستخدمة في checkpoint السابق:
```powershell
$env:COMPETITION_A11_FULL='true'
node tests/competitions/quality-wizard-browser.mjs
node tests/competitions/a11-quality-permissions.mjs
node node_modules/vite/bin/vite.js build
```
الـfixture الجديد opt-in. الاختبارات الافتراضية تحتفظ بمسارها السابق. كل قواعد/containers/files الخاصة بالتشغيل أُزيلت؛ لم نمس خدمة أخرى.

ملفات التنفيذ محصورة في tests/competitions: a11-full-baseline.mjs، a11-quality-permissions.mjs، a11-archive، full-auth-fixture.mjs، full-auth-preview/client.js، quality-wizard-browser.mjs. لا تغيير src/api/server/migrations. الـbuild وESLint وsyntax وفحص bundle موثقة في validation.

Base: `9aad9509313c0a539840656677db2a7d8d190d2c`.
Local tag: `codex/competition-a11-quality-local-20261013`.
Commit: `git rev-parse codex/competition-a11-quality-local-20261013`.

`A11 / QUALITY WIZARD / PRIVATE MEDIA COMPOSITION = VERIFIED LOCALLY AGAINST ARCHIVED CONTRACT`
`PRODUCTION A11 CLOSURE = NOT CLAIMED`
`VIP COMPETITION REWARD CONTRACT = CLOSED`
`VIP GRANT ADAPTER = NOT IMPLEMENTED YET`
`ROOMS LOBBY BANNER SIZING/CROPPING = FINAL POLISH ITEM`
