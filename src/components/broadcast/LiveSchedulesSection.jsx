import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import { Bell, BellRing, Calendar, Clock, Play, Trash2, X } from 'lucide-react';
import { broadcast, broadcastMessage } from '@/lib/broadcast';
import './live-phase54.css';

const SCHEDULE_CATEGORIES = [
  { id: 'chat', ar: 'دردشة', en: 'Chat' },
  { id: 'music', ar: 'موسيقى', en: 'Music' },
  { id: 'games', ar: 'ألعاب', en: 'Games' },
  { id: 'pk', ar: 'تحديات', en: 'PK Challenges' },
  { id: 'podcast', ar: 'بودكاست', en: 'Podcast' },
  { id: 'talent', ar: 'مواهب', en: 'Talent' },
];

function defaultDatetimeLocal(offsetMinutes = 60) {
  const d = new Date(Date.now() + offsetMinutes * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatCountdown(iso, now, isAr) {
  const diffSec = Math.floor((Date.parse(iso) - now) / 1000);
  if (diffSec <= 0) return isAr ? 'الآن' : 'Starting soon';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.max(1, Math.floor((diffSec % 3600) / 60));
  if (days > 0) return isAr ? `بعد ${days} ي ${hours} س` : `In ${days}d ${hours}h`;
  if (hours > 0) return isAr ? `بعد ${hours} س ${mins} د` : `In ${hours}h ${mins}m`;
  return isAr ? `بعد ${mins} د` : `In ${mins}m`;
}

export default function LiveSchedulesSection({
  user,
  scheduleModalOpen = false,
  onScheduleModalOpenChange,
}) {
  const { i18n } = useTranslation();
  const navigate = useNavigate();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const locale = i18n?.resolvedLanguage || i18n?.language || (isAr ? 'ar' : 'en');

  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [internalOpen, setInternalOpen] = useState(false);

  const modalOpen = Boolean(scheduleModalOpen || internalOpen);
  const setModalOpen = (next) => {
    setInternalOpen(next);
    onScheduleModalOpenChange?.(next);
  };

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAtLocal, setScheduledAtLocal] = useState(() => defaultDatetimeLocal(60));
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const loadSchedules = useCallback(async () => {
    try {
      const res = await broadcast('schedule_list');
      setSchedules(res?.schedules || []);
    } catch {
      // Keep non-blocking on directory load
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [loadSchedules]);

  useEffect(() => {
    if (modalOpen) {
      setFormError('');
      setScheduledAtLocal((prev) => prev || defaultDatetimeLocal(60));
    }
  }, [modalOpen]);

  const handleToggleRemind = async (item) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await broadcast('schedule_remind_toggle', { scheduleId: item.id });
      setSchedules((prev) =>
        prev.map((s) =>
          s.id === item.id
            ? {
                ...s,
                reminded: Boolean(res?.reminded),
                reminder_count: Number(res?.reminderCount ?? s.reminder_count ?? 0),
              }
            : s
        )
      );
    } catch {
      void loadSchedules();
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (item) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await broadcast('schedule_cancel', { scheduleId: item.id });
      setSchedules((prev) => prev.filter((s) => s.id !== item.id));
    } catch {
      void loadSchedules();
    } finally {
      setBusyId(null);
    }
  };

  const handleStartNow = (item) => {
    const qs = new URLSearchParams({
      create: '1',
      scheduleId: item.id,
      scheduleTitle: item.title || '',
    });
    if (item.category) qs.set('scheduleCat', item.category);
    navigate(`/live?${qs.toString()}`);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (formBusy) return;
    const trimmed = title.trim();
    if (trimmed.length < 2) {
      setFormError(isAr ? 'أدخل عنواناً لا يقل عن حرفين' : 'Enter a title of at least 2 characters');
      return;
    }
    const parsed = new Date(scheduledAtLocal);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() < Date.now() + 90000) {
      setFormError(
        isAr ? 'اختر وقتاً مستقبلياً بعد دقيقتين على الأقل' : 'Choose a time at least 2 minutes from now'
      );
      return;
    }
    setFormBusy(true);
    setFormError('');
    try {
      await broadcast('schedule_create', {
        title: trimmed,
        category: category.trim(),
        description: description.trim(),
        scheduledAt: parsed.toISOString(),
      });
      setTitle('');
      setDescription('');
      setCategory('');
      setScheduledAtLocal(defaultDatetimeLocal(60));
      setModalOpen(false);
      await loadSchedules();
    } catch (err) {
      setFormError(broadcastMessage(err));
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <section className="live-schedules-section" dir={isAr ? 'rtl' : 'ltr'} aria-label={isAr ? 'البثوث المجدولة' : 'Upcoming Lives'}>
      <div className="live-schedules-header">
        <h2>
          <Calendar size={18} />
          <span>{isAr ? 'البثوث القادمة المجدولة' : 'Upcoming Scheduled Lives'}</span>
        </h2>
        <button
          type="button"
          className="live-schedule-create-btn"
          onClick={() => setModalOpen(true)}
        >
          <Calendar size={14} />
          <span>{isAr ? 'جدولة بث' : 'Schedule Live'}</span>
        </button>
      </div>

      {loading ? null : schedules.length > 0 ? (
        <div className="live-schedules-rail">
          {schedules.map((item) => {
            const whenLabel = new Date(item.scheduled_at).toLocaleString(locale, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            const mine = Boolean(item.is_host || (user?.id && item.host_id === user.id));
            return (
              <article key={item.id} className="live-schedule-card">
                <div className="live-schedule-host">
                  <img src={item.host_avatar || '/default-avatar.svg'} alt="" />
                  <div>
                    <strong>{item.host_name || (isAr ? 'مضيف فامو' : 'Famo Host')}</strong>
                    <small>{whenLabel}</small>
                  </div>
                  <span className="live-schedule-countdown">
                    <Clock size={10} style={{ display: 'inline', marginInlineEnd: 3 }} />
                    {formatCountdown(item.scheduled_at, now, isAr)}
                  </span>
                </div>
                <p className="live-schedule-title">{item.title}</p>
                {item.description && <p className="live-schedule-desc">{item.description}</p>}
                <div className="live-schedule-meta">
                  {item.category ? <span className="live-schedule-cat">{item.category}</span> : <span />}
                  <span>
                    <Bell size={11} style={{ display: 'inline', marginInlineEnd: 3 }} />
                    {Number(item.reminder_count || 0)} {isAr ? 'مهتم' : 'reminded'}
                  </span>
                </div>
                <div className="live-schedule-actions">
                  {mine ? (
                    <>
                      <button
                        type="button"
                        className="live-schedule-start"
                        disabled={busyId === item.id}
                        onClick={() => handleStartNow(item)}
                      >
                        <Play size={13} />
                        <span>{isAr ? 'ابدأ البث' : 'Go Live'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        aria-label={isAr ? 'إلغاء الجدولة' : 'Cancel schedule'}
                        onClick={() => void handleCancel(item)}
                      >
                        <Trash2 size={13} />
                        <span>{isAr ? 'إلغاء' : 'Cancel'}</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      data-reminded={item.reminded ? 'true' : undefined}
                      aria-pressed={Boolean(item.reminded)}
                      onClick={() => void handleToggleRemind(item)}
                    >
                      {item.reminded ? <BellRing size={13} /> : <Bell size={13} />}
                      <span>
                        {item.reminded
                          ? isAr
                            ? 'تم التذكير ✓'
                            : 'Reminded ✓'
                          : isAr
                            ? 'ذكّرني'
                            : 'Remind Me'}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="live-schedule-empty">
          <span>
            {isAr
              ? 'لا توجد بثوث مجدولة حالياً — حدّد موعد بثك القادم ليصلك المهتمون!'
              : 'No upcoming scheduled lives yet — schedule your next stream so followers can set reminders.'}
          </span>
        </div>
      )}

      <Dialog.Root open={modalOpen} onOpenChange={setModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="live-context-backdrop" />
          <Dialog.Content
            dir={isAr ? 'rtl' : 'ltr'}
            className="live-schedule-dialog"
            aria-describedby={undefined}
          >
            <div className="live-schedule-dialog-head">
              <Dialog.Title>{isAr ? 'جدولة بث مباشر قادم' : 'Schedule Upcoming Live'}</Dialog.Title>
              <button
                type="button"
                aria-label={isAr ? 'إغلاق' : 'Close'}
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="live-schedule-form" onSubmit={handleCreate}>
              <label>
                <span>{isAr ? 'عنوان البث' : 'Broadcast title'}</span>
                <input
                  type="text"
                  maxLength={100}
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isAr ? 'مثال: سهرة تحديات وأسئلة مع المتابعين' : 'e.g. Evening Q&A & PK Night'}
                />
              </label>

              <div>
                <small style={{ display: 'block', marginBottom: 6, color: '#cbd5e1', fontSize: 12 }}>
                  {isAr ? 'التصنيف (اختياري)' : 'Category (optional)'}
                </small>
                <div className="pk-penalty-chips">
                  {SCHEDULE_CATEGORIES.map((c) => {
                    const label = isAr ? c.ar : c.en;
                    const active = category === label;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className="pk-penalty-chip"
                        aria-pressed={active}
                        onClick={() => setCategory(active ? '' : label)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label>
                <span>{isAr ? 'موعد الانطلاق' : 'Start date & time'}</span>
                <input
                  type="datetime-local"
                  required
                  min={defaultDatetimeLocal(2)}
                  value={scheduledAtLocal}
                  onChange={(e) => setScheduledAtLocal(e.target.value)}
                />
              </label>

              <label>
                <span>{isAr ? 'وصف مختصر (اختياري)' : 'Short note (optional)'}</span>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isAr ? 'أخبر جمهورك بما ينتظرهم...' : 'Tell viewers what to expect...'}
                />
              </label>

              {formError && <p role="alert" style={{ margin: 0, color: '#fca5a5', fontSize: 12 }}>{formError}</p>}

              <button type="submit" className="live-schedule-submit" disabled={formBusy}>
                {formBusy
                  ? isAr
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : isAr
                    ? 'نشر الموعد وتفعيل التذكير'
                    : 'Publish Schedule'}
              </button>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
