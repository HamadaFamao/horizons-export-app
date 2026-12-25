-- Save complete inventory of remaining 70 video gifts (after 12 completed live gifts)
-- into Admin Deferred Enhancements ("تحسينات مؤجلة") and update FAMO-000040 manager_note.

INSERT INTO public.admin_deferred_enhancements (
  slug,
  title,
  category,
  priority,
  status,
  target_timing,
  trigger_conditions,
  details,
  estimated_cost
)
VALUES (
  'remaining-cinematic-gifts-and-icons-upgrade',
  'استكمال تطوير فيديوهات وأيقونات باقي الهدايا (70 هدية متبقية بعد إنجاز 12 هدية رئيسية)',
  'product',
  'high',
  'deferred',
  'عند تجدّد الحد الأسبوعي لحسابات Muse.ai أو إضافة حساب إنتاج جديد — البدء فورًا بالدفعة الرابعة (#3، #20، #21، #118، #117)',
  $trig$- تجدّد الحد الأسبوعي لتوليد الفيديو في حسابات Muse.ai (`Yousef.a79@gmail.com` أو `famo.media.production@gmail.com`)، أو توفير حساب ثالث / ترقية باقة مؤقتة.
- عدم إعادة إنتاج أي من الهدايا الـ 12 المنجزة والمنشورة حيًا.
- الالتزام بخط الإنتاج المعتمد: `scripts/publish-cinematic-gifts.mjs` (فيديو `1280×720` مدة `12.0s` + `2.5s` fade-out و `animation_duration_ms = 12000`) و `scripts/publish-gift-icons.mjs` (أيقونة `512×512 RGBA PNG` شفافة مطابقة).
- المرجع الكامل داخل المستودع: `docs/gifts/REMAINING_GIFTS_INVENTORY.md`.$trig$,
  $det$### ملخص الإنجاز (تاريخ الحصر: 2026-12-25)
- **إجمالي هدايا الفيديو النشطة:** `82` هدية.
- **المنجز والمنشور حيًا (12 هدية — لا يُعاد إنتاجها):**
  `#142` تمساح النيل (`300,000`)، `#5` الأسد الذهبي (`100,000`)، `#125` مجرة فامو السيادية (`30,000`)، `#95` القصر السماوي VIP (`25,000`)، `#124` العرش الذهبي الملكي (`22,000`)، `#123` قصر الكريستال الملكي (`18,000`)، `#122` نيزك المجرة (`15,000`)، `#121` اليخت السماوي العملاق (`12,000`)، `#120` الحصان المجنح الماسي (`8,500`)، `#94` يخت الزمرد VIP (`8,000`)، `#119` طائرة الإمبراطور (`6,000`)، `#4` ماسة (`5,000`).
  *(جميعها منشورة بفيديو `cinematic_stage` مدة `12000ms` وأيقونة `512×512 RGBA PNG` شفافة في `Gifts/animations/cinematic/` و `Gifts/icons/cinematic/`).*
- **المتبقي:** `70` هدية (`58` متجر مدفوع + `12` حقيبة/ألعاب).

---

### الفئة أ — الدفعة الرابعة الجاهزة فورًا (5 هدايا كبرى + 1 قرار تنظيف)
- `#3` خاتم (`Ring`) — `5,999` — `large` (`6500ms`): **مواصفة المشهد المعتمدة:** مشهد أسطوري يبدأ بزوم مقرب على فتح علبة الخاتم في يد أمير ثم زوم أوت لكادر كامل، نظرة وابتسامة دافئة في عين أميرته أثناء وضع الخاتم في إصبعها مع التشديد على تبادل النظرات بينهما فقط وعدم النظر للكاميرا نهائيًا. *(v1 مؤرشفة في `docs/gifts/videos/archive/3-diamond-ring-v1.mp4`؛ مراجع v2 محفوظة في Muse ثريد `e953bed4-2035-49c0-ba9d-60003b1ba689`)*.
- `#20` تورته (`Royal Cake`) — `5,000` — `large` VIP (`6500ms`): *(المواصفات والصور المرجعية محفوظة في Muse ثريد `af43ae61-f20e-4f84-9dde-67860f811974`)*.
- `#21` غزال (`Golden Gazelle`) — `5,000` — `large` VIP (`6500ms`).
- `#118` التنين الإمبراطوري (`Cyber Imperial Dragon`) — `4,200` — `large` (`6500ms`).
- `#117` طائر العنقاء الذهبي (`Phoenix Rebirth`) — `2,800` — `large` (`6500ms`).
- **قرار تنظيف:** `#15` (`Lala`, `5,000`, `large`, `3200ms`, بدون اسم عربي) — تحتاج قرار إدارة: تسمية عربية وتطوير أو تعطيل.

### الفئة ب — باقي الهدايا الكبيرة (1,800 – 1,000 كوينز — 5 هدايا)
- `#116` بوغاتي الذهبية (`Golden Bugatti`) — `1,800` — `large`
- `#2` قلب كبير (`Big Heart`) — `1,500` — `large`
- `#80` الوحش الأحمر (`Red Beast`) — `1,500` — `large` (`bag_only`)
- `#93` التاج الذهبي VIP (`VIP Golden Crown`) — `1,200` — `large` (VIP)
- `#22` ساعه (`ساعه`) — `1,000` — `small` (VIP)

### الفئة ج — الهدايا التفاعلية AR (10 هدايا — تُختبر مع التتبع التفاعلي)
- `#135` العباءة والتاج الملكي (`AR Imperial Cape & Crown`) — `3,500` — `large` (`11000ms`)
- `#134` تنين الكتف التفاعلي (`AR Guardian Dragon Pet`) — `1,500` — `large` (`10000ms`)
- `#133` هالة الفراشات التفاعلية (`AR Butterfly Halo`) — `500` — `large` (`9000ms`)
- `#132` القناع الذهبي التفاعلي (`AR Golden Masquerade`) — `420` — `large` (`8500ms`)
- `#126` تاج الإمبراطور التفاعلي (`AR Imperial Crown`) — `350` — `large` (`8000ms`)
- `#127` تاج الألماس التفاعلي (`AR Diamond Tiara`) — `300` — `large` (`8000ms`)
- `#131` أذنا القطة التفاعلية (`AR Velvet Cat Kit`) — `280` — `medium` (`8000ms`)
- `#129` نظارة السايبر التفاعلية (`AR Neon Cyber Visor`) — `250` — `medium` (`7500ms`)
- `#130` نظارة القلوب التفاعلية (`AR Heart Glasses`) — `220` — `medium` (`7500ms`)
- `#128` نظارة الذهب التفاعلية (`AR Gold Sunglasses`) — `180` — `medium` (`7000ms`)

### الفئة د — الهدايا المتوسطة والصغيرة المدفوعة (38 هدية)
**متوسطة (950 – 150 كوينز — 20 هدية):**
- `#115` خاتم الألماس البلاتيني (`Platinum Diamond Ring`) — `950`
- `#114` مصباح الأمنيات السحري (`Magic Genie Lamp`) — `850`
- `#113` ألعاب نارية نيون (`Neon Fireworks`) — `799`
- `#112` قلادة الياقوت الأزرق (`Sapphire Necklace`) — `699`
- `#111` المايك الذهبي الفاخر (`24K Golden Mic`) — `599`
- `#81` احتفال ملكي (`champain`) — `500`
- `#110` شهاب الأماني (`Twin Shooting Stars`) — `499`
- `#143` توقيع فامو (`Famo Signature`) — `499` (`small`)
- `#109` صندوق الموسيقى البلوري (`Crystal Music Box`) — `399`
- `#77` Lucky Skyburst (`Lucky Skyburst`) — `300`
- `#92` باقة مخملية VIP (`VIP Velvet Bouquet`) — `300` (VIP)
- `#108` صندوق الحظ السعيد (`Lucky Treasure Chest`) — `300`
- `#91` تاج الزمرد (`Emerald Crown`) — `299`
- `#136` اللوتس الكريستالي (`Crystal Lotus`) — `299`
- `#85` نافورة الشرر الذهبي (`Golden Spark Fountain`) — `249`
- `#107` سماعات الدي جيه النيون (`Neon DJ Headphones`) — `220`
- `#84` زهرة الألعاب النارية (`Firework Bloom`) — `199`
- `#90` قلب الياقوت (`Ruby Heart`) — `199`
- `#89` باقة بالونات عيد الميلاد (`Birthday Balloon Bundle`) — `169`
- `#106` باقة الورد الملكية (`Imperial Rose Bouquet`) — `150`

**صغيرة (149 – 1 كوينز — 18 هدية):**
- `#87` موكتيل الغروب (`Sunset Mocktail`) — `149`
- `#83` القطة الملكية (`Royal Kitty`) — `129`
- `#88` كب كيك عيد الميلاد (`Birthday Cupcake`) — `109`
- `#82` الجرو الذهبي (`Golden Puppy`) — `99`
- `#105` فانوس القمر (`Crescent Lantern`) — `99`
- `#104` ريشة الكريستال (`Crystal Feather`) — `95`
- `#103` رسالة حب ذهبية (`Golden Love Note`) — `85`
- `#86` صودا فوّارة (`Sparkling Soda`) — `79`
- `#102` عطر العود الملكي (`Royal Oud Perfume`) — `79`
- `#101` عصا النجوم (`Starlight Wand`) — `69`
- `#100` شوكولاتة فاخرة (`Luxury Chocolate`) — `59`
- `#99` فراشة ذهبية (`Golden Butterfly`) — `49`
- `#98` قلب متلألئ (`Sparkle Heart`) — `35`
- `#97` زهرة التوليب (`Velvet Tulip`) — `25`
- `#1` وردة (`Rose`) — `20`
- `#96` قهوة عربية فاخرة (`Arabic Coffee`) — `15`
- `#141` الحذاء المشاغب (`Old Sneaker`) — `3`
- `#140` الشبشب الطائر (`Flying Slipper`) — `1`

### الفئة هـ — هدايا الألعاب والحقيبة (`cost = 0`, `bag_only` — 11 هدية)
**السلوت (`slot` — 8 هدايا):**
- `#9` كأس الجاكبوت (`Jackpot Trophy`, `fullscreen`, `ticker`)، `#13` كأس الأسطورة (`Legendary Trophy`, `fullscreen`, `ticker`)، `#8` نجمة الماس (`Diamond Star`, `large`)، `#12` قلب الماس (`Diamond Heart`, `large`)، `#7` تاج الحظ (`Lucky Crown`, `medium`)، `#11` التاج السحري (`Magic Crown`, `medium`)، `#6` وردة ذهبية (`Golden Rose`, `small`)، `#10` تميمة الحظ (`Lucky Charm`, `small`).

**التكسير (`crack` — 3 هدايا):**
- `#139` بيضة العنقاء الإمبراطورية (`Imperial Phoenix Egg`, `fullscreen`, `ticker`)، `#138` المطرقة الملكية (`Royal Hammer`, `large`)، `#137` البيضة الذهبية الملكية (`Golden Egg Relic`, `medium`).$det$,
  'مجاني ضمن الحد الأسبوعي لحسابات Muse.ai أو اشتراك شهري مؤقت لتسريع الدفعات المتبقية'
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  priority = EXCLUDED.priority,
  status = EXCLUDED.status,
  target_timing = EXCLUDED.target_timing,
  trigger_conditions = EXCLUDED.trigger_conditions,
  details = EXCLUDED.details,
  estimated_cost = EXCLUDED.estimated_cost,
  updated_at = now();

UPDATE public.project_notes
SET
  manager_note = 'تم إنجاز ونشر 12 هدية رئيسية حيًا بالفيديو السينمائي (cinematic_stage، 12000ms) والأيقونة الشفافة (512x512 RGBA): #142, #5, #125, #95, #124, #123, #122, #121, #120, #94, #119, #4. تم حفظ حصر باقي الهدايا (70 هدية) في لوحة الإدارة > تحسينات مؤجلة (slug: remaining-cinematic-gifts-and-icons-upgrade) وفي docs/gifts/REMAINING_GIFTS_INVENTORY.md.',
  updated_at = now()
WHERE code = 'FAMO-000040';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225030000', 'defer_remaining_cinematic_gifts_inventory')
ON CONFLICT (version) DO NOTHING;
