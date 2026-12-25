-- FAMO Studio Templates Upgrade:
-- 1. Add curated default preview_poster_url and recipe.preview_images (existing local public/ assets)
-- 2. Add bilingual text_en alongside text so non-Arabic users never see forced Arabic defaults
-- 3. Add motion_speed and varied per-slot filters, motions, speeds, and transitions across official templates
-- All 12 official templates remain FREE (is_vip_only = false).

UPDATE public.studio_templates
SET
  preview_poster_url = '/live-studios/night.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#0f172a,#1e293b,#78350f)',
    'filter_preset', 'dramatic',
    'frame_style', 'cinema_bars',
    'motion', 'zoom_in',
    'motion_speed', 1.0,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/live-studios/night.webp', '/live-studios/modern.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'dramatic', 'motion', 'ken_burns', 'motion_speed', 1.0, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'warm', 'motion', 'zoom_out', 'motion_speed', 1.25, 'transition', 'zoom_burst')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Title','label_ar','العنوان','text','ليلة لا تُنسى','text_en','Unforgettable Night','x',0.5,'y',0.78,'size',0.068,'color','#fde68a','stylePreset','classic','start_sec',0.3,'end_sec',6.0),
      jsonb_build_object('id','t2','label','Subtitle','label_ar','الوصف','text','FAMO CINEMA','text_en','FAMO CINEMA','x',0.5,'y',0.86,'size',0.04,'color','#ffffff','stylePreset','glass','start_sec',1.0,'end_sec',12.0)
    )
  )
WHERE slug = 'cinema-spotlight';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/music.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#1e1b4b,#7c3aed,#db2777)',
    'filter_preset', 'vivid',
    'frame_style', 'neon_glow',
    'motion', 'shake_beat',
    'motion_speed', 1.5,
    'transition', 'flash',
    'preview_images', jsonb_build_array('/creator-photos/music.webp', '/creator-photos/live.webp', '/creator-photos/gaming.webp', '/room-backgrounds/abstract.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'vivid', 'motion', 'shake_beat', 'motion_speed', 1.5, 'transition', 'flash'),
      jsonb_build_object('index', 1, 'filter_preset', 'cool', 'motion', 'rotate_360', 'motion_speed', 1.5, 'transition', 'spin_whip'),
      jsonb_build_object('index', 2, 'filter_preset', 'dramatic', 'motion', 'shatter_assemble', 'motion_speed', 1.25, 'transition', 'shatter'),
      jsonb_build_object('index', 3, 'filter_preset', 'sunset', 'motion', 'pulse', 'motion_speed', 1.5, 'transition', 'zoom_burst')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Hook','label_ar','جملة خاطفة','text','أفضل اللحظات ⚡','text_en','Best Moments ⚡','x',0.5,'y',0.16,'size',0.065,'color','#facc15','stylePreset','neon','start_sec',0.0,'end_sec',4.5),
      jsonb_build_object('id','t2','label','CTA','label_ar','الختام','text','شاركنا لحظتك ✨','text_en','Share Your Moment ✨','x',0.5,'y',0.84,'size',0.05,'color','#ffffff','stylePreset','gradient','start_sec',6.5,'end_sec',10.0)
    )
  )
WHERE slug = 'beat-flash-reel';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/showcase-rewards.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#09090b,#422006,#a16207)',
    'filter_preset', 'warm',
    'frame_style', 'royal_gold',
    'motion', 'zoom_out',
    'motion_speed', 1.0,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/creator-photos/showcase-rewards.webp', '/creator-photos/competitions.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'warm', 'motion', 'zoom_out', 'motion_speed', 1.0, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'vivid', 'motion', 'rotate_cw', 'motion_speed', 0.75, 'transition', 'split_curtain')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Headline','label_ar','العنوان الملكي','text','لحظة فخر ✨','text_en','Golden Moment ✨','x',0.5,'y',0.18,'size',0.066,'color','#fef08a','stylePreset','glass','start_sec',0.2,'end_sec',11.5),
      jsonb_build_object('id','t2','label','Name','label_ar','الاسم أو التوقيع','text','تألق دائم','text_en','Always Shining','x',0.5,'y',0.83,'size',0.048,'color','#fde68a','stylePreset','classic','start_sec',2.0,'end_sec',12.0)
    )
  )
