import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const LOCALES_DIR = path.join(REPO_ROOT, 'src', 'locales');
const SRC_DIR = path.join(REPO_ROOT, 'src');

const EN = {
  's4.admin.layout.nav.games': 'Games Arcade & Rewards',
  'phase10.spin.minimize': 'Minimize',
  'phase10.spin.backToWheel': 'Back to Wheel',
  'phase10.spin.spectatorOnlyNote': 'Spectator mode (staff account)',

  'phase10.arcade.eyebrow': 'Coin Challenge Tables',
  'phase10.arcade.pageTitle': 'Famo Games Arcade — Spin Wheel & Honor Podium',
  'phase10.arcade.title': 'Famo Games Arcade',
  'phase10.arcade.subtitle': 'Play Spin Wheel in Public Mode or invite friends to a private table and climb the weekly Honor Podium.',
  'phase10.arcade.coins': 'Coins',
  'phase10.arcade.publicMode': 'Public Mode',
  'phase10.arcade.friendsMode': 'Friends Mode',
  'phase10.arcade.createPublicRound': 'Open New Public Round',
  'phase10.arcade.createFriendsRound': 'Create Friends Round',
  'phase10.arcade.setupPublicTitle': 'New Public Table Setup',
  'phase10.arcade.setupFriendsTitle': 'Private Friends Table Setup',
  'phase10.arcade.publicRoundCreated': 'Public round opened — everyone can join now!',
  'phase10.arcade.friendsRoundCreated': 'Friends round created! Share the code or send a direct invite.',
  'phase10.arcade.quickJoinBadge': 'Instant Match',
  'phase10.arcade.quickJoinTitle': 'Quick Random Join',
  'phase10.arcade.quickJoinDesc': 'Pick an entry stake range and we will match you right into an open table.',
  'phase10.arcade.quickJoinBtn': 'Quick Random Join',
  'phase10.arcade.quickJoinedExisting': 'Joined a matching open table immediately!',
  'phase10.arcade.quickCreatedNew': 'Opened a new table in your stake range — waiting for players.',
  'phase10.arcade.fromCoins': 'From',
  'phase10.arcade.toCoins': 'To',
  'phase10.arcade.joinByCodeTitle': 'Join by Invite Code',
  'phase10.arcade.joinByCodeDesc': 'Enter the 6-character invite code to enter your friend’s table immediately.',
  'phase10.arcade.codeNotFound': 'No active round found for that invite code.',
  'phase10.arcade.inviteCodeLabel': 'Invite Code:',
  'phase10.arcade.copyLink': 'Copy Link',
  'phase10.arcade.inviteFriendsBtn': 'Invite Friends',
  'phase10.arcade.inviteFriendsTitle': 'Invite Friends to Spin Wheel',
  'phase10.arcade.searchFriendsPlaceholder': 'Search by name or ID...',
  'phase10.arcade.noFriendsFound': 'No matching friends found.',
  'phase10.arcade.invitedBtn': 'Invited ✓',
  'phase10.arcade.sendInviteBtn': 'Invite',
  'phase10.arcade.incomingFriendInvites': 'Friend Invites Waiting for You',
  'phase10.arcade.openPublicRounds': 'Open Public Rounds',
  'phase10.arcade.activeFriendsRounds': 'Active Friends Rounds',
  'phase10.arcade.noFocusedRound': 'Pick an open round or create a new table now!',
  'phase10.arcade.noOpenRounds': 'No open rounds in this mode right now.',
  'phase10.arcade.noOpenRoundsHint': 'Create a new table or use Quick Random Join to start playing!',
  'phase10.arcade.youJoinedBtn': 'Joined • View',
  'phase10.arcade.watchRoundBtn': 'View Round',
  'phase10.arcade.liveRoomsPlaying': 'Live Voice Rooms Playing Now',
  'phase10.arcade.openArcadeShort': 'Games Arcade',
  'phase10.arcade.rewardsNote': 'Temporary Badges + Bag Gifts for Weekly Top 3',
  'phase10.arcade.openPodiumSlot': 'Spot open — compete this week!',
  'phase10.arcade.globalLeaderboardTitle': 'Global Games Arcade Leaderboard',
  'phase10.arcade.loadError': 'Unable to load arcade rounds right now.',
  'phase10.arcade.tabPublic': 'Public',
  'phase10.arcade.tabFriends': 'Friends',
  'phase10.arcade.tabCreate': 'New Round',
  'phase10.arcade.tabQuick': 'Quick Match',
  'phase10.arcade.tabLeaderboard': 'Leaderboard',
  'phase10.arcade.backToModes': 'All Modes',
  'phase10.arcade.rewardsIconHint': 'Weekly Honor Rewards',
  'phase10.arcade.chooseModePrompt': 'Pick a mode to jump straight in',
  'phase10.arcade.roundTypeLabel': 'Round Type',
  'phase10.arcade.noMatchingPublicRound': 'No open public round matches your selected coin range right now. Try a wider range or open a new round!',
  'phase10.arcade.autoStartWhenFull': 'Starts automatically as soon as all {{max}} players join',
  'phase10.arcade.inviteFailed': 'Invite failed — retry',
  'phase10.arcade.hubOpenPublicTitle': 'Open Public Rounds Waiting Now',
  'phase10.arcade.preSpinCountdown': 'Table full! Spinning in {{sec}}s...',
  'phase10.arcade.rematchSameRoundBtn': 'Rematch Same Round',
  'phase10.arcade.acceptRematchBtn': 'Accept Rematch ({{count}}/{{max}})',
  'phase10.arcade.rematchRequestedBanner': 'Rematch open for this group ({{count}}/{{max}} joined)',
  'phase10.arcade.rematchInviteBadge': 'Rematch Invite',
  'phase10.arcade.closeResultBtn': 'Close Result',
  'phase10.arcade.newRoundBtn': 'New Round Settings',

  'phase10.homeShelf.title': 'Games Arcade · Spin Wheel',
  'phase10.homeShelf.subtitle': 'Join open coin tables, random match 100–500, or challenge friends.',
  'phase10.homeShelf.openArcade': 'Open Arcade',
  'phase10.homeShelf.openTable': 'Open Table',
  'phase10.homeShelf.joinNow': 'Join Table',
  'phase10.homeShelf.quickTitle': 'Quick Random Join',
  'phase10.homeShelf.quickRange': '100 – 500 Coins Range',
  'phase10.homeShelf.quickAction': 'Match Me',
  'phase10.homeShelf.friendsTitle': 'Private Table',
  'phase10.homeShelf.friendsDesc': 'Invite friends with code & link',
  'phase10.homeShelf.createTable': 'Create Table',
  'phase10.homeShelf.honorTag': 'Honor Podium',
  'phase10.homeShelf.viewBoard': 'Leaderboard',

  'phase10.admin.title': 'Games Arcade & Honor Rewards',
  'phase10.admin.subtitle': 'Configure weekly Top 3 temporary badges, gift bag rewards, podium banners, and distribute awards.',
  'phase10.admin.manageBannersBtn': 'Visual Banners (games.arcade.banner & home.explore)',
  'phase10.admin.openArcadeBtn': 'Open /games',
  'phase10.admin.configSectionTitle': 'Weekly Honor Podium Banner & Top 3 Rewards',
  'phase10.admin.saveSettingsBtn': 'Save Settings',
  'phase10.admin.bannerTitleArLabel': 'Honor Banner Title (Arabic)',
  'phase10.admin.bannerTitleEnLabel': 'Honor Banner Title (English)',
  'phase10.admin.tempBadgeLabel': 'Temporary Store Badge',
  'phase10.admin.noBadgeOption': '— No Badge —',
  'phase10.admin.badgeDaysLabel': 'Badge Duration (1–30 days)',
  'phase10.admin.bagGiftLabel': 'Gift Bag Reward',
  'phase10.admin.noGiftOption': '— No Bag Gift —',
  'phase10.admin.giftQtyLabel': 'Bag Gift Quantity (1–100)',
  'phase10.admin.podiumPreviewTitle': 'Current 7-Day Honor Podium & Distribution',
  'phase10.admin.noPodiumPlayers': 'No eligible leaderboard winners in the current 7-day window yet.',
  'phase10.admin.distributionNoteLabel': 'Distribution Audit Note (optional)',
  'phase10.admin.distributionNotePlaceholder': 'Weekly Spin Wheel honor distribution...',
  'phase10.admin.distributeBtn': 'Distribute Weekly Honor Rewards',
  'phase10.admin.confirmDistributeText': 'Grant configured badges & bag gifts to Top 3 now?',
  'phase10.admin.historyTitle': 'Reward Distribution Log',
  'phase10.admin.noDistributions': 'No distributions recorded yet.',
  'phase10.admin.leaderboardTop15': '7-Day Eligible Leaderboard (Top 15)',
  'phase10.admin.loadError': 'Failed to load games arcade settings',
  'phase10.admin.savedSuccess': 'Arcade honor rewards updated',
  'phase10.admin.saveError': 'Could not save reward settings',
  'phase10.admin.distributeSuccess': 'Weekly honor rewards distributed to {{count}} top players',
  'phase10.admin.distributeError': 'Failed to distribute rewards',
};

