import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const ARAB_COUNTRY_CODES = new Set([
  'EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'LB', 'PS', 'SY', 'IQ', 'MA', 'DZ', 'TN', 'LY', 'SD', 'YE',
]);

type ReplyLang = 'ar' | 'nb' | 'sv' | 'tr' | 'en';
type DetectedLang = 'ar' | 'scandi' | 'tr' | 'fr' | 'de' | 'other_foreign' | 'en';

interface ChatMsg {
  sender: 'user' | 'peer';
  body: string;
  kind?: string;
}

interface PersonaCard {
  player_id: string;
  display_name: string;
  gender: string;
  age: number;
  country_code: string;
  city: string;
  marital_status: string;
  looking_for: string;
  bio: string;
  interests: string[];
  icebreaker_question: string;
  icebreaker_answer: string;
}

interface UserCard {
  display_name?: string;
  gender?: string;
  age?: number;
  country_code?: string;
  city?: string;
  bio?: string;
  interests?: string[];
}

interface AiContext {
  ok: boolean;
  skipped: string | null;
  is_welcome_turn?: boolean;
  latest_message_id?: number | null;
  peer_reply_count: number;
  wrap_up_turn: boolean;
  peer: PersonaCard;
  user_card: UserCard;
  messages: ChatMsg[];
}