WHERE slug = 'royal-gold-moment';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/crush.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#4c0519,#9d174d,#f472b6)',
    'filter_preset', 'dreamy',
    'frame_style', 'soft_frame',
    'motion', 'tilt_sway',
    'motion_speed', 0.75,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/creator-photos/crush.webp', '/room-backgrounds/softpink.webp', '/creator-photos/story.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'dreamy', 'motion', 'tilt_sway', 'motion_speed', 0.75, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'warm', 'motion', 'pan_up', 'motion_speed', 0.75, 'transition', 'flip_card'),
      jsonb_build_object('index', 2, 'filter_preset', 'fade', 'motion', 'zoom_in', 'motion_speed', 0.75, 'transition', 'fade')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Title','label_ar','عنوان القصة','text','أجمل قصة ♥','text_en','Sweetest Story ♥','x',0.5,'y',0.18,'size',0.064,'color','#ffe4e6','stylePreset','classic','start_sec',0.3,'end_sec',6.0),
      jsonb_build_object('id','t2','label','Message','label_ar','رسالة','text','كل يوم معك أجمل','text_en','Better Every Day','x',0.5,'y',0.82,'size',0.048,'color','#ffffff','stylePreset','glass','start_sec',6.2,'end_sec',14.0)
    )
  )
WHERE slug = 'romantic-love-story';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/daily.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#292524,#78350f,#d6d3d1)',
    'filter_preset', 'vintage',
    'frame_style', 'polaroid',
    'motion', 'rotate_cw',
    'motion_speed', 0.75,
    'transition', 'flip_card',
    'preview_images', jsonb_build_array('/creator-photos/daily.webp', '/creator-photos/cooking.webp', '/creator-photos/story.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'vintage', 'motion', 'zoom_in', 'motion_speed', 0.75, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'warm', 'motion', 'rotate_cw', 'motion_speed', 1.0, 'transition', 'flip_card'),
      jsonb_build_object('index', 2, 'filter_preset', 'fade', 'motion', 'tilt_sway', 'motion_speed', 0.75, 'transition', 'slide_left')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Memory Note','label_ar','تعليق الذكرى','text','ذكريات لا تُمحى','text_en','Timeless Memories','x',0.5,'y',0.84,'size',0.056,'color','#fef3c7','stylePreset','classic','start_sec',0.0,'end_sec',12.0)
    )
  )
WHERE slug = 'polaroid-memories';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/travel.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#082f49,#0369a1,#22d3ee)',
    'filter_preset', 'cool',
    'frame_style', 'minimal_border',
    'motion', 'ken_burns',
    'motion_speed', 1.0,
    'transition', 'slide_left',
    'preview_images', jsonb_build_array('/creator-photos/travel.webp', '/room-backgrounds/nature.webp', '/room-backgrounds/xnature.webp', '/room-backgrounds/xxnature.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'cool', 'motion', 'ken_burns', 'motion_speed', 1.0, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'vivid', 'motion', 'pan_right', 'motion_speed', 1.25, 'transition', 'slide_left'),
      jsonb_build_object('index', 2, 'filter_preset', 'warm', 'motion', 'zoom_out', 'motion_speed', 1.0, 'transition', 'split_curtain'),
      jsonb_build_object('index', 3, 'filter_preset', 'mint', 'motion', 'rotate_cw', 'motion_speed', 1.0, 'transition', 'spin_whip')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Destination','label_ar','الوجهة','text','رحلة جديدة ✈️','text_en','New Adventure ✈️','x',0.5,'y',0.14,'size',0.06,'color','#38bdf8','stylePreset','banner','start_sec',0.2,'end_sec',6.0),
      jsonb_build_object('id','t2','label','Tagline','label_ar','عبارة السفر','text','كل مكان يحكي قصة','text_en','Every Place Tells a Story','x',0.5,'y',0.85,'size',0.044,'color','#ffffff','stylePreset','glass','start_sec',6.0,'end_sec',12.0)
    )
  )
