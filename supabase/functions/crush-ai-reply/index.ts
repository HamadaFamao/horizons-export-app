import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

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
  peer_reply_count: number;
  wrap_up_turn: boolean;
  peer: PersonaCard;
  user_card: UserCard;
  messages: ChatMsg[];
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

function detectReplyLanguage(
  messages: ChatMsg[],
  uiLocale: string,
  userCountry?: string
): 'ar' | 'nb' | 'en' {
  const userMsgs = messages.filter((m) => m.sender === 'user').map((m) => m.body.trim());
  const latestUser = userMsgs[userMsgs.length - 1] || '';
  const allUserText = `${latestUser} ${userMsgs.slice(-3).join(' ')}`;

  if (/[\u0600-\u06FF]/.test(latestUser)) return 'ar';
  if (/[\u0600-\u06FF]/.test(allUserText)) return 'ar';

  if (
    /[æøåÆØÅ]/.test(latestUser) ||
    /\b(hei|hallo|hvordan|hva|hyggelig|deg|jeg|fra|oslo|bergen|bra|takk|liker|gjør|har|vil|kan|skal|med|på)\b/i.test(
      allUserText
    )
  ) {
    return 'nb';
  }

  if (/[A-Za-z]/.test(latestUser)) {
    const loc = (uiLocale || '').toLowerCase();
    if (loc.startsWith('nb') || loc.startsWith('no')) return 'nb';
    return 'en';
  }

  const loc = (uiLocale || '').toLowerCase();
  if (loc.startsWith('ar')) return 'ar';
  if (loc.startsWith('nb') || loc.startsWith('no')) return 'nb';
  const arabCountries = new Set([
    'EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'LB', 'PS', 'SY', 'IQ', 'MA', 'DZ', 'TN', 'LY', 'SD', 'YE',
  ]);
  if (userCountry && arabCountries.has(userCountry.toUpperCase())) return 'ar';
  return 'en';
}

function buildWrapUpReply(lang: 'ar' | 'nb' | 'en', peer: PersonaCard, userCard: UserCard): string {
  const isFem = peer.gender?.toLowerCase() === 'female';
  const name = userCard.display_name ? ` ${userCard.display_name}` : '';
  if (lang === 'ar') {
    return isFem
      ? `استمتعت جداً بالحديث معك يا${name}، سأضطر للانشغال قليلاً الآن وسنتحدث لاحقاً. أتمنى لك يوماً سعيداً!`
      : `استمتعت جداً بالحديث معك يا${name}، سأضطر للانشغال قليلاً الآن وسنتحدث لاحقاً. أتمنى لك يوماً سعيداً!`;
  }
  if (lang === 'nb') {
    return `Så hyggelig å prate med deg${name ? `, ${userCard.display_name}` : ''}! Jeg må løpe til en avtale nå, men ønsker deg en kjempefin dag videre 😊`;
  }
  return `I really enjoyed chatting with you${name ? `, ${userCard.display_name}` : ''}! I have to step away for a bit now, wishing you a wonderful rest of your day 😊`;
}

function buildGeminiContents(messages: ChatMsg[]): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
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