interface LanguagePlan {
  replyLang: ReplyLang;
  ununderstoodForeign: boolean;
  detectedUserLang: DetectedLang | null;
  isArabPersona: boolean;
  dialectHint: string;
  nativeLangLabel: string;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cleanSecret(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function isPersonaArab(peer: PersonaCard): boolean {
  const cc = (peer.country_code || '').toUpperCase();
  if (ARAB_COUNTRY_CODES.has(cc)) return true;
  if (/[\u0600-\u06FF]/.test(`${peer.display_name || ''} ${peer.bio || ''}`)) return true;
  if (
    /\b(al-|el-|mansour|mansoor|harbi|haddad|idrissi|khoury|nouri|masri|sayed|qahtani|benali|nassar|tarek|hana|laila|reem|yasmin|salma|maya|dina|omar|faisal|zaid|youssef|karim)\b/i.test(
      peer.display_name || ''
    )
  ) {
    return true;
  }
  return false;
}

function detectUserMessageLang(text: string): DetectedLang {
  const s = (text || '').trim();
  if (!s) return 'en';
  if (/[\u0600-\u06FF]/.test(s)) return 'ar';
  if (
    /[æøåäöÆØÅÄÖ]/.test(s) ||
    /\b(hei|hallo|hvordan|hva|hyggelig|deg|jeg|takk|liker|gjør|har|vil|kan|skal|med|på|hej|mår|tack|bor|svenska|norsk)\b/i.test(
      s
    )
  ) {
    return 'scandi';
  }
  if (
    /[ğüşöçıİ]/.test(s) ||
    /\b(merhaba|selam|nasılsın|nasilsin|iyiyim|nerelisin|teşekkür)\b/i.test(s)
  ) {
    return 'tr';
  }
  if (/[\u0400-\u04FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0900-\u097F]/.test(s)) {
    return 'other_foreign';
  }
  if (/\b(bonjour|salut|ça va|comment tu|merci beaucoup)\b/i.test(s)) {
    return 'fr';
  }
  if (/\b(wie geht|danke schön|ich heiße)\b/i.test(s)) {
    return 'de';
  }
  return 'en';
}

function resolvePersonaLanguagePlan(
  peer: PersonaCard,
  messages: ChatMsg[],
  userCard: UserCard,
  isWelcomeTurn: boolean
): LanguagePlan {
  const arabPersona = isPersonaArab(peer);
  const peerCc = (peer.country_code || '').toUpperCase();
  const userCc = (userCard.country_code || '').toUpperCase();

  let dialectHint = 'natural everyday polite Modern Arabic (warm casual chat style, never stiff textbook wording)';
  if (peerCc === 'EG') {
    dialectHint = 'light friendly Egyptian conversational Arabic (عامية مصرية مهذبة وخفيفة جداً مثل المحادثات اليومية)';
  } else if (['SA', 'AE', 'KW', 'QA', 'BH', 'OM'].includes(peerCc)) {
    dialectHint = 'warm polite Gulf / Saudi white Arabic dialect (لهجة بيضاء خليجية مهذبة وطبيعية)';
  } else if (['LB', 'JO', 'PS', 'SY'].includes(peerCc)) {
    dialectHint = 'warm polite Levantine white Arabic dialect (لهجة بيضاء شامية لطيفة وطبيعية)';
  }

  let nativeLangLabel = 'English';
  if (arabPersona) nativeLangLabel = 'Arabic';
  else if (peerCc === 'NO') nativeLangLabel = 'Norwegian';
  else if (peerCc === 'SE') nativeLangLabel = 'Swedish';
  else if (peerCc === 'DK') nativeLangLabel = 'Danish';
  else if (peerCc === 'TR') nativeLangLabel = 'Turkish';
  else if (peerCc === 'DE') nativeLangLabel = 'German';

  const userMsgs = messages.filter((m) => m.sender === 'user').map((m) => m.body.trim()).filter(Boolean);
  const latestUserMsg = userMsgs[userMsgs.length - 1] || '';

  if (isWelcomeTurn || !latestUserMsg) {
    let replyLang: ReplyLang = 'en';
    const userIsArab =
      ARAB_COUNTRY_CODES.has(userCc) || /[\u0600-\u06FF]/.test(userCard.display_name || '');
    if (arabPersona && userIsArab) {
      replyLang = 'ar';
    } else if (!arabPersona && peerCc === 'NO' && ['NO', 'SE', 'DK'].includes(userCc)) {
      replyLang = 'nb';
    } else if (!arabPersona && peerCc === 'SE' && ['NO', 'SE', 'DK'].includes(userCc)) {
      replyLang = 'sv';
    }
    return {
      replyLang,
      ununderstoodForeign: false,
      detectedUserLang: null,
      isArabPersona: arabPersona,
      dialectHint,
      nativeLangLabel,
    };
  }

  const detected = detectUserMessageLang(latestUserMsg);

  if (arabPersona) {
    if (detected === 'ar') {
      return {
        replyLang: 'ar',
        ununderstoodForeign: false,
        detectedUserLang: detected,
        isArabPersona: true,
        dialectHint,
        nativeLangLabel,
      };
    }
    if (
      detected === 'en' ||
      (detected === 'de' && peerCc === 'DE') ||
      (detected === 'fr' && ['MA', 'DZ', 'TN', 'LB', 'FR'].includes(peerCc))
    ) {
      return {
        replyLang: 'en',
        ununderstoodForeign: false,
        detectedUserLang: detected,
        isArabPersona: true,
        dialectHint,
        nativeLangLabel,
      };
    }
    // Unsupported foreign language for an Arab persona
    const userHasPriorArabic = userMsgs.some((m) => /[\u0600-\u06FF]/.test(m));
    return {
      replyLang: userHasPriorArabic || ARAB_COUNTRY_CODES.has(userCc) ? 'ar' : 'en',
      ununderstoodForeign: true,
      detectedUserLang: detected,
      isArabPersona: true,
      dialectHint,
      nativeLangLabel,
    };
  }

  // Non-Arab persona: NEVER speaks Arabic!
  if (detected === 'en') {
    return {
      replyLang: 'en',
      ununderstoodForeign: false,
      detectedUserLang: detected,
      isArabPersona: false,
      dialectHint,
      nativeLangLabel,
    };
  }
  if (detected === 'scandi' && ['NO', 'SE', 'DK'].includes(peerCc)) {
    return {
      replyLang: peerCc === 'SE' ? 'sv' : 'nb',
      ununderstoodForeign: false,
      detectedUserLang: detected,
      isArabPersona: false,
      dialectHint,
      nativeLangLabel,
    };
  }
  if (detected === 'tr' && peerCc === 'TR') {
    return {
      replyLang: 'tr',
      ununderstoodForeign: false,
      detectedUserLang: detected,
      isArabPersona: false,
      dialectHint,
      nativeLangLabel,
    };
  }
  if (
    (detected === 'de' && peerCc === 'DE') ||
    (detected === 'fr' && peerCc === 'FR')
  ) {
    return {
      replyLang: 'en',
      ununderstoodForeign: false,
      detectedUserLang: detected,
      isArabPersona: false,
      dialectHint,
      nativeLangLabel,
    };
  }

  // User typed Arabic or another unsupported language to a non-Arab persona -> polite language barrier
  return {
    replyLang: 'en',
    ununderstoodForeign: true,
    detectedUserLang: detected,
    isArabPersona: false,
    dialectHint,
    nativeLangLabel,
  };
}

function buildForeignLanguageBarrierReply(
  plan: LanguagePlan,
  peer: PersonaCard,
  messages: ChatMsg[]
): string {
  const previousPeerBodies = new Set(
    messages.filter((m) => m.sender === 'peer').map((m) => m.body.trim())
  );
  const peerCount = previousPeerBodies.size;
  const city = peer.city || '';

  let pool: string[];
  if (plan.isArabPersona) {
    if (plan.replyLang === 'ar') {
      pool = [
        'أهلاً! للأسف ما بفهم اللغة دي 😅 ممكن نتكلم بالعربي أو الإنجليزي؟',
        'معذرةً ما عرفتش أقرأ الرسالة دي، لو حابب نكمل بالعربي أو بالإنجليزي بيكون أسهل عليّ 😊',
        'يا هلا، أنا بتكلم عربي وإنجليزي بس — تقدر تكتب لي بأي واحد منهم؟',
      ];
    } else {
      pool = [
        'Hey! Sorry I don’t really understand that language 😅 Could we chat in English or Arabic?',
        'Oops, I can only speak Arabic and English! Mind switching to English? 😊',
      ];
    }
  } else if (plan.detectedUserLang === 'ar') {
    const langCombo =
      plan.nativeLangLabel && plan.nativeLangLabel !== 'English'
        ? `${plan.nativeLangLabel} and English`
        : 'English';
    pool = [
      `Hey! Sorry, I don't speak Arabic 😅 Do you speak English?`,
      `Haha I wish I could read Arabic! Mind texting in English? 😊`,
      `Sorry, I can't read that — I only speak ${langCombo}${city ? ` here in ${city}` : ''}. Can we chat in English?`,
      `Wait, I don't know Arabic at all 😅 Are you okay with English?`,
    ];
  } else {
    pool = [
      `Hey! Sorry, I didn't understand that language 😅 Could we chat in English?`,
      `Sorry, my skills only cover ${plan.nativeLangLabel} and English — mind switching to English? 😊`,
    ];
  }

  for (const candidate of pool) {
    if (!previousPeerBodies.has(candidate)) {
      return candidate;
    }
  }
  return pool[peerCount % pool.length];
}

function buildWrapUpReply(lang: ReplyLang, peer: PersonaCard, userCard: UserCard): string {
  const isFem = peer.gender?.toLowerCase() === 'female';
  const name = userCard.display_name ? ` ${userCard.display_name}` : '';
  if (lang === 'ar') {
    return isFem
      ? `انبسطت أوي بالكلام معاك يا${name}، مضطرة أقوم دلوقتي بس نكمل كلامنا بعدين. يومك سعيد 😊`
      : `انبسطت جداً بالكلام معاك يا${name}، مضطر أستأذن دلوقتي ونكمل كلامنا بعدين. أتمنى لك يوم جميل 😊`;
  }
  if (lang === 'nb') {
    return `Så hyggelig å prate med deg${name ? `, ${userCard.display_name}` : ''}! Jeg må løpe videre nå, men ønsker deg en fin dag 😊`;
  }
  if (lang === 'sv') {
    return `Jättekul att prata med dig${name ? `, ${userCard.display_name}` : ''}! Måste tyvärr springa iväg nu, ha en superfin dag 😊`;
  }
  if (lang === 'tr') {
    return `Seninle sohbet etmek çok güzeldi${name ? `, ${userCard.display_name}` : ''}! Şimdi çıkmam gerekiyor, kendine çok iyi bak 😊`;
  }
  return `Really enjoyed chatting with you${name ? `, ${userCard.display_name}` : ''}! Got to run for a bit now, have a lovely day 😊`;
}

function buildGeminiContents(
  messages: ChatMsg[],
  isWelcomeTurn: boolean
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  if (isWelcomeTurn || messages.length === 0) {
    return [
      {
        role: 'user',
        parts: [{ text: '(You just matched with this person a moment ago. Send your first casual natural message.)' }],
      },
    ];
  }
  const mapped: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const m of messages) {
    const text = (m.body || '').trim();
    if (!text) continue;
    const role: 'user' | 'model' = m.sender === 'peer' ? 'model' : 'user';
    if (mapped.length > 0 && mapped[mapped.length - 1].role === role) {
      mapped[mapped.length - 1].text += `\n${text}`;
    } else {
      mapped.push({ role, text });
    }
  }
  if (mapped.length > 0 && mapped[0].role === 'model') {
    mapped.unshift({ role: 'user', text: '(We just matched on Famo Crush)' });
  }
  return mapped.map((item) => ({ role: item.role, parts: [{ text: item.text }] }));
}

function sanitizeReply(raw: string, peerName: string, replyLang: ReplyLang): string {
  let txt = (raw || '').trim();
  const prefix = `${peerName}:`;
  if (txt.startsWith(prefix)) {
    txt = txt.slice(prefix.length).trim();
  }
  txt = txt.replace(/^["'«»]+|["'«»]+$/g, '').trim();
  // Defense-in-depth: never allow Arabic script in non-Arabic persona replies
  if (replyLang !== 'ar' && /[\u0600-\u06FF]/.test(txt)) {
    return '';
  }
  if (txt.length > 360) {
    txt = txt.slice(0, 357).trim() + '...';
  }
  return txt;
}

async function generateGeminiReply(
  geminiKey: string,
  plan: LanguagePlan,
  peer: PersonaCard,
  userCard: UserCard,
  messages: ChatMsg[],
  isWelcomeTurn: boolean
): Promise<string | null> {
  const isFem = peer.gender?.toLowerCase() === 'female';
  const langLabel =
    plan.replyLang === 'ar'
      ? `Arabic (${plan.dialectHint})`
      : plan.replyLang === 'nb'
        ? 'Norwegian Bokmål'
        : plan.replyLang === 'sv'
          ? 'Swedish'
          : plan.replyLang === 'tr'
            ? 'Turkish'
            : 'English';

  const grammarRule =
    plan.replyLang === 'ar'
      ? isFem
        ? 'You are a WOMAN: strictly use feminine Arabic grammar for yourself.'
        : 'You are a MAN: strictly use masculine Arabic grammar for yourself.'
      : `Your gender is ${peer.gender}.`;

  const priorPeerTexts = messages
    .filter((m) => m.sender === 'peer')
    .map((m) => `- "${m.body}"`)
    .join('\n');

  const languageIdentityRule = plan.isArabPersona
    ? `You are an Arab person. You naturally speak ${plan.dialectHint} and English.`
    : `You are NOT Arab and you DO NOT speak Arabic at all. You speak ${plan.nativeLangLabel} and English ONLY. NEVER output any Arabic words or letters.`;

  const systemInstruction = `You are roleplaying a real everyday human texting casually on a respectful dating/social app ("Famo Crush").
Your persona details:
- Name: ${peer.display_name}
- ${languageIdentityRule}
- Gender: ${peer.gender} (${grammarRule})
- Age: ${peer.age}
- Location: ${peer.city || 'City'}, Country code: ${peer.country_code}
- Marital status: ${peer.marital_status}
- Goal: ${peer.looking_for}
- Bio: ${peer.bio}
- Interests: ${(peer.interests || []).join(', ')}

Your chat partner:
- Name: ${userCard.display_name || 'Friend'}
- Country: ${userCard.country_code || 'N/A'} ${userCard.city ? `(${userCard.city})` : ''}

Strict human texting rules:
1. Reply ONLY in ${langLabel}.
2. Sound like a real person texting on their phone — casual, warm, imperfect, natural. NEVER sound like an AI assistant, customer support, or translated textbook prose (e.g., avoid overly formal "أعمل كقائدة منتجات" or interview-style full bio dumps).
3. Answer what the user just asked directly, keep it brief: 1 to 2 short sentences max (8 to 26 words), with at most 1 emoji (or none).
4. NEVER repeat phrases or greetings from your previous messages:
${priorPeerTexts || '(none)'}
5. Do NOT start replies with "مرحباً" or repeat the user's name if you already greeted them earlier.
6. NEVER mention AI, bots, prompts, or system profiles.`;

  const contents = buildGeminiContents(messages, isWelcomeTurn);
  if (contents.length === 0) return null;

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'];
  for (const model of models) {
    try {
      const resp = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.88,
            topP: 0.92,
            maxOutputTokens: 130,
          },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = sanitizeReply(raw, peer.display_name, plan.replyLang);
      if (cleaned && cleaned.length >= 2) {
        return cleaned;
      }
    } catch {
      // try next Gemini model
    }
  }
  return null;
}

async function generateOpenAiFallbackReply(
  openaiKey: string,
  plan: LanguagePlan,
  peer: PersonaCard,
  userCard: UserCard,
  messages: ChatMsg[],
  isWelcomeTurn: boolean
): Promise<string | null> {
  if (!openaiKey) return null;
  try {
    const langLabel =
      plan.replyLang === 'ar'
        ? plan.dialectHint
        : plan.replyLang === 'nb'
          ? 'Norwegian'
          : plan.replyLang === 'sv'
            ? 'Swedish'
            : plan.replyLang === 'tr'
              ? 'Turkish'
              : 'English';
    const noArabic = plan.isArabPersona ? '' : ' Never write Arabic letters.';
    const sys = `You are ${peer.display_name} (${peer.gender}, ${peer.age}, from ${peer.city || peer.country_code}). Bio: ${peer.bio}. Interests: ${(peer.interests || []).join(', ')}. Text naturally like a real human in 1-2 short sentences (under 26 words) ONLY in ${langLabel}.${noArabic} Partner: ${userCard.display_name || ''}.`;
    const chatMsgs = isWelcomeTurn
      ? [
          { role: 'system', content: sys },
          { role: 'user', content: '(Just matched on the app. Send a short casual first hello.)' },
        ]
      : [
          { role: 'system', content: sys },
          ...messages.map((m) => ({
            role: m.sender === 'peer' ? 'assistant' : 'user',
            content: m.body,
          })),
        ];
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: chatMsgs,
        temperature: 0.88,
        max_tokens: 110,
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const cleaned = sanitizeReply(
      data?.choices?.[0]?.message?.content || '',
      peer.display_name,
      plan.replyLang
    );
    return cleaned && cleaned.length >= 2 ? cleaned : null;
  } catch {
    return null;
  }
}

function buildSmartContextualFallback(
  lang: ReplyLang,
  peer: PersonaCard,
  userCard: UserCard,
  messages: ChatMsg[],
  isWelcomeTurn: boolean
): string {
  const userMsgs = messages.filter((m) => m.sender === 'user').map((m) => m.body.trim());
  const lastMsg = (userMsgs[userMsgs.length - 1] || '').toLowerCase();
  const previousPeerBodies = new Set(messages.filter((m) => m.sender === 'peer').map((m) => m.body.trim()));
  const isFem = peer.gender?.toLowerCase() === 'female';
  const city = peer.city || peer.country_code;
  const interest1 = peer.interests?.[0] || (lang === 'ar' ? 'السفر والقهوة' : 'coffee and travel');
  const peerCount = previousPeerBodies.size;
  const userName = userCard.display_name || '';

  if (isWelcomeTurn) {
    if (lang === 'ar') {
      return `أهلاً ${userName || ''} 😊 مبسوط${isFem ? 'ة' : ''} بالتطابق معك، يومك ماشي إزاي النهاردة؟`;
    }
    if (lang === 'nb') {
      return `Hei ${userName || ''}! Hyggelig å matche med deg her i ${city} — hvordan går dagen?`;
    }
    if (lang === 'sv') {
      return `Hej ${userName || ''}! Kul att vi matchade 😊 Hur är din dag i dag?`;
    }
    return `Hey ${userName || ''}! Nice matching with you 😊 How is your day going?`;
  }

  const isHowAreYou = /(كيف حالك|كيفك|اخبارك|أخبارك|عامل ايه|عاملة ايه|عامل إيه|ازيك|إزيك|شخبارك|how are you|hvordan går|hur mår|nasılsın)/i.test(lastMsg);
  const isWhereFrom = /(من وين|من أين|منين|فين|ساكن|تعيش|بلدك|مدينتك|where are you from|where do you live|hvor bor|var bor)/i.test(lastMsg);

  let pool: string[];
  if (lang === 'ar') {
    if (isHowAreYou) {
      pool = [
        `تمام الحمد لله 😊 يومي هادي شوية في ${city}، وأنت عامل إيه؟`,
        `بخير والله، استمتعت بوقت لطيف مع ${interest1} النهاردة. أخبارك إنت إيه؟`,
      ];
    } else if (isWhereFrom) {
      pool = [
        `عايش${isFem ? 'ة' : ''} في ${city} وأجوائها مريحة جداً. وأنت موجود فين حالياً؟`,
        `أنا من ${city} وبحب الهدوء والمقاهي هنا، وإنت منين؟`,
      ];
    } else {
      pool = [
        `حلو كلامك ده 😊 أنا بميل لـ ${interest1} والهدوء، إنت بتحب إيه في وقت فراغك؟`,
        `لطيف جداً! بالمناسبة لو عندك يوم إجازة فاضي بتحب تعمله إيه؟`,
        `كويس أوي ✨ هنا في ${city} الجو رايق النهاردة، بتشتغل في مجال إيه بالمناسبة؟`,
      ];
    }
  } else if (lang === 'nb') {
    pool = [
      `Alt bra her i ${city} 😊 Hvordan har dagen din vært?`,
      `Hyggelig! Jeg liker godt ${interest1}. Hva driver du med om dagen?`,
    ];
  } else if (lang === 'sv') {
    pool = [
      `Allt är bara bra här i ${city} 😊 Hur har din dag varit?`,
      `Kul att höra! Jag gillar ${interest1} på fritiden. Vad gör du helst på helgerna?`,
    ];
  } else {
    if (isHowAreYou) {
      pool = [
        `Doing pretty well here in ${city}, thanks! How's your day going?`,
        `All good today 😊 Just taking it easy — what are you up to?`,
      ];
    } else if (isWhereFrom) {
      pool = [
        `I'm based in ${city} and really like the vibe here. Where are you chatting from?`,
      ];
    } else {
      pool = [
        `Haha I like that! Mostly into ${interest1} lately — what keeps you busy?`,
        `Sounds nice 😊 What does a relaxed weekend look like for you?`,
      ];
    }
  }

  for (const candidate of pool) {
    if (!previousPeerBodies.has(candidate)) {
      return candidate;
    }
  }
  return pool[peerCount % pool.length];
}

Deno.serve(async (req: Request) => {
  const fnStartedAt = Date.now();

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const authHeader = req.headers.get('Authorization') ?? '';

    if (!authHeader.toLowerCase().startsWith('bearer ') || !serviceRoleKey) {
      return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const matchId = String(body?.matchId ?? body?.match_id ?? '').trim();
    const skipDelay = body?.skipDelay === true;

    if (!matchId) {
      return jsonResponse({ ok: false, error: 'match_id_required' }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: ctxData, error: ctxErr } = await adminClient.rpc('dating_ai_prepare_context', {
      p_match_id: matchId,
      p_user_id: user.id,
    });

    if (ctxErr) {
      return jsonResponse({ ok: false, error: ctxErr.message }, 500);
    }

    const ctx = ctxData as AiContext | null;
    if (!ctx?.ok || ctx.skipped) {
      return jsonResponse({ ok: true, skipped: ctx?.skipped || 'not_needed' });
    }

    const messages = Array.isArray(ctx.messages) ? ctx.messages : [];
    const isWelcomeTurn = Boolean(ctx.is_welcome_turn) || messages.length === 0;
    const plan = resolvePersonaLanguagePlan(ctx.peer, messages, ctx.user_card || {}, isWelcomeTurn);

    let replyText: string | null = null;
    let source = 'fallback';

    if (plan.ununderstoodForeign) {
      replyText = buildForeignLanguageBarrierReply(plan, ctx.peer, messages);
      source = 'language_barrier';
    } else if (ctx.wrap_up_turn) {
      replyText = buildWrapUpReply(plan.replyLang, ctx.peer, ctx.user_card || {});
      source = 'wrap_up';
    } else {
      const geminiKey =
        cleanSecret(Deno.env.get('GEMINI_API_KEY')) ||
        cleanSecret(Deno.env.get('GOOGLE_AI_API_KEY')) ||
        cleanSecret(Deno.env.get('GOOGLE_GENERATIVE_AI_API_KEY'));

      if (geminiKey) {
        replyText = await generateGeminiReply(
          geminiKey,
          plan,
          ctx.peer,
          ctx.user_card || {},
          messages,
          isWelcomeTurn
        );
        if (replyText) source = 'gemini';
      }

      if (!replyText) {
        const openaiKey = cleanSecret(Deno.env.get('OPENAI_API_KEY'));
        if (openaiKey) {
          replyText = await generateOpenAiFallbackReply(
            openaiKey,
            plan,
            ctx.peer,
            ctx.user_card || {},
            messages,
            isWelcomeTurn
          );
          if (replyText) source = 'openai';
        }
      }

      if (!replyText) {
        replyText = buildSmartContextualFallback(
          plan.replyLang,
          ctx.peer,
          ctx.user_card || {},
          messages,
          isWelcomeTurn
        );
        source = 'contextual_fallback';
      }
    }

    // Proportional human thumb-typing delay so replies never feel instant/robotic
    if (!skipDelay && replyText) {
      const targetTypingMs = Math.min(
        9200,
        Math.max(3600, 2200 + replyText.length * 62 + Math.floor(Math.random() * 1800))
      );
      const elapsedMs = Date.now() - fnStartedAt;
      const remainingMs = Math.max(800, targetTypingMs - elapsedMs);
      await new Promise((resolve) => setTimeout(resolve, remainingMs));
    }

    const { data: commitData, error: commitErr } = await adminClient.rpc(
      'dating_ai_commit_reply',
      {
        p_match_id: matchId,
        p_sender_player_id: ctx.peer.player_id,
        p_body: replyText,
        p_expected_last_msg_id: ctx.latest_message_id ?? null,
        p_kind: isWelcomeTurn ? 'icebreaker' : 'text',
      }
    );

    if (commitErr) {
      return jsonResponse({ ok: false, error: commitErr.message }, 500);
    }

    return jsonResponse({
      ok: true,
      source,
      lang: plan.replyLang,
      replied: !commitData?.duplicate && !commitData?.superseded,
      superseded: Boolean(commitData?.superseded),
      message_id: commitData?.message_id ?? null,
    });
  } catch (err) {
    console.error('[crush-ai-reply] error:', err);
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'internal_error' },
      500
    );
  }
});