WHERE slug = 'travel-postcards';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/funny.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#4c1d95,#be185d,#ea580c)',
    'filter_preset', 'vivid',
    'frame_style', 'royal_gold',
    'motion', 'pulse',
    'motion_speed', 1.25,
    'transition', 'shatter',
    'preview_images', jsonb_build_array('/creator-photos/funny.webp', '/creator-photos/music.webp', '/creator-photos/showcase-rewards.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'vivid', 'motion', 'shatter_assemble', 'motion_speed', 1.25, 'transition', 'flash'),
      jsonb_build_object('index', 1, 'filter_preset', 'warm', 'motion', 'tilt_sway', 'motion_speed', 1.25, 'transition', 'shatter'),
      jsonb_build_object('index', 2, 'filter_preset', 'dreamy', 'motion', 'pulse', 'motion_speed', 1.5, 'transition', 'zoom_burst')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Wish','label_ar','التهنئة','text','عيد ميلاد سعيد 🎂','text_en','Happy Birthday 🎂','x',0.5,'y',0.17,'size',0.068,'color','#fde047','stylePreset','gradient','start_sec',0.0,'end_sec',12.0),
      jsonb_build_object('id','t2','label','Name','label_ar','الاسم','text','عام مليء بالفرح','text_en','Cheers to a Joyful Year','x',0.5,'y',0.83,'size',0.048,'color','#ffffff','stylePreset','glass','start_sec',1.5,'end_sec',12.0)
    )
  )
WHERE slug = 'birthday-celebration';

UPDATE public.studio_templates
SET
  preview_poster_url = '/room-backgrounds/stars.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#022c22,#065f46,#ca8a04)',
    'filter_preset', 'warm',
    'frame_style', 'royal_gold',
    'motion', 'zoom_out',
    'motion_speed', 0.75,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/room-backgrounds/stars.webp', '/creator-photos/showcase-rewards.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'warm', 'motion', 'zoom_out', 'motion_speed', 0.75, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'mint', 'motion', 'ken_burns', 'motion_speed', 0.75, 'transition', 'split_curtain')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Greeting','label_ar','التهنئة','text','عيدكم مبارك ✨','text_en','Eid Mubarak ✨','x',0.5,'y',0.2,'size',0.072,'color','#fde68a','stylePreset','classic','start_sec',0.2,'end_sec',12.0),
      jsonb_build_object('id','t2','label','Subtext','label_ar','رسالة قصيرة','text','كل عام وأنتم بألف خير','text_en','Wishing You Peace & Joy','x',0.5,'y',0.82,'size',0.048,'color','#ecfdf5','stylePreset','glass','start_sec',1.2,'end_sec',12.0)
    )
  )
WHERE slug = 'eid-royal-greeting';

UPDATE public.studio_templates
SET
  preview_poster_url = '/live-studios/minimal.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#020617,#1e293b,#475569)',
    'filter_preset', 'fade',
    'frame_style', 'minimal_border',
    'motion', 'zoom_in',
    'motion_speed', 0.75,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/live-studios/minimal.webp', '/room-backgrounds/dark.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'fade', 'motion', 'zoom_in', 'motion_speed', 0.75, 'transition', 'fade')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Quote','label_ar','الاقتباس','text','اصنع يومك بإيجابية','text_en','Create Your Own Sunshine','x',0.5,'y',0.48,'size',0.068,'color','#f8fafc','stylePreset','glass','start_sec',0.0,'end_sec',10.0),
      jsonb_build_object('id','t2','label','Author','label_ar','الكاتب','text','— FAMO','text_en','— FAMO','x',0.5,'y',0.64,'size',0.04,'color','#cbd5e1','stylePreset','classic','start_sec',1.0,'end_sec',10.0)
    )
  )
WHERE slug = 'daily-quote-card';

