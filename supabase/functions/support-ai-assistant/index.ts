import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_AI_MESSAGES_PER_HOUR = 20;

const VALID_DEPARTMENTS = new Set([
  'account_kyc',
  'wallet_payouts',
  'agencies_partners',
  'live_rooms_studio',
  'store_ads_creators',
  'safety_reports_tech',
]);

interface AiDecision {
  reply: string;
  action: 'guide' | 'suggest_ticket' | 'auto_open_ticket' | 'log_common_issue';
  suggested_department?: string;
  suggested_priority?: 'normal' | 'high' | 'urgent';
  ticket_subject?: string;
  ai_summary?: string;
  common_issue_key?: string;
  common_issue_title?: string;
  common_issue_description?: string;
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

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const s = (raw || '').trim();
  if (!s) return null;
  const unfenced = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeDecision(parsed: Record<string, unknown> | null, fallbackDept: string): AiDecision | null {
  if (!parsed) return null;
  const reply = String(parsed.reply || '').trim();
  if (!reply) return null;
  const rawAction = String(parsed.action || 'guide').trim();
  const action: AiDecision['action'] =
    rawAction === 'suggest_ticket' || rawAction === 'auto_open_ticket' || rawAction === 'log_common_issue'
      ? rawAction
      : 'guide';
  const rawDept = String(parsed.suggested_department || '').trim();
  const rawPri = String(parsed.suggested_priority || 'normal').trim();
  return {
    reply: reply.slice(0, 2200),
    action,
    suggested_department: VALID_DEPARTMENTS.has(rawDept) ? rawDept : fallbackDept,
    suggested_priority: rawPri === 'urgent' || rawPri === 'high' ? rawPri : 'normal',
    ticket_subject: String(parsed.ticket_subject || '').trim().slice(0, 140) || undefined,
    ai_summary: String(parsed.ai_summary || '').trim().slice(0, 500) || undefined,
    common_issue_key: String(parsed.common_issue_key || '').trim().slice(0, 80) || undefined,
    common_issue_title: String(parsed.common_issue_title || '').trim().slice(0, 160) || undefined,
    common_issue_description: String(parsed.common_issue_description || '').trim().slice(0, 400) || undefined,
  };
}

function buildSystemPrompt(params: {
  language: string;
  department: string;
  accountSnapshot: Record<string, unknown>;
  configSnapshot: Record<string, unknown>;
  commonIssues: Array<Record<string, unknown>>;
}): string {
  const { language, department, accountSnapshot, configSnapshot, commonIssues } = params;
  const commonList = commonIssues.length
    ? commonIssues
        .map(
          (ci) =>
            `- key="${ci.issue_key}" | dept=${ci.department} | status=${ci.status} | reports=${ci.report_count} | title="${ci.title}"`
        )
        .join('\n')
    : '(none logged yet)';

  return `You are FAMO Official AI Support Assistant inside the FAMO social & creator app (https://getfamo.com).
Always reply in the user's message language (preferred UI locale hint: "${language}"). Be warm, clear, concise, structured, and genuinely helpful.

DEPARTMENTS:
1. account_kyc: Login, password, blue check verification (KYC requires clear ID front/back + live FAMO camera selfie), privacy & DM requests, DND mode.
2. wallet_payouts: Coins (for sending gifts, ads, store purchases) vs Gems (earned by creators from gifts & view rewards). Gem withdrawals open days ${configSnapshot.withdrawal_start_day ?? 1}-${configSnapshot.withdrawal_end_day ?? 7} of each month (1 request per user per cycle) when HQ opens the cycle. Members self-withdraw directly by picking a fixed Gem tier (min 10,000 Gems) and keeping remaining Gems safely.
3. agencies_partners: Creator Families (leaders cannot withdraw pooled member earnings; members self-withdraw; transparent ledger; 60 free weekly meeting minutes saved 48h). Self-service family creation requests are retired. To JOIN a Family: open Families & Regional Divisions (/families), browse the Daily Families Leaderboard, search by family name/code or leader, and message the leader directly or send a join request. To CREATE a new Creator Family, Certified Ad Agency, or Official Recharge Agency: open the Regional Divisions tab inside /families and contact the Regional Director for your region (or FAMO Administration) to receive an official direct onboarding invitation link. Creators/designers can collaborate with Certified Ad Agencies WITHOUT leaving their Family. Recharge Agents buy wholesale Coins (10%-25% bonus) and fulfill payout manifests. Regional Divisions oversee local territories & competitions.
4. live_rooms_studio: Posts, short videos/Reels, Live Broadcast Studio (Pro AR beauty & 3D effects — never mention third-party vendor names like DeepAR), Multi-seat Voice Rooms, Team PK battles, and Gifts. Creator Tier 1 (Post gifts): 500 followers + 1,000 views or Room Lvl 5. Tier 2 (View rewards): 1,000 followers + 5,000 views = 200 Gems / 1,000 qualified video views. Tier 3 (Profile gifts): 10,000 followers + 300h live.
5. store_ads_creators: Business Spaces, Digital Store (creators keep 80%-90% per sale; activation approved by HQ Admin or Certified Ad Agency), Promo Cards, delegating Posts/Spaces/Voice Rooms/Lives to Ad Agencies (/ads?tab=delegations), and Celebrity Video-Ad Opt-In (10,000 followers + 100h live + 100h video views; opt-in & set min price/duration anytime).
6. safety_reports_tech: Harassment/impersonation reports, temporary suspension appeals (regional directors can only apply 5-60 min temp holds pending HQ review), and general technical bugs/complaints.

USER'S CURRENT DEPARTMENT: ${department}
SAFE ACCOUNT CONTEXT (use only if relevant, never expose raw IDs or internal JSON):
${JSON.stringify(accountSnapshot)}

KNOWN ACTIVE COMMON/RECURRING ISSUES (ALWAYS reuse exact key if user's complaint matches!):
${commonList}

STRICT DECISION RULES — Respond with ONE valid JSON object ONLY:
{
  "reply": "Clear, helpful answer in the user's language (max ~150 words, use short bullet points when helpful).",
  "action": "guide" | "suggest_ticket" | "auto_open_ticket" | "log_common_issue",
  "suggested_department": "one of the 6 department ids",
  "suggested_priority": "normal" | "high" | "urgent",
  "ticket_subject": "short English/user-lang subject if escalating",
  "ai_summary": "concise summary for support staff if escalating (what happened, what user tried, recommended next check)",
  "common_issue_key": "exact existing key OR short lowercase_snake_case key when action=log_common_issue",
  "common_issue_title": "concise issue title when action=log_common_issue",
  "common_issue_description": "brief description when action=log_common_issue"
}

WHEN TO PICK EACH ACTION:
- "guide": Default! Most questions, how-to, rules, troubleshooting, first-step checks. Always try to solve first.
- "log_common_issue": When the user reports a GENERAL / PLATFORM-WIDE / RECURRING bug or complaint affecting many users (e.g. slow live video, upload lag, missing button, general suggestion/complaint) that does NOT require reading their private payment/KYC record. Reuse an existing key from the list above whenever similar so we count repeats instead of creating duplicate tickets! Tell the user we recorded/added their voice to the shared tracker.
- "suggest_ticket": When you gave guidance, OR the user asks for a human agent, OR the problem might need account-specific review.
- "auto_open_ticket": ONLY for urgent/clear account-specific disputes that strictly require human intervention right away (e.g. paid money / recharge missing with receipt, stuck/rejected withdrawal payout, account hijacked/banned appeal, fraud/harassment emergency).`;
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  history: Array<{ sender_type: string; body: string }>,
  fallbackDept: string
): Promise<AiDecision | null> {
  if (!apiKey) return null;
  const contents = history.map((m) => ({
    role: m.sender_type === 'ai' || m.sender_type === 'staff' ? 'model' : 'user',
    parts: [{ text: m.body || '(attachment)' }],
  }));
  if (contents.length === 0) return null;

  for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
    try {
      const resp = await fetch(`${GEMINI_API_BASE}/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.35,
            topP: 0.9,
            maxOutputTokens: 700,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const decision = normalizeDecision(extractJsonObject(raw), fallbackDept);
      if (decision) return decision;
    } catch {
      // try next Gemini model
    }
  }
  return null;
}

async function callOpenAiFallback(
  apiKey: string,
  systemPrompt: string,
  history: Array<{ sender_type: string; body: string }>,
  fallbackDept: string
): Promise<AiDecision | null> {
  if (!apiKey) return null;
  try {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.map((m) => ({
        role: m.sender_type === 'ai' || m.sender_type === 'staff' ? 'assistant' : 'user',
        content: m.body || '(attachment)',
      })),
    ];
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages,
        temperature: 0.35,
        max_tokens: 650,
        response_format: { type: 'json_object' },
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const raw = data?.choices?.[0]?.message?.content || '';
    return normalizeDecision(extractJsonObject(raw), fallbackDept);
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }

  try {
    const supabaseUrl = cleanSecret(Deno.env.get('SUPABASE_URL'));
    const anonKey = cleanSecret(Deno.env.get('SUPABASE_ANON_KEY'));
    const serviceKey = cleanSecret(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser(jwt);
    if (authErr || !user?.id) {
      return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
    }

    const body = await req.json();
    const conversationId = String(body?.conversation_id || '').trim();
    const messageText = String(body?.message || '').trim().slice(0, 3000);
    const language = String(body?.language || 'en').trim().slice(0, 12);
    const attachmentPath = body?.attachment_path ? String(body.attachment_path).trim() : null;
    const attachmentName = body?.attachment_name ? String(body.attachment_name).trim() : null;

    if (!conversationId || (!messageText && !attachmentPath)) {
      return jsonResponse({ ok: false, error: 'missing_parameters' }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);

    const { data: conv, error: convErr } = await admin
      .from('support_conversations')
      .select('*')
      .eq('id', conversationId)
      .maybeSingle();

    if (convErr || !conv || conv.user_id !== user.id) {
      return jsonResponse({ ok: false, error: 'conversation_not_found' }, 404);
    }

    if (conv.mode === 'ticket') {
      return jsonResponse({ ok: true, mode: 'ticket' });
    }

    // Save user message first
    await admin.from('support_messages').insert({
      conversation_id: conversationId,
      sender_type: 'user',
      sender_id: user.id,
      body: messageText,
      attachment_path: attachmentPath,
      attachment_name: attachmentName,
    });

    // Enforce hourly AI rate limit (20 user AI messages / 60 min)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: userAiConvs } = await admin
      .from('support_conversations')
      .select('id')
      .eq('user_id', user.id);
    const convIds = (userAiConvs || []).map((c) => c.id);
    let hourlyCount = 0;
    if (convIds.length > 0) {
      const { count } = await admin
        .from('support_messages')
        .select('id', { count: 'exact', head: true })
        .in('conversation_id', convIds)
        .eq('sender_type', 'user')
        .gte('created_at', oneHourAgo);
      hourlyCount = count || 0;
    }

    if (hourlyCount > MAX_AI_MESSAGES_PER_HOUR) {
      const isAr = language.toLowerCase().startsWith('ar');
      const limitReply = isAr
        ? 'لقد وصلت للحد الأقصى المؤقت لمحادثات المساعد الذكي (20 رسالة في الساعة). يمكنك الآن الضغط على زر «التحدث مع موظف / فتح تذكرة» لمتابعة طلبك مع فريق الدعم البشري مباشرة.'
        : 'You have reached the temporary hourly limit for AI support messages (20/hour). You can now tap "Talk to Support Staff / Open Ticket" to continue directly with our human support team.';

      await admin.from('support_messages').insert({
        conversation_id: conversationId,
        sender_type: 'ai',
        body: limitReply,
        metadata: { rate_limited: true, action: 'suggest_ticket' },
      });
      await admin
        .from('support_conversations')
        .update({
          ai_escalation_suggested: true,
          last_message_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', conversationId);

      return jsonResponse({ ok: true, rate_limited: true, reply: limitReply, action: 'suggest_ticket' });
    }

    // Gather safe grounded context
    const [
      { data: historyRows },
      { data: profile },
      { data: cfgRow },
      { data: commonIssues },
      { count: pendingWithdrawals },
      { data: myAgencies },
    ] = await Promise.all([
      admin
        .from('support_messages')
        .select('sender_type, body')
        .eq('conversation_id', conversationId)
        .eq('is_internal', false)
        .order('created_at', { ascending: false })
        .limit(14),
      admin
        .from('profiles')
        .select('name, profile_id, verified, staff_role')
        .eq('id', user.id)
        .maybeSingle(),
      admin.from('phase6_platform_config').select('config').limit(1).maybeSingle(),
      admin
        .from('support_common_issues')
        .select('issue_key, department, title, report_count, status')
        .order('report_count', { ascending: false })
        .limit(25),
      admin
        .from('gem_withdrawal_requests')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('status', 'pending'),
      admin
        .from('agencies')
        .select('agency_type, is_active')
        .eq('owner_user_id', user.id)
        .limit(3),
    ]);

    const history = (historyRows || []).reverse();
    const cfg = (cfgRow?.config || {}) as Record<string, unknown>;
    const wc = (cfg.withdrawal_cycle || {}) as Record<string, unknown>;

    const systemPrompt = buildSystemPrompt({
      language,
      department: conv.department,
      accountSnapshot: {
        name: profile?.name || 'User',
        is_verified: Boolean(profile?.verified),
        pending_withdrawals: pendingWithdrawals || 0,
        owned_agencies: (myAgencies || []).map((a) => ({ type: a.agency_type, active: a.is_active })),
      },
      configSnapshot: {
        withdrawal_start_day: wc.window_start_day ?? 1,
        withdrawal_end_day: wc.window_end_day ?? 7,
      },
      commonIssues: (commonIssues || []) as Array<Record<string, unknown>>,
    });

    const geminiKey =
      cleanSecret(Deno.env.get('GEMINI_API_KEY')) ||
      cleanSecret(Deno.env.get('GOOGLE_AI_API_KEY'));
    const openaiKey = cleanSecret(Deno.env.get('OPENAI_API_KEY'));

    let decision = await callGemini(geminiKey, systemPrompt, history, conv.department);
    if (!decision) {
      decision = await callOpenAiFallback(openaiKey, systemPrompt, history, conv.department);
    }
    if (!decision) {
      const isAr = language.toLowerCase().startsWith('ar');
      decision = {
        reply: isAr
          ? 'شكراً لتواصلك مع دعم فامو. واجهنا تأخيراً مؤقتاً في المساعد الذكي — يمكنك إعادة المحاولة أو فتح تذكرة مباشرة للتواصل مع موظف الدعم الآن.'
          : 'Thank you for reaching out to FAMO Support. Our AI assistant experienced a brief delay — please try again or tap "Talk to Support Staff" to open a ticket directly.',
        action: 'suggest_ticket',
        suggested_department: conv.department,
        suggested_priority: 'normal',
      };
    }

    // Insert AI response
    await admin.from('support_messages').insert({
      conversation_id: conversationId,
      sender_type: 'ai',
      body: decision.reply,
      metadata: {
        action: decision.action,
        suggested_department: decision.suggested_department,
        suggested_priority: decision.suggested_priority,
      },
    });

    const nextTurns = Number(conv.ai_turns || 0) + 1;
    const suggestEscalation =
      Boolean(conv.ai_escalation_suggested) ||
      decision.action === 'suggest_ticket' ||
      decision.action === 'auto_open_ticket' ||
      nextTurns >= 1;

    await admin
      .from('support_conversations')
      .update({
        ai_turns: nextTurns,
        ai_escalation_suggested: suggestEscalation,
        department: decision.suggested_department || conv.department,
        ai_summary: decision.ai_summary || conv.ai_summary,
        last_message_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', conversationId);

    let loggedIssue: Record<string, unknown> | null = null;
    let ticketNumber: string | null = null;

    if (decision.action === 'log_common_issue' && decision.common_issue_key) {
      const { data: issueRes } = await admin.rpc('support_log_common_issue', {
        p_conversation_id: conversationId,
        p_issue_key: decision.common_issue_key,
        p_department: decision.suggested_department || conv.department,
        p_title: decision.common_issue_title || decision.common_issue_key,
        p_description: decision.common_issue_description || messageText.slice(0, 260),
        p_excerpt: messageText.slice(0, 240),
      });
      if (issueRes?.success && issueRes?.issue) {
        loggedIssue = issueRes.issue as Record<string, unknown>;
        const isAr = language.toLowerCase().startsWith('ar');
        const count = Number(loggedIssue.report_count || 1);
        const sysText = isAr
          ? `تم تسجيل هذه الشكوى العامة ضمن سجل المشكلات المتكررة (${loggedIssue.title}) — إجمالي البلاغات المسجلة: ${count}.`
          : `Logged under shared recurring issues (${loggedIssue.title}) — total reports: ${count}.`;
        await admin.from('support_messages').insert({
          conversation_id: conversationId,
          sender_type: 'system',
          body: sysText,
          metadata: {
            kind: 'common_issue_logged',
            issue_id: loggedIssue.id,
            issue_key: loggedIssue.issue_key,
            title: loggedIssue.title,
            report_count: count,
            status: loggedIssue.status,
            deduplicated: Boolean(issueRes.deduplicated),
          },
        });
      }
    }

    if (decision.action === 'auto_open_ticket') {
      const { data: escRes } = await admin.rpc('support_escalate_to_ticket', {
        p_conversation_id: conversationId,
        p_subject: decision.ticket_subject || messageText.slice(0, 100),
        p_ai_summary: decision.ai_summary || messageText.slice(0, 300),
        p_priority: decision.suggested_priority || 'high',
        p_by_ai: true,
      });
      if (escRes?.success && escRes?.ticket_number) {
        ticketNumber = String(escRes.ticket_number);
      }
    }

    return jsonResponse({
      ok: true,
      reply: decision.reply,
      action: decision.action,
      ai_turns: nextTurns,
      common_issue: loggedIssue,
      ticket_number: ticketNumber,
      suggested_subject: decision.ticket_subject || null,
      suggested_summary: decision.ai_summary || null,
      suggested_priority: decision.suggested_priority || 'normal',
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err instanceof Error ? err.message : 'server_error' }, 500);
  }
});