const AR = {
  's4.admin.layout.nav.games': 'صالة الألعاب والمكافآت',
  'phase10.spin.minimize': 'تصغير',
  'phase10.spin.backToWheel': 'العودة للعجلة',
  'phase10.spin.spectatorOnlyNote': 'وضع المشاهدة فقط (حساب إداري)',

  'phase10.arcade.eyebrow': 'طاولات التحدي بالعملات',
  'phase10.arcade.pageTitle': 'صالة ألعاب فامو — عجلة الحظ ولوحة الشرف',
  'phase10.arcade.title': 'صالة ألعاب فامو',
  'phase10.arcade.subtitle': 'العب عجلة الحظ في الوضع العام أو ادعُ أصدقاءك لجولة خاصة وتصدّر لوحة الشرف الأسبوعية.',
  'phase10.arcade.coins': 'عملة',
  'phase10.arcade.publicMode': 'الوضع العام',
  'phase10.arcade.friendsMode': 'وضع الأصدقاء',
  'phase10.arcade.createPublicRound': 'افتح جولة عامة جديدة',
  'phase10.arcade.createFriendsRound': 'إنشاء جولة أصدقاء',
  'phase10.arcade.setupPublicTitle': 'إعداد جولة عامة جديدة',
  'phase10.arcade.setupFriendsTitle': 'إعداد جولة أصدقاء خاصة',
  'phase10.arcade.publicRoundCreated': 'تم فتح الجولة في الوضع العام ويمكن للجميع الانضمام الآن!',
  'phase10.arcade.friendsRoundCreated': 'تم إنشاء جولة الأصدقاء! شارك الكود أو أرسل دعوة مباشرة.',
  'phase10.arcade.quickJoinBadge': 'دخول فوري',
  'phase10.arcade.quickJoinTitle': 'الالتحاق العشوائي السريع',
  'phase10.arcade.quickJoinDesc': 'حدد نطاق قيمة الاشتراك وسنُدخلك فوراً في أول جولة مناسبة لك.',
  'phase10.arcade.quickJoinBtn': 'التحاق عشوائي الآن',
  'phase10.arcade.quickJoinedExisting': 'تم إدخالك في جولة مناسبة فوراً!',
  'phase10.arcade.quickCreatedNew': 'تم فتح جولة جديدة في نطاقك السعري وبانتظار اللاعبين.',
  'phase10.arcade.fromCoins': 'من',
  'phase10.arcade.toCoins': 'إلى',
  'phase10.arcade.joinByCodeTitle': 'انضمام بكود جولة الأصدقاء',
  'phase10.arcade.joinByCodeDesc': 'أدخل كود الدعوة المكون من ٦ أحرف للالتحاق بجولة صديقك فوراً.',
  'phase10.arcade.codeNotFound': 'لم يتم العثور على جولة بهذا الكود أو أنها انتهت.',
  'phase10.arcade.inviteCodeLabel': 'كود الدعوة:',
  'phase10.arcade.copyLink': 'نسخ الرابط',
  'phase10.arcade.inviteFriendsBtn': 'دعوة أصدقاء',
  'phase10.arcade.inviteFriendsTitle': 'دعوة الأصدقاء لجولة العجلة',
  'phase10.arcade.searchFriendsPlaceholder': 'ابحث بالاسم أو المعرف...',
  'phase10.arcade.noFriendsFound': 'لا توجد نتائج مطابقة.',
  'phase10.arcade.invitedBtn': 'تمت الدعوة ✓',
  'phase10.arcade.sendInviteBtn': 'دعوة',
  'phase10.arcade.incomingFriendInvites': 'دعوات أصدقاء بانتظارك',
  'phase10.arcade.openPublicRounds': 'الجولات العامة المتاحة للانضمام',
  'phase10.arcade.activeFriendsRounds': 'جولات الأصدقاء النشطة',
  'phase10.arcade.noFocusedRound': 'اختر جولة مفتوحة أو افتح جولة جديدة الآن!',
  'phase10.arcade.noOpenRounds': 'لا توجد جولات مفتوحة حالياً في هذا الوضع.',
  'phase10.arcade.noOpenRoundsHint': 'افتح جولة جديدة أو استخدم الالتحاق العشوائي ليبدأ التحدي!',
  'phase10.arcade.youJoinedBtn': 'أنت منضم • عرض',
  'phase10.arcade.watchRoundBtn': 'متابعة الجولة',
  'phase10.arcade.liveRoomsPlaying': 'غرف صوتية تلعب الآن',
  'phase10.arcade.openArcadeShort': 'صالة الألعاب',
  'phase10.arcade.rewardsNote': 'شارات مؤقتة + هدايا حقيبة لأوائل الترتيب',
  'phase10.arcade.openPodiumSlot': 'المركز متاح — تنافس هذا الأسبوع!',
  'phase10.arcade.globalLeaderboardTitle': 'الليدربورد العام لألعاب فامو',
  'phase10.arcade.loadError': 'تعذر تحميل جولات اللعب.',
  'phase10.arcade.tabPublic': 'الوضع العام',
  'phase10.arcade.tabFriends': 'الأصدقاء',
  'phase10.arcade.tabCreate': 'جولة جديدة',
  'phase10.arcade.tabQuick': 'عشوائي سريع',
  'phase10.arcade.tabLeaderboard': 'المتصدرون',
  'phase10.arcade.backToModes': 'كل الأوضاع',
  'phase10.arcade.rewardsIconHint': 'جوائز لوحة الشرف الأسبوعية',
  'phase10.arcade.chooseModePrompt': 'اختر طريقة اللعب للبدء مباشرة دون تشتت',
  'phase10.arcade.roundTypeLabel': 'نوع الجولة',
  'phase10.arcade.noMatchingPublicRound': 'لا توجد جولة عامة تنتظر لاعبين ضمن القيمة المحددة حالياً — جرّب توسيع النطاق أو افتح جولة جديدة',
  'phase10.arcade.autoStartWhenFull': 'تبدأ الجولة تلقائياً فور اكتمال عدد اللاعبين ({{max}})',
  'phase10.arcade.inviteFailed': 'تعذّر الإرسال — أعد المحاولة',
  'phase10.arcade.hubOpenPublicTitle': 'جولات عامة مفتوحة تنتظر لاعبين الآن',
  'phase10.arcade.preSpinCountdown': 'اكتمل العدد! تبدأ العجلة خلال {{sec}} ث...',
  'phase10.arcade.rematchSameRoundBtn': 'طلب إعادة نفس الجولة',
  'phase10.arcade.acceptRematchBtn': 'قبول إعادة الجولة ({{count}}/{{max}})',
  'phase10.arcade.rematchRequestedBanner': 'طلب إعادة نفس الجولة متاح ({{count}}/{{max}} انضموا)',
  'phase10.arcade.rematchInviteBadge': 'دعوة إعادة نفس الجولة',
  'phase10.arcade.closeResultBtn': 'إغلاق النتيجة',
  'phase10.arcade.newRoundBtn': 'جولة بإعدادات جديدة',

  'phase10.homeShelf.title': 'صالة الألعاب · عجلة الحظ',
  'phase10.homeShelf.subtitle': 'انضم لطاولات العملات المفتوحة أو التوافق السريع ١٠٠–٥٠٠ أو تحدَّ أصدقاءك.',
  'phase10.homeShelf.openArcade': 'افتح الصالة',
  'phase10.homeShelf.openTable': 'طاولة مفتوحة',
  'phase10.homeShelf.joinNow': 'انضم الآن',
  'phase10.homeShelf.quickTitle': 'التحاق عشوائي سريع',
  'phase10.homeShelf.quickRange': 'نطاق ١٠٠ – ٥٠٠ عملة',
  'phase10.homeShelf.quickAction': 'أدخلني جولة',
  'phase10.homeShelf.friendsTitle': 'طاولة أصدقاء',
  'phase10.homeShelf.friendsDesc': 'ادعُ أصدقاءك بالكود أو الرابط',
  'phase10.homeShelf.createTable': 'أنشئ جولة',
  'phase10.homeShelf.honorTag': 'لوحة الشرف',
  'phase10.homeShelf.viewBoard': 'المتصدرون',

  'phase10.admin.title': 'صالة الألعاب والمكافآت',
  'phase10.admin.subtitle': 'ضبط الشارات المؤقتة وهدايا الحقيبة وعناوين لوحة الشرف الأسبوعية وتوزيع الجوائز على المراكز الثلاثة الأولى.',
  'phase10.admin.manageBannersBtn': 'بانرات المحتوى المرئي (games.arcade.banner و home.explore)',
  'phase10.admin.openArcadeBtn': 'فتح صالة /games',
  'phase10.admin.configSectionTitle': 'عنوان لوحة الشرف الأسبوعية وجوائز المراكز الثلاثة الأولى',
  'phase10.admin.saveSettingsBtn': 'حفظ الإعدادات',
  'phase10.admin.bannerTitleArLabel': 'عنوان لوحة الشرف (عربي)',
  'phase10.admin.bannerTitleEnLabel': 'عنوان لوحة الشرف (إنجليزي)',
  'phase10.admin.tempBadgeLabel': 'شارة المتجر المؤقتة',
  'phase10.admin.noBadgeOption': '— بدون شارة —',
  'phase10.admin.badgeDaysLabel': 'مدة صلاحية الشارة (١–٣٠ يوماً)',
  'phase10.admin.bagGiftLabel': 'هدية الحقيبة',
  'phase10.admin.noGiftOption': '— بدون هدية حقيبة —',
  'phase10.admin.giftQtyLabel': 'عدد هدايا الحقيبة (١–١٠٠)',
  'phase10.admin.podiumPreviewTitle': 'أوائل لوحة الشرف (آخر ٧ أيام) وتوزيع المكافآت',
  'phase10.admin.noPodiumPlayers': 'لا يوجد فائزون مؤهلون خلال السبعة أيام الحالية بعد.',
  'phase10.admin.distributionNoteLabel': 'ملاحظة سجل التوزيع (اختياري)',
  'phase10.admin.distributionNotePlaceholder': 'توزيع جوائز لوحة شرف عجلة الحظ الأسبوعية...',
  'phase10.admin.distributeBtn': 'توزيع مكافآت الشرف الأسبوعية الآن',
  'phase10.admin.confirmDistributeText': 'هل تريد منح الشارات المؤقتة وهدايا الحقيبة لأوائل الثلاثة الآن؟',
  'phase10.admin.historyTitle': 'سجل توزيع المكافآت',
  'phase10.admin.noDistributions': 'لم يتم تسجيل أي عمليات توزيع بعد.',
  'phase10.admin.leaderboardTop15': 'المتصدرون المؤهلون خلال ٧ أيام (أعلى ١٥)',
  'phase10.admin.loadError': 'تعذر تحميل إعدادات صالة الألعاب',
  'phase10.admin.savedSuccess': 'تم تحديث جوائز لوحة شرف الألعاب بنجاح',
  'phase10.admin.saveError': 'تعذر حفظ إعدادات المكافآت',
  'phase10.admin.distributeSuccess': 'تم توزيع المكافآت الأسبوعية على {{count}} من أوائل الترتيب',
  'phase10.admin.distributeError': 'تعذر توزيع المكافآت الأسبوعية',
};

