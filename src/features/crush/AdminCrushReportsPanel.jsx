import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ExternalLink,
  Flag,
  Loader2,
  Mail,
  MailWarning,
  MessageSquare,
  PauseCircle,
  ShieldAlert,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useVisualViewportKeyboard, useKeepFocusedInputVisible } from '@/hooks/useVisualViewportKeyboard';
import { adminManageCrushGame } from '@/lib/crushApi';
import { SAFE_FALLBACK_PHOTO } from './crushConstants';

function PartySupervisionBox({ label, party, highlightDanger = false, t }) {
  const userSearchQuery = party
    ? encodeURIComponent(
        party.account_profile_id || party.account_email || party.account_name || ''
      )
    : '';

  return (
    <div
      className={`rounded-2xl border p-3 space-y-2 ${
        highlightDanger
          ? 'border-rose-200 bg-rose-50/40'
          : 'border-gray-200 bg-gray-50/60'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
          {label}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {party?.is_demo && (
            <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
              {t('crush.admin.badge_demo')}
            </span>
          )}
          {party && !party.is_demo && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              {t('crush.admin.badge_real')}
            </span>
          )}
          {party?.is_paused && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
              {t('crush.admin.badge_paused')}
            </span>
          )}
          {party?.is_banned && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
              {t('crush.admin.badge_card_banned')}
            </span>
          )}
          {party?.account_is_banned && (
            <span className="rounded-full bg-red-700 px-2 py-0.5 text-[10px] font-bold text-white">
              {t('crush.admin.famo_account_banned')}
            </span>
          )}
        </div>
      </div>

      {/* Game Card Identity */}
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src={party?.primary_photo_url || '/creator-photos/crush.webp'}
          alt=""
          onError={(e) => {
            e.currentTarget.src = SAFE_FALLBACK_PHOTO;
          }}
          className="h-10 w-10 rounded-xl object-cover bg-gray-100 shrink-0"
        />
        <div className="min-w-0">
          <p className="text-sm font-bold text-gray-900 truncate">
            {party?.display_name || '—'}
            {party?.age ? `, ${party.age}` : ''}
          </p>
          <p className="text-[11px] text-gray-500">
            {party?.gender ? t(`crush.gender.${party.gender}`) : '—'}
          </p>
        </div>
      </div>

      {/* Original Famo Account */}
      <div className="rounded-xl border border-gray-200/80 bg-white p-2 space-y-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={party?.account_avatar_url || '/creator-photos/story.webp'}
            alt=""
            onError={(e) => {
              e.currentTarget.src = SAFE_FALLBACK_PHOTO;
            }}
            className="h-7 w-7 rounded-full object-cover bg-gray-100 shrink-0 border border-gray-200"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                <UserCheck className="h-3 w-3" />
                {t('crush.admin.original_account_badge')}
              </span>
              <span className="font-semibold text-gray-900 truncate">
                {party?.account_name || '—'}
              </span>
              {party?.account_profile_id && (
                <span className="text-[11px] text-gray-400 font-mono">
                  #{party.account_profile_id}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {party?.account_email ? (
            <span
              dir="ltr"
              className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] text-sky-800 border border-sky-200 max-w-full truncate"
            >
              <Mail className="h-3 w-3 shrink-0" />
              <span className="truncate">{party.account_email}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-200">
              <MailWarning className="h-3 w-3 shrink-0" />
              {t('crush.admin.no_email_badge')}
            </span>
          )}

          {party?.account_profile_id && (
            <Link
              to={`/user/${party.account_profile_id}`}
              className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] font-semibold text-gray-700 hover:bg-gray-100"
            >
              <ExternalLink className="h-2.5 w-2.5" />
              {t('crush.admin.open_famo_profile')}
            </Link>
          )}
          {userSearchQuery && (
            <Link
              to={`/admin/users?search=${userSearchQuery}`}
              className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-100"
            >
              {t('crush.admin.open_in_users_admin')}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

function statusPillClasses(status) {
  if (status === 'resolved') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (status === 'dismissed') return 'bg-gray-100 text-gray-700 border-gray-200';
  return 'bg-rose-100 text-rose-800 border-rose-200';
}

export default function AdminCrushReportsPanel({ reports = [], loading = false, onModerated }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const reviewBodyScrollRef = useRef(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [reviewingReport, setReviewingReport] = useState(null);
  const [adminNote, setAdminNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
    isTextInputFocused,
  } = useVisualViewportKeyboard();
  useKeepFocusedInputVisible(reviewBodyScrollRef, { enabled: Boolean(reviewingReport) });

  const counts = useMemo(() => {
    let pending = 0;
    let resolved = 0;
    let dismissed = 0;
    for (const r of reports) {
      if (r.status === 'resolved') resolved += 1;
      else if (r.status === 'dismissed') dismissed += 1;
      else pending += 1;
    }
    return {
      all: reports.length,
      pending,
      resolved,
      dismissed,
    };
  }, [reports]);

  const filteredReports = useMemo(() => {
    if (statusFilter === 'all') return reports;
    return reports.filter((r) => r.status === statusFilter);
  }, [reports, statusFilter]);

  const openReviewModal = (rep) => {
    setReviewingReport(rep);
    setAdminNote(rep.admin_note || '');
  };

  const closeReviewModal = () => {
    if (submitting) return;
    setReviewingReport(null);
    setAdminNote('');
  };

  const handleModerate = async (status, enforcement = 'none') => {
    if (!reviewingReport || submitting) return;
    setSubmitting(true);
    try {
      const res = await adminManageCrushGame('moderate_report', {
        report_id: reviewingReport.id,
        status,
        admin_note: adminNote.trim(),
        enforcement,
      });
      if (res?.success === false) {
        throw new Error(res.error || 'moderation_failed');
      }
      toast({ title: t('crush.admin.report_moderated_toast') });
      setReviewingReport(null);
      setAdminNote('');
      await onModerated?.();
    } catch (err) {
      toast({
        title: t('common.error'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: t('crush.admin.report_filter_all', { count: counts.all }) },
          {
            key: 'pending',
            label: t('crush.admin.report_filter_pending', { count: counts.pending }),
          },
          {
            key: 'resolved',
            label: t('crush.admin.report_filter_resolved', { count: counts.resolved }),
          },
          {
            key: 'dismissed',
            label: t('crush.admin.report_filter_dismissed', { count: counts.dismissed }),
          },
        ].map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full px-3 py-1 text-xs font-bold border transition ${
                active
                  ? tab.key === 'pending'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-gray-900 text-white border-gray-900'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Reports List */}
      {loading && reports.length === 0 ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-rose-500" />
        </div>
      ) : filteredReports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50/70 py-8 text-center text-sm text-gray-500">
          {t('crush.admin.reports_empty')}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReports.map((rep) => {
            const msgCount = Array.isArray(rep.recent_messages) ? rep.recent_messages.length : 0;
            return (
              <div
                key={rep.id}
                className={`rounded-2xl border p-3.5 bg-white space-y-3 ${
                  rep.status === 'pending'
                    ? 'border-rose-200 shadow-xs'
                    : 'border-gray-200'
                }`}
              >
                {/* Top Summary Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${statusPillClasses(
                        rep.status
                      )}`}
                    >
                      <Flag className="h-3 w-3" />
                      {rep.status}
                    </span>
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                      {t(`crush.safety.reason_${rep.reason}`, {
                        defaultValue: rep.reason || 'other',
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      <MessageSquare className="h-3 w-3" />
                      {t('crush.admin.messages_evidence_badge', { count: msgCount })}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      #{rep.id} · {rep.created_at ? new Date(rep.created_at).toLocaleString() : ''}
                    </span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openReviewModal(rep)}
                    className="h-8 rounded-full bg-gray-900 text-white hover:bg-gray-800 px-3.5 text-xs gap-1.5"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {t('crush.admin.review_report_btn')}
                  </Button>
                </div>

                {rep.details && (
                  <p className="rounded-xl bg-amber-50/60 border border-amber-100 px-3 py-2 text-xs text-gray-800">
                    “{rep.details}”
                  </p>
                )}

                {/* Both Parties: Game Card + Original Famo Account */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <PartySupervisionBox
                    label={t('crush.admin.reporter_party_label')}
                    party={rep.reporter}
                    t={t}
                  />
                  <PartySupervisionBox
                    label={t('crush.admin.reported_party_label')}
                    party={rep.reported}
                    highlightDanger={rep.status === 'pending'}
                    t={t}
                  />
                </div>

                {rep.admin_note && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs text-slate-700">
                    <span className="font-bold">{t('crush.admin.admin_note_label')}: </span>
                    <span>{rep.admin_note}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Inspection & Enforcement Modal */}
      {reviewingReport && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs"
            onClick={closeReviewModal}
          />
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            style={
              isMobileViewport
                ? {
                    top: `${offsetTop}px`,
                    height: `${viewportHeight}px`,
                    maxHeight: 'calc(100dvh - env(keyboard-inset-height, 0px))',
                  }
                : undefined
            }
            className={`fixed inset-x-0 z-50 md:inset-0 flex ${
              isMobileViewport && (isKeyboardOpen || isTextInputFocused)
                ? 'items-start'
                : 'items-center'
            } justify-center p-2 sm:p-4 pointer-events-none`}
          >
            <div className="pointer-events-auto w-full max-w-3xl max-h-full sm:max-h-[92dvh] flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
              {/* Modal Header */}
              <div className="shrink-0 flex items-center justify-between gap-3 border-b border-gray-100 bg-rose-50/50 px-5 py-3.5">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-gray-900 truncate">
                      {t('crush.admin.review_report_btn')} #{reviewingReport.id}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {t(`crush.safety.reason_${reviewingReport.reason}`, {
                        defaultValue: reviewingReport.reason || 'other',
                      })}
                      {reviewingReport.created_at
                        ? ` · ${new Date(reviewingReport.created_at).toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeReviewModal}
                  className="rounded-full p-1.5 text-gray-400 hover:bg-white hover:text-gray-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div
                ref={reviewBodyScrollRef}
                className={`flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 ${
                  isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-32' : ''
                }`}
              >
                {reviewingReport.details && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-sm text-gray-900">
                    “{reviewingReport.details}”
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <PartySupervisionBox
                    label={t('crush.admin.reporter_party_label')}
                    party={reviewingReport.reporter}
                    t={t}
                  />
                  <PartySupervisionBox
                    label={t('crush.admin.reported_party_label')}
                    party={reviewingReport.reported}
                    highlightDanger
                    t={t}
                  />
                </div>

                {/* Chat Evidence Transcript */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-gray-600 flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-rose-600" />
                    {t('crush.admin.chat_evidence_title', {
                      count: (reviewingReport.recent_messages || []).length,
                    })}
                  </h4>
                  <div className="max-h-60 overflow-y-auto rounded-2xl border border-gray-200 bg-slate-50/70 p-3 space-y-2">
                    {!(reviewingReport.recent_messages || []).length ? (
                      <p className="py-4 text-center text-xs text-gray-500">
                        {t('crush.admin.no_chat_messages')}
                      </p>
                    ) : (
                      reviewingReport.recent_messages.map((m) => (
                        <div
                          key={m.id}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            m.is_reported_sender
                              ? 'border-rose-200 bg-rose-50 text-gray-900'
                              : 'border-gray-200 bg-white text-gray-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className={`font-bold ${
                                m.is_reported_sender ? 'text-rose-700' : 'text-sky-700'
                              }`}
                            >
                              {m.sender_name}
                            </span>
                            <span className="text-[10px] text-gray-400">
                              {m.created_at ? new Date(m.created_at).toLocaleString() : ''}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Admin Note */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700">
                    {t('crush.admin.admin_note_label')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder={t('crush.admin.admin_note_placeholder')}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Enforcement Footer */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50 px-4 sm:px-5 py-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={submitting}
                  onClick={closeReviewModal}
                >
                  {t('common.cancel')}
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleModerate('dismissed', 'none')}
                    className="gap-1 text-xs"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t('crush.admin.action_dismiss')}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleModerate('resolved', 'none')}
                    className="gap-1 text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('crush.admin.action_resolve_only')}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleModerate('resolved', 'pause_card')}
                    className="gap-1 text-xs border-amber-300 text-amber-900 hover:bg-amber-50"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    {t('crush.admin.action_pause_card')}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleModerate('resolved', 'ban_game_card')}
                    className="gap-1 text-xs bg-rose-600 text-white hover:bg-rose-700"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    {t('crush.admin.action_ban_game_card')}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting}
                    onClick={() => handleModerate('resolved', 'ban_famo_account')}
                    className="gap-1 text-xs bg-red-800 text-white hover:bg-red-900"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    )}
                    {t('crush.admin.action_ban_famo_account')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
