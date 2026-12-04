import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, CheckCircle2, ChevronDown, ChevronUp, HelpCircle, X } from 'lucide-react';
import { formatLiveDuration } from '@/lib/liveUx';

export default function LivePollsQaOverlay({
  state,
  canModerate,
  busy,
  now = Date.now(),
  act,
  onOpenQaSheet,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [collapsed, setCollapsed] = useState(false);

  const b = state?.broadcast;
  const poll = b?.active_poll;
  const summary = state?.pollSummary;
  const qa = state?.qa;
  const featuredQa = qa?.featured;

  if (!b || b.state === 'ended') return null;

  const hasPoll = Boolean(poll?.id && Array.isArray(poll.options));
  const hasQaPill = Boolean(qa?.enabled) && !featuredQa;

  if (!hasPoll && !featuredQa && !hasQaPill) return null;

  const pollRemSec =
    poll?.closes_at && poll?.status === 'open'
      ? Math.max(0, Math.ceil((Date.parse(poll.closes_at) - now) / 1000))
      : 0;
  const pollOpen = poll?.status === 'open' && pollRemSec > 0;
  const totalVotes = Number(summary?.total || 0);
  const myOption = summary?.myOption || null;

  return (
    <div className="live-interactive-stack">
      {hasPoll && (
        <section className="live-poll-card" aria-label={isAr ? 'تصويت مباشر' : 'Live poll'}>
          <div className="live-poll-header">
            <span className="inline-flex items-center gap-1">
              <BarChart3 size={13} />
              <span>{pollOpen ? (isAr ? 'استطلاع مباشر' : 'Live Poll') : isAr ? 'نتيجة الاستطلاع' : 'Poll Results'}</span>
              {pollOpen && <span>· {formatLiveDuration(pollRemSec)}</span>}
            </span>
            <span className="live-poll-header-actions">
              <button
                type="button"
                className="live-poll-mini-btn"
                data-action="toggle"
                onClick={() => setCollapsed((v) => !v)}
                aria-label={collapsed ? (isAr ? 'توسيع' : 'Expand') : isAr ? 'طي' : 'Collapse'}
              >
                {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              </button>
              {canModerate && (
                <button
                  type="button"
                  className="live-poll-mini-btn"
                  data-action="close"
                  disabled={busy}
                  onClick={() => void act('poll_close', { clear: !pollOpen })}
                  title={pollOpen ? (isAr ? 'إغلاق التصويت' : 'Close poll') : isAr ? 'إخفاء' : 'Dismiss'}
                >
                  {pollOpen ? (isAr ? 'إنهاء' : 'End') : <X size={13} />}
                </button>
              )}
            </span>
          </div>

          <div className="live-poll-question">{poll.question}</div>

          {!collapsed && (
            <div className="live-poll-options">
              {poll.options.map((opt, idx) => {
                const count = Number(summary?.counts?.[opt.id] || 0);
                const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                const voted = myOption === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className="live-poll-option-btn"
                    data-option-index={idx % 4}
                    data-voted={voted ? 'true' : 'false'}
                    disabled={busy || !pollOpen}
                    onClick={() => void act('poll_vote', { pollId: poll.id, optionId: opt.id })}
                  >
                    <span className="live-poll-option-fill" style={{ width: `${pct}%` }} />
                    <span className="live-poll-option-label">{opt.label}</span>
                    <strong className="live-poll-option-pct">{pct}%</strong>
                  </button>
                );
              })}
            </div>
          )}

          <div className="live-poll-footer">
            <span>
              {totalVotes.toLocaleString()} {isAr ? 'صوت' : totalVotes === 1 ? 'vote' : 'votes'}
            </span>
            {myOption && <span>{isAr ? 'تم تسجيل صوتك ✓' : 'Voted ✓'}</span>}
          </div>
        </section>
      )}

      {featuredQa && (
        <section className="live-qa-banner" aria-label={isAr ? 'سؤال مباشر' : 'Featured Q&A'}>
          <div className="live-qa-header">
            <span className="inline-flex items-center gap-1">
              <HelpCircle size={13} />
              <span>{isAr ? 'سؤال مطروح' : 'Live Q&A'}</span>
            </span>
            {canModerate && (
              <span className="live-poll-header-actions">
                <button
                  type="button"
                  className="live-poll-mini-btn"
                  disabled={busy}
                  onClick={() => void act('qa_manage', { questionId: featuredQa.id, qaAction: 'answer' })}
                  title={isAr ? 'تمت الإجابة' : 'Mark answered'}
                >
                  <CheckCircle2 size={12} />
                </button>
                <button
                  type="button"
                  className="live-poll-mini-btn"
                  disabled={busy}
                  onClick={() => void act('qa_manage', { qaAction: 'unfeature' })}
                  title={isAr ? 'إخفاء عن الشاشة' : 'Unpin question'}
                >
                  <X size={12} />
                </button>
              </span>
            )}
          </div>
          <p className="live-qa-body">{featuredQa.body}</p>
          <div className="live-qa-author">— {featuredQa.name}</div>
        </section>
      )}

      {qa?.enabled && (
        <button
          type="button"
          className="live-qa-pill-btn"
          onClick={onOpenQaSheet}
        >
          <HelpCircle size={13} />
          <span>
            {isAr ? 'سؤال وجواب' : 'Q&A'}
            {Number(qa.openCount || 0) > 0 ? ` (${qa.openCount})` : ''}
          </span>
        </button>
      )}
    </div>
  );
}
