import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, CheckCircle2, ChevronDown, ChevronUp, HelpCircle, Move, RotateCcw, X } from 'lucide-react';
import { formatLiveDuration } from '@/lib/liveUx';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export default function LivePollsQaOverlay({
  state,
  canModerate,
  busy,
  now = Date.now(),
  act,
  onOpenQaSheet,
  pollPos = null,
  onSavePollPos,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [collapsed, setCollapsed] = useState(false);
  const [draggingPos, setDraggingPos] = useState(null);
  const pollCardRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    const onMove = (ev) => {
      const ds = dragRef.current;
      if (!ds) return;
      const dx = ev.clientX - ds.startX;
      const dy = ev.clientY - ds.startY;
      if (!ds.moved && Math.hypot(dx, dy) < 4) return;
      ds.moved = true;
      const vw = Math.max(320, window.innerWidth || 390);
      const vh = Math.max(480, window.innerHeight || 800);
      const maxY = Math.max(0.1, 1 - ds.cardH / vh - 0.14);
      const nextX = clamp(ds.originX + dx / vw, ds.minX, ds.maxX);
      const nextY = clamp(ds.originY + dy / vh, 0.1, maxY);
      ds.latest = { x: Number(nextX.toFixed(4)), y: Number(nextY.toFixed(4)) };
      setDraggingPos(ds.latest);
    };

    const onUp = () => {
      const ds = dragRef.current;
      if (!ds) return;
      dragRef.current = null;
      setDraggingPos(null);
      if (ds.moved && ds.latest) {
        onSavePollPos?.(ds.latest);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [onSavePollPos]);

  const startPollDrag = (ev) => {
    ev.stopPropagation();
    if (!canModerate) return;
    if (ev.target?.closest?.('button')) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    const card = pollCardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const mainRect = card.closest?.('main')?.getBoundingClientRect?.();
    const vw = Math.max(320, window.innerWidth || 390);
    const vh = Math.max(480, window.innerHeight || 800);
    const cardW = rect.width || 248;
    const minX = mainRect ? (mainRect.left + 8) / vw : 0.02;
    const maxX = mainRect
      ? Math.max(minX, (mainRect.right - cardW - 8) / vw)
      : Math.max(0.02, 1 - cardW / vw - 0.02);
    dragRef.current = {
      startX: ev.clientX,
      startY: ev.clientY,
      originX: pollPos ? Number(pollPos.x) : rect.left / vw,
      originY: pollPos ? Number(pollPos.y) : rect.top / vh,
      minX,
      maxX,
      cardW,
      cardH: rect.height || 150,
      moved: false,
      latest: null,
    };
  };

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
  const activePollPos = draggingPos || pollPos || null;

  return (
    <div className="live-interactive-stack">
      {hasPoll && (
        <section
          ref={pollCardRef}
          className="live-poll-card"
          aria-label={isAr ? 'تصويت مباشر' : 'Live poll'}
          data-draggable={canModerate ? 'true' : undefined}
          data-dragging={draggingPos ? 'true' : undefined}
          data-floating={activePollPos ? 'true' : undefined}
          style={
            activePollPos
              ? {
                  position: 'fixed',
                  left: `${activePollPos.x * 100}%`,
                  top: `${activePollPos.y * 100}%`,
                  width: 'min(268px, calc(100vw - 24px))',
                  zIndex: 28,
                  margin: 0,
                }
              : undefined
          }
          onPointerDown={startPollDrag}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <div className="live-poll-header">
            <span className="inline-flex items-center gap-1">
              {canModerate && <Move size={11} className="opacity-80 shrink-0" />}
              <BarChart3 size={13} />
              <span>{pollOpen ? (isAr ? 'استطلاع مباشر' : 'Live Poll') : isAr ? 'نتيجة الاستطلاع' : 'Poll Results'}</span>
              {pollOpen && <span>· {formatLiveDuration(pollRemSec)}</span>}
            </span>
            <span className="live-poll-header-actions">
              {canModerate && pollPos && (
                <button
                  type="button"
                  className="live-poll-mini-btn"
                  data-action="reset-pos"
                  disabled={busy}
                  onClick={() => void onSavePollPos?.(null)}
                  title={isAr ? 'إعادة موضع الاستطلاع' : 'Reset poll position'}
                  aria-label={isAr ? 'إعادة موضع الاستطلاع' : 'Reset poll position'}
                >
                  <RotateCcw size={12} />
                </button>
              )}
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