UPDATE public.studio_templates
SET
  preview_poster_url = '/live-studios/modern.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#18181b,#3f3f46,#881337)',
    'filter_preset', 'noir',
    'frame_style', 'magazine',
    'motion', 'zoom_out',
    'motion_speed', 1.0,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/live-studios/modern.webp', '/creator-photos/podcast.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'noir', 'motion', 'zoom_out', 'motion_speed', 1.0, 'transition', 'fade')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Masthead','label_ar','اسم المجلة','text','FAMO STYLE','text_en','FAMO STYLE','x',0.5,'y',0.12,'size',0.082,'color','#ffffff','stylePreset','classic','start_sec',0.0,'end_sec',10.0),
      jsonb_build_object('id','t2','label','Cover Story','label_ar','عنوان الغلاف','text','نجم هذا الأسبوع','text_en','Star of the Week','x',0.5,'y',0.83,'size',0.056,'color','#fde047','stylePreset','banner','start_sec',0.8,'end_sec',10.0)
    )
  )
WHERE slug = 'magazine-cover-star';

UPDATE public.studio_templates
SET
  preview_poster_url = '/creator-photos/business.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#0f172a,#312e81,#0284c7)',
    'filter_preset', 'vivid',
    'frame_style', 'minimal_border',
    'motion', 'slide_zoom',
    'motion_speed', 1.25,
    'transition', 'split_curtain',
    'preview_images', jsonb_build_array('/creator-photos/business.webp', '/creator-photos/podcast.webp', '/creator-photos/competitions.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'vivid', 'motion', 'slide_zoom', 'motion_speed', 1.25, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'cool', 'motion', 'rotate_cw', 'motion_speed', 1.0, 'transition', 'split_curtain'),
      jsonb_build_object('index', 2, 'filter_preset', 'dramatic', 'motion', 'shatter_assemble', 'motion_speed', 1.25, 'transition', 'flip_card')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Offer','label_ar','العرض','text','جديدنا الآن 🔥','text_en','New Drop 🔥','x',0.5,'y',0.15,'size',0.064,'color','#38bdf8','stylePreset','banner','start_sec',0.0,'end_sec',6.0),
      jsonb_build_object('id','t2','label','CTA','label_ar','الدعوة للإجراء','text','اطلب الآن عبر صفحتنا','text_en','Shop Now on Our Page','x',0.5,'y',0.84,'size',0.048,'color','#ffffff','stylePreset','gradient','start_sec',6.0,'end_sec',12.0)
    )
  )
WHERE slug = 'brand-promo-showcase';

UPDATE public.studio_templates
SET
  preview_poster_url = '/room-backgrounds/xnature.webp',
  is_vip_only = false,
  recipe = jsonb_build_object(
    'gradient', 'linear-gradient(135deg,#431407,#9f1239,#f59e0b)',
    'filter_preset', 'sunset',
    'frame_style', 'soft_frame',
    'motion', 'pan_up',
    'motion_speed', 0.75,
    'transition', 'fade',
    'preview_images', jsonb_build_array('/room-backgrounds/xnature.webp', '/room-backgrounds/soft.webp'),
    'slots', jsonb_build_array(
      jsonb_build_object('index', 0, 'filter_preset', 'sunset', 'motion', 'pan_up', 'motion_speed', 0.75, 'transition', 'fade'),
      jsonb_build_object('index', 1, 'filter_preset', 'dreamy', 'motion', 'tilt_sway', 'motion_speed', 0.75, 'transition', 'fade')
    ),
    'text_layers', jsonb_build_array(
      jsonb_build_object('id','t1','label','Mood','label_ar','المزاج','text','لحظة هدوء 🌅','text_en','Golden Hour 🌅','x',0.5,'y',0.8,'size',0.06,'color','#fef3c7','stylePreset','classic','start_sec',0.5,'end_sec',11.5)
    )
  )
WHERE slug = 'sunset-aesthetic-vibe';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('20261225050000', 'studio_templates_rich_presets_and_previews')
ON CONFLICT (version) DO NOTHING;
