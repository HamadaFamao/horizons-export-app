import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, CheckCircle2, HelpCircle, Plus, Pin, Send, Trash2 } from 'lucide-react';

export default function LivePollsQaPanel({ state, canModerate, busy, act, onClose }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');

  const [tab, setTab] = useState(state?.qa?.enabled && !canModerate ? 'qa' : 'poll');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [durationSeconds, setDurationSeconds] = useState(120);
  const [qaInput, setQaInput] = useState('');

  const b = state?.broadcast;
  const poll = b?.active_poll;
  const summary = state?.pollSummary;
  const qa = state?.qa || { enabled: false, items: [], featured: null };

  const createPoll = async (e) => {
    e.preventDefault();
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleaned.length < 2) return;
    const res = await act('poll_create', {
      question: question.trim(),
      options: cleaned,
      durationSeconds,
    });
    if (res) {
      setQuestion('');
      setOptions(['', '']);
      onClose?.();
    }
  };

  const askQuestion = async (e) => {
    e.preventDefault();
    if (!qaInput.trim() || qaInput.trim().length < 2) return;
    const res = await act('qa_ask', { text: qaInput.trim() });
    if (res) setQaInput('');
  };

  return (
    <section className="space-y-3">
      <div className="live-sheet-chip-row">
        <button
          type="button"
          className="live-sheet-chip live-poll-tab-chip"
          aria-pressed={tab === 'poll'}
          onClick={() => setTab('poll')}
        >
          <BarChart3 size={14} className="inline me-1" />
          <span>{isAr ? 'استطلاع الرأي' : 'Polls'}</span>
        </button>
        <button
          type="button"
          className="live-sheet-chip live-poll-tab-chip"
          aria-pressed={tab === 'qa'}
          onClick={() => setTab('qa')}
        >
          <HelpCircle size={14} className="inline me-1" />
          <span>
            {isAr ? 'الأسئلة المباشرة' : 'Q&A'}
            {qa.items?.length ? ` (${qa.items.length})` : ''}
          </span>
        </button>
      </div>

      {tab === 'poll' ? (
        <div className="space-y-3">
          {poll && (
            <div className="live-sheet-card live-poll-sheet-card">
              <div className="flex items-center justify-between gap-2">
                <strong className="live-poll-sheet-title text-sm">{poll.question}</strong>
                {canModerate && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act('poll_close', { clear: true })}
                    className="live-poll-clear-btn"
                  >
                    {isAr ? 'حذف الاستطلاع' : 'Clear Poll'}
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {(poll.options || []).map((opt, idx) => {
                  const cnt = Number(summary?.counts?.[opt.id] || 0);
                  const total = Number(summary?.total || 0);
                  const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy || poll.status !== 'open'}
                      onClick={() => void act('poll_vote', { pollId: poll.id, optionId: opt.id })}
                      className="live-poll-option-btn"
                      data-option-index={idx % 4}
                      data-voted={summary?.myOption === opt.id ? 'true' : 'false'}
                    >
                      <span className="live-poll-option-fill" style={{ width: `${pct}%` }} />
                      <span className="live-poll-option-label">{opt.label}</span>
                      <strong className="live-poll-option-pct">
                        {cnt} ({pct}%)
                      </strong>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {canModerate && (
            <form className="live-sheet-card live-poll-sheet-card" onSubmit={createPoll}>
              <strong className="live-poll-sheet-title text-sm">
                {isAr ? 'إنشاء استطلاع جديد' : 'Create New Poll'}
              </strong>
              <input
                type="text"
                maxLength={140}
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="live-sheet-input"
                placeholder={isAr ? 'اكتب سؤال الاستطلاع…' : 'Ask viewers a question…'}
              />
              <div className="space-y-2">
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={60}
                      required={idx < 2}
                      value={opt}
                      onChange={(e) =>
                        setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      className="live-sheet-input"
                      placeholder={isAr ? `الخيار ${idx + 1}` : `Option ${idx + 1}`}
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="live-poll-remove-opt-btn"
                        aria-label={isAr ? 'حذف خيار' : 'Remove option'}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {options.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => [...prev, ''])}
                    className="live-poll-add-opt-btn"
                  >
                    <Plus size={14} />
                    <span>{isAr ? 'إضافة خيار' : 'Add option'}</span>
                  </button>
                )}
              </div>

              <div className="live-sheet-chip-row">
                {[60, 120, 300].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className="live-sheet-chip live-poll-duration-chip"
                    aria-pressed={durationSeconds === sec}
                    onClick={() => setDurationSeconds(sec)}
                  >
                    {sec / 60} {isAr ? 'د' : 'm'}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={busy || !question.trim() || options.filter((o) => o.trim()).length < 2}
                className="live-poll-launch-btn"
              >
                {isAr ? 'إطلاق الاستطلاع الآن' : 'Launch Poll'}
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {canModerate && (
            <div className="live-duck-card mb-0">
              <div>
                <strong>{isAr ? 'وضع الأسئلة والأجوبة (Q&A)' : 'Audience Q&A'}</strong>
                <small>
                  {qa.enabled
                    ? isAr
                      ? 'مفتوح: يمكن للمشاهدين إرسال أسئلة'
                      : 'Open: Viewers can submit questions'
                    : isAr
                      ? 'مغلق حالياً'
                      : 'Currently closed'}
                </small>
              </div>
              <button
                type="button"
                disabled={busy}
                className="live-sheet-chip"
                aria-pressed={Boolean(qa.enabled)}
                onClick={() => void act('qa_toggle', { enabled: !qa.enabled })}
              >
                {qa.enabled ? (isAr ? 'إغلاق' : 'Disable') : isAr ? 'تفعيل' : 'Enable'}
              </button>
            </div>
          )}

          {qa.enabled && (
            <form className="live-sheet-card" onSubmit={askQuestion}>
              <label className="text-xs font-semibold text-slate-200">
                {isAr ? 'أرسل سؤالك للمذيع' : 'Send a question to the host'}
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    maxLength={300}
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    className="live-sheet-input"
                    placeholder={isAr ? 'اكتب سؤالك هنا…' : 'Type your question…'}
                  />
                  <button
                    type="submit"
                    disabled={busy || qaInput.trim().length < 2}
                    className="rounded-xl bg-violet-500 px-3 py-2 text-white disabled:opacity-50"
                    aria-label={isAr ? 'إرسال السؤال' : 'Submit question'}
                  >
                    <Send size={15} />
                  </button>
                </div>
              </label>
            </form>
          )}

          <div className="space-y-2">
            {(qa.items || []).length === 0 ? (
              <p className="text-xs text-slate-400">
                {isAr ? 'لا توجد أسئلة مطروحة بعد.' : 'No viewer questions yet.'}
              </p>
            ) : (
              qa.items.map((item) => {
                const isFeatured = qa.featured?.id === item.id;
                return (
                  <article key={item.id} className="live-sheet-card">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <strong className="text-xs text-violet-200">{item.name}</strong>
                        <p className="text-sm text-white mt-0.5">{item.body}</p>
                      </div>
                      {item.status === 'answered' && (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          {isAr ? 'تمت الإجابة' : 'Answered'}
                        </span>
                      )}
                    </div>
                    {canModerate && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act('qa_manage', {
                              questionId: item.id,
                              qaAction: isFeatured ? 'unfeature' : 'feature',
                            })
                          }
                          className="live-sheet-chip"
                          aria-pressed={isFeatured}
                        >
                          <Pin size={12} className="inline me-1" />
                          {isFeatured ? (isAr ? 'إلغاء التثبيت' : 'Unpin') : isAr ? 'عرض على الشاشة' : 'Feature'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act('qa_manage', { questionId: item.id, qaAction: 'answer' })
                          }
                          className="live-sheet-chip"
                        >
                          <CheckCircle2 size={12} className="inline me-1" />
                          {isAr ? 'تمت الإجابة' : 'Answered'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void act('qa_manage', { questionId: item.id, qaAction: 'dismiss' })
                          }
                          className="live-sheet-chip"
                        >
                          <Trash2 size={12} className="inline me-1" />
                          {isAr ? 'حذف' : 'Dismiss'}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}