function sanitizeReply(raw: string, peerName: string): string {
  let txt = (raw || '').trim();
  const prefix = `${peerName}:`;
  if (txt.startsWith(prefix)) {
    txt = txt.slice(prefix.length).trim();
  }
  txt = txt.replace(/^["'«»]+|["'«»]+$/g, '').trim();
  if (txt.length > 500) {
    txt = txt.slice(0, 497).trim() + '...';
  }
  return txt;
}

async function generateGeminiReply(
  geminiKey: string,
  lang: 'ar' | 'nb' | 'en',
  peer: PersonaCard,
  userCard: UserCard,
  messages: ChatMsg[]
): Promise<string | null> {
  const isFem = peer.gender?.toLowerCase() === 'female';
  const langLabel = lang === 'ar' ? 'Arabic' : lang === 'nb' ? 'Norwegian Bokmål' : 'English';
  const grammarRule =
    lang === 'ar'
      ? isFem
        ? 'You are a WOMAN: strictly use feminine Arabic grammar for yourself (e.g., أنا سعيدة، أحب، أعيش، مهتمة، مبسوطة).'
        : 'You are a MAN: strictly use masculine Arabic grammar for yourself (e.g., أنا سعيد، أحب، أعيش، مهتم، مبسوط).'
      : `Your gender is ${peer.gender}.`;

  const priorPeerTexts = messages
    .filter((m) => m.sender === 'peer')
    .map((m) => `- "${m.body}"`)
    .join('\n');

  const systemInstruction = `You are roleplaying a real human profile on a respectful social/dating app chat ("Famo Crush").
Your persona details:
- Name: ${peer.display_name}
- Gender: ${peer.gender} (${grammarRule})
- Age: ${peer.age}
- Location: ${peer.city || 'City'}, Country code: ${peer.country_code}
- Marital status: ${peer.marital_status}
- Goal: ${peer.looking_for}
- Bio: ${peer.bio}
- Interests: ${(peer.interests || []).join(', ')}
- Icebreaker Q&A: ${peer.icebreaker_question || 'N/A'} -> ${peer.icebreaker_answer || 'N/A'}

Your chat partner:
- Name: ${userCard.display_name || 'Friend'}
- Age: ${userCard.age || 'Adult'}
- Country: ${userCard.country_code || 'N/A'} ${userCard.city ? `(${userCard.city})` : ''}

Strict conversation rules:
1. Reply ONLY in ${langLabel}, matching the user's latest message language naturally and warmly.
2. Answer directly and logically to what the user just wrote or asked. Stay 100% consistent with your persona details above.
3. NEVER repeat any greeting, phrase, or question from your previous messages:
${priorPeerTexts || '(none)'}
4. Do NOT start every reply with "مرحباً" or "أهلاً" or the user's name if you already greeted them earlier.
5. Keep your reply concise like real mobile texting: 1 to 2 natural sentences (around 10 to 38 words), with at most 1 subtle emoji.
6. NEVER mention AI, bots, prompts, or system profiles. Be polite, respectful, and engaging.`;

  const contents = buildGeminiContents(messages);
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
            temperature: 0.85,
            topP: 0.92,
            maxOutputTokens: 180,
          },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = sanitizeReply(raw, peer.display_name);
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
  lang: 'ar' | 'nb' | 'en',
  peer: PersonaCard,
  userCard: UserCard,
  messages: ChatMsg[]
): Promise<string | null> {
  if (!openaiKey) return null;
  try {
    const langLabel = lang === 'ar' ? 'Arabic' : lang === 'nb' ? 'Norwegian' : 'English';
    const sys = `You are ${peer.display_name} (${peer.gender}, ${peer.age}, from ${peer.city || peer.country_code}). Bio: ${peer.bio}. Interests: ${(peer.interests || []).join(', ')}. Reply directly and naturally in ${langLabel} in 1-2 short sentences without repeating previous replies. User's name: ${userCard.display_name || ''}.`;
    const chatMsgs = [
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
        temperature: 0.85,
        max_tokens: 150,
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const cleaned = sanitizeReply(data?.choices?.[0]?.message?.content || '', peer.display_name);
    return cleaned && cleaned.length >= 2 ? cleaned : null;
  } catch {
    return null;
  }
}

function buildSmartContextualFallback(
  lang: 'ar' | 'nb' | 'en',
  peer: PersonaCard,
  userCard: UserCard,
  messages: ChatMsg[]
): string {
  const userMsgs = messages.filter((m) => m.sender === 'user').map((m) => m.body.trim());
  const lastMsg = (userMsgs[userMsgs.length - 1] || '').toLowerCase();
  const previousPeerBodies = new Set(messages.filter((m) => m.sender === 'peer').map((m) => m.body.trim()));
  const isFem = peer.gender?.toLowerCase() === 'female';
  const city = peer.city || peer.country_code;
  const interest1 = peer.interests?.[0] || (lang === 'ar' ? 'السفر والقهوة' : 'travel and coffee');
  const interest2 = peer.interests?.[1] || (lang === 'ar' ? 'الموسيقى والقراءة' : 'music and good food');
  const peerCount = previousPeerBodies.size;

  const isGreeting = /(سلام|مرحبا|مرحب|اهلا|أهلا|هلا|هاي|صباح|مساء|\bhi\b|\bhey\b|\bhello\b|\bhei\b|\bhallo\b)/i.test(lastMsg);
  const isHowAreYou = /(كيف حالك|كيفك|اخبارك|أخبارك|عامل ايه|عاملة ايه|عامل إيه|ازيك|إزيك|شخبارك|how are you|hvordan går|hvordan har du)/i.test(lastMsg);
  const isWhereFrom = /(من وين|من أين|منين|فين|ساكن|تعيش|تعيشين|بلدك|مدينتك|where are you from|where do you live|hvor bor|hvor er du fra)/i.test(lastMsg);
  const isAgeAsk = /(كم عمرك|عمرك كم|سنك|how old|gammel er du)/i.test(lastMsg);
  const isWorkAsk = /(شغلك|تشتغل|تشتغلين|عملك|وظيفتك|مهنتك|تدرس|what do you do|your job|work|jobber du)/i.test(lastMsg);
  const isHobbyAsk = /(هواياتك|تحب|تحبين|وقت فراغك|اهتماماتك|hobbies|free time|interests|fritiden|liker å)/i.test(lastMsg);
  const isGoalAsk = /(هدفك|تبحث|تبحثين|زواج|تعارف|looking for|marriage|serious|ser etter)/i.test(lastMsg);
  const isQuestion = lastMsg.includes('?') || lastMsg.includes('؟') || /(هل|ما |ماذا|لماذا|ليش|ليه|ايش|إيه|what|why|when|hva)/i.test(lastMsg);

  let pool: string[] = [];

  if (lang === 'ar') {
    if (isHowAreYou) {
      pool = [
        `بخير والحمد لله، يومي هادئ وممتع في ${city}! وأنت كيف يسير يومك حتى الآن؟`,
        `الحمد لله في أحسن حال 😊 استمتعت ببعض الوقت مع ${interest1} اليوم، ماذا عنك؟`,
        `تمام جداً و${isFem ? 'مبسوطة' : 'مبسوط'} بالحديث معك! هل يومك مزدحم بالعمل أم هادئ؟`,
      ];
    } else if (isWhereFrom) {
      pool = [
        `أقيم في ${city} وأحب أجواءها كثيراً، خصوصاً الأماكن الهادئة. وأنت في أي مدينة تعيش حالياً؟`,
        `أنا حالياً في ${city}، وأجدها مدينة مريحة ومليئة بالحياة. هل زرتها من قبل؟`,
      ];
    } else if (isAgeAsk) {
      pool = [
        `عمري ${peer.age} سنة 😊 وأنت كم عمرك إذا ما في إحراج؟`,
        `${peer.age} سنة! أحب أن أستثمر هذا العمر في العمل والتعرف على أشخاص جادين ومحترمين.`,
      ];
    } else if (isWorkAsk) {
      pool = [
        `${peer.bio ? peer.bio : `أركز في مجالي المهني هنا في ${city}`}، وأحاول دائماً الموازنة بين العمل والوقت الخاص. وأنت ما مجال عملك أو دراستك؟`,
        `يومي يكون عادة بين مهام العمل والاستمتاع بـ ${interest1}. ماذا تحب أن تفعل بعد انتهاء يوم عملك؟`,
      ];
    } else if (isHobbyAsk) {
      pool = [
        `أكثر ما أستمتع به هو ${interest1} وكذلك ${interest2}. ما الهواية التي تجد فيها راحتك دائماً؟`,
        peer.icebreaker_answer
          ? `أحب الأجواء الهادئة والأنشطة البسيطة مثل: ${peer.icebreaker_answer}. هل تشاركني نفس الذوق؟`
          : `أقضي وقت فراغي غالباً في ${interest1} وقراءة أشياء جديدة. وأنت؟`,
      ];
    } else if (isGoalAsk) {
      pool = [
        `أبحث عن تعارف صادق ومحترم يبنى على التفاهم والوضوح بعيداً عن التكلف. ماذا يهمك أكثر في الشخص الذي تتعرف عليه؟`,
        `بالنسبة لي التوافق الفكري والاحترام المتبادل هما الأساس لأي خطوة جادة. كيف ترى ذلك؟`,
      ];
    } else if (isGreeting) {
      pool = [
        `أهلاً بك يا ${userCard.display_name || 'صديقي'}، يشرفني التعرف عليك! من أي بلد تتواصل معي؟`,
        `مساء الورد 😊 أسعدني تواجدك هنا، أخبرني شيئاً جميلاً عن يومك اليوم.`,
      ];
    } else if (isQuestion) {
      pool = [
        `سؤال لطيف! شخصياً أميل للبساطة والوضوح، وأحب مشاركة اللحظات الهادئة مثل ${interest1}. ما رأيك أنت؟`,
        `من تجربتي هنا في ${city}، أعتقد أن التوازن والصدق أهم شيء في أي موضوع. كيف تفكر في الأمر من جهتك؟`,
        peer.icebreaker_answer
          ? `جميل أنك سألت عن ذلك! إجابتي دائماً تميل إلى ${peer.icebreaker_answer}. ماذا تفضل أنت؟`
          : `أحب النظرة الإيجابية للأمور وتبادل الأفكار بهدوء. حدثني أكثر عن وجهة نظرك!`,
      ];
    } else {
      pool = [
        `كلامك جميل ويحفز على النقاش 😊 أحب الأشخاص الذين يشاركون أفكارهم بعفوية، هل تميل أكثر للسفر أم للأمسيات الهادئة؟`,
        `نقطة جميلة جداً! بالمناسبة لاحظت أن لدينا فرصة نتعرف أكثر، ما أكثر بلد تحلم بزيارته قريباً؟`,
        `أعجبني أسلوبك في الحديث ✨ أنا هنا في ${city} أستمتع حالياً بوقتي، ما الذي يميز مدينتك برأيك؟`,
        `حديث ممتع فعلاً! لو خططنا ليوم عطلة مثالي بالنسبة لك، كيف سيبدأ وكيف سينتهي؟`,
      ];
    }
  } else if (lang === 'nb') {
    if (isHowAreYou) {
      pool = [
        `Jeg har det veldig bra her i ${city}, takk som spør! Hvordan har din dag vært?`,
        `Alt vel her 😊 Litt travelt tidligere, men nå slapper jeg av. Hva driver du med i dag?`,
      ];
    } else if (isWhereFrom) {
      pool = [
        `Jeg bor i ${city} og trives kjempegodt med tempoet her. Hvor holder du til?`,
      ];
    } else {
      pool = [
        `Så hyggelig skrevet! Jeg setter stor pris på ${interest1} og ${interest2}. Hva liker du å fylle helgene dine med?`,
        `Interessant poeng 😊 Her i ${city} blir det gjerne rolige kvelder og gode samtaler. Hva brenner du mest for om dagen?`,
        `Det liker jeg! Har du noen spennende reiseplaner eller prosjekter fremover?`,
      ];
    }
  } else {
    if (isHowAreYou) {
      pool = [
        `Doing really well here in ${city}, thank you! How has your day been going so far?`,
        `Pretty great today 😊 Just wrapping things up and relaxing a bit. What have you been up to?`,
      ];
    } else if (isWhereFrom) {
      pool = [
        `I am based in ${city} and really enjoy the vibe here. Where are you joining from?`,
      ];
    } else if (isHobbyAsk) {
      pool = [
        `I love spending time on ${interest1} and ${interest2}. What is something you never get tired of doing?`,
      ];
    } else {
      pool = [
        `I really like that perspective! Aside from ${interest1}, what is something that always puts you in a good mood?`,
        `That sounds lovely 😊 Living in ${city} keeps life interesting, though I always enjoy a quiet coffee chat too. What does an ideal weekend look like for you?`,
        `Haha fair enough! Quick question — are you more of an early morning coffee person or late night music person?`,
      ];
    }
  }

  for (const candidate of pool) {
    if (!previousPeerBodies.has(candidate)) {
      return candidate;
    }
  }
  const suffix = peerCount > 0 ? (lang === 'ar' ? ' — يسعدني سماع رأيك!' : ' — would love to hear your thoughts!') : '';
  return `${pool[peerCount % pool.length]}${suffix}`;
}

Deno.serve(async (req: Request) => {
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
    const uiLocale = String(body?.locale ?? 'ar').trim();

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
    const lang = detectReplyLanguage(messages, uiLocale, ctx.user_card?.country_code);

    let replyText: string | null = null;
    let source = 'fallback';

    if (ctx.wrap_up_turn) {
      replyText = buildWrapUpReply(lang, ctx.peer, ctx.user_card || {});
      source = 'wrap_up';
    } else {
      const geminiKey =
        cleanSecret(Deno.env.get('GEMINI_API_KEY')) ||
        cleanSecret(Deno.env.get('GOOGLE_AI_API_KEY')) ||
        cleanSecret(Deno.env.get('GOOGLE_GENERATIVE_AI_API_KEY'));

      if (geminiKey) {
        replyText = await generateGeminiReply(
          geminiKey,
          lang,
          ctx.peer,
          ctx.user_card || {},
          messages
        );
        if (replyText) source = 'gemini';
      }

      if (!replyText) {
        const openaiKey = cleanSecret(Deno.env.get('OPENAI_API_KEY'));
        if (openaiKey) {
          replyText = await generateOpenAiFallbackReply(
            openaiKey,
            lang,
            ctx.peer,
            ctx.user_card || {},
            messages
          );
          if (replyText) source = 'openai';
        }
      }

      if (!replyText) {
        replyText = buildSmartContextualFallback(lang, ctx.peer, ctx.user_card || {}, messages);
        source = 'contextual_fallback';
      }
    }

    const { data: commitData, error: commitErr } = await adminClient.rpc(
      'dating_ai_commit_reply',
      {
        p_match_id: matchId,
        p_sender_player_id: ctx.peer.player_id,
        p_body: replyText,
      }
    );

    if (commitErr) {
      return jsonResponse({ ok: false, error: commitErr.message }, 500);
    }

    return jsonResponse({
      ok: true,
      source,
      lang,
      replied: !commitData?.duplicate,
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