function deepSet(obj, dottedKey, value) {
  const parts = dottedKey.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const p = parts[i];
    if (!cur[p] || typeof cur[p] !== 'object' || Array.isArray(cur[p])) {
      cur[p] = {};
    }
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function collectLeafKeys(obj, prefix = '', out = []) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) out.push(prefix);
    return out;
  }
  for (const key of Object.keys(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (obj[key] !== null && typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
      collectLeafKeys(obj[key], next, out);
    } else {
      out.push(next);
    }
  }
  return out;
}

function scanPhase10Keys(dir, out = new Set()) {
  const re = /(?:phase10|s4\.admin\.layout\.nav\.games)(?:\.[a-zA-Z0-9_]+)*/g;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scanPhase10Keys(full, out);
    else if (/\.(js|jsx)$/.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      for (const m of content.matchAll(re)) {
        if (m[0] === 'phase10' || m[0].startsWith('phase10.') || m[0] === 's4.admin.layout.nav.games') {
          if (m[0] !== 'phase10') out.add(m[0]);
        }
      }
    }
  }
  return out;
}

function main() {
  const enKeys = Object.keys(EN).sort();
  const arKeys = Object.keys(AR).sort();
  if (JSON.stringify(enKeys) !== JSON.stringify(arKeys)) {
    throw new Error('EN and AR key sets differ');
  }

  const usedKeys = scanPhase10Keys(SRC_DIR);
  const missingFromDict = [...usedKeys].filter((k) => !EN[k]);
  if (missingFromDict.length > 0) {
    throw new Error(`Missing keys in EN/AR dicts: ${JSON.stringify(missingFromDict)}`);
  }

  const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).sort();
  if (files.length !== 21) {
    throw new Error(`Expected 21 locale files, got ${files.length}`);
  }

  const leafCounts = new Map();
  let baseline = null;

  for (const file of files) {
    const lang = path.basename(file, '.json');
    const filePath = path.join(LOCALES_DIR, file);
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const dict = lang === 'ar' ? AR : EN;

    for (const k of enKeys) {
      deepSet(data, k, dict[k]);
    }

    fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

    const leaves = collectLeafKeys(JSON.parse(fs.readFileSync(filePath, 'utf8'))).sort();
    leafCounts.set(lang, leaves.length);
    if (!baseline) {
      baseline = { lang, leaves };
    } else {
      const baseSet = new Set(baseline.leaves);
      const curSet = new Set(leaves);
      const miss = baseline.leaves.filter((k) => !curSet.has(k));
      const extra = leaves.filter((k) => !baseSet.has(k));
      if (miss.length || extra.length) {
        throw new Error(`Parity failed for ${lang}: miss=${miss} extra=${extra}`);
      }
    }
  }

  const uniqueCounts = [...new Set(leafCounts.values())];
  if (uniqueCounts.length !== 1) {
    throw new Error(`Mismatch leaf counts: ${JSON.stringify(Object.fromEntries(leafCounts))}`);
  }

  console.log(`Synced ${enKeys.length} Phase 10 keys across ${files.length} locales (${uniqueCounts[0]} leaves each).`);
}

main();
