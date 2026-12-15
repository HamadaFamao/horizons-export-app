import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ExternalLink,
  Flag,
  Loader2,
  Music2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import {
  adminListAudioModeration,
  adminResolveAudioCopyrightReport,
  adminReviewAudioTrack,
  formatTrackDuration,
  licenseLabel,
} from '@/lib/audioLibraryClient';

export default function AdminAudioLibrary() {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');

  const [tab, setTab] = useState('pending'); // 'pending' | 'reports' | 'leaderboard'
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    pending_tracks: [],
    reports: [],
    top_original_sounds: [],
  });
  const [noteById, setNoteById] = useState({});
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminListAudioModeration();
      setData({
        pending_tracks: Array.isArray(res?.pending_tracks) ? res.pending_tracks : [],
        reports: Array.isArray(res?.reports) ? res.reports : [],
        top_original_sounds: Array.isArray(res?.top_original_sounds)
          ? res.top_original_sounds
          : [],
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل مراجعة الصوتيات' : 'Failed to load audio moderation',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReviewTrack = async (trackId, action) => {
    if (!trackId || busyId) return;
    setBusyId(trackId);
    try {
      await adminReviewAudioTrack(trackId, action, noteById[trackId] || '');
      toast({
        title:
          action === 'approve'
            ? isAr
              ? 'تم اعتماد الصوت ونشره في المكتبة العامة'
              : 'Track approved & published globally'
            : isAr
            ? 'تم رفض نشر الصوت في المكتبة العامة'
            : 'Track submission rejected',
      });
      await load();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ القرار' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (reportId, action) => {
    if (!reportId || busyId) return;
    setBusyId(reportId);
    try {
      await adminResolveAudioCopyrightReport(reportId, action, noteById[reportId] || '');
      toast({
        title:
          action === 'confirm_dmca'
            ? isAr
              ? 'تم تأكيد البلاغ وإيقاف المقطع نهائياً'
              : 'DMCA confirmed & track disabled'
            : isAr
            ? 'تم إغلاق البلاغ وإعادة تفعيل الصوت'
            : 'Report dismissed & audio restored',
      });
      await load();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر معالجة البلاغ' : 'Failed to resolve report',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = data.pending_tracks.filter((t) => t.global_review_status === 'pending').length;
  const openReportCount = data.reports.filter((r) => r.status === 'pending').length;

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="p-4 sm:p-6 space-y-5 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Music2 className="w-5 h-5 text-amber-500" />
            <span>{isAr ? 'مكتبة الصوتيات وحقوق الملكية' : 'Audio Library & Copyright Moderation'}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-white/65 mt-0.5">
            {isAr
              ? 'مراجعة إثباتات ملكية الأعمال الكاملة، معالجة بلاغات DMCA، ومتابعة الأصوات الأصلية الأكثر تداولاً.'
              : 'Review full-track ownership proofs, resolve DMCA copyright reports & monitor top quoted original sounds.'}
          </p>
        </div>

        <Button type="button" size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 me-1.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          {
            id: 'pending',
            label: isAr
              ? `طلبات نشر الأعمال الكاملة (${pendingCount})`
              : `Full-Track Requests (${pendingCount})`,
            Icon: ShieldCheck,
          },
          {
            id: 'reports',
            label: isAr
              ? `بلاغات حقوق النشر (${openReportCount})`
              : `Copyright Reports (${openReportCount})`,
            Icon: Flag,
          },
          {
            id: 'leaderboard',
            label: isAr
              ? `الأصوات الأصلية الأكثر تداولاً (${data.top_original_sounds.length})`
              : `Top Quoted Original Sounds (${data.top_original_sounds.length})`,
            Icon: Trophy,
          },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
              tab === id
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white/80'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
        </div>
      ) : tab === 'pending' ? (
        <div className="space-y-3">
          {data.pending_tracks.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              {isAr ? 'لا توجد طلبات مراجعة ملكية حالياً.' : 'No pending full-track ownership reviews.'}
            </div>
          ) : (
            data.pending_tracks.map((tr) => (
              <div
                key={tr.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-sm text-slate-900 dark:text-white">{tr.title}</strong>
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                        {formatTrackDuration(tr.duration_sec)} • {licenseLabel(tr.license_type)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          tr.global_review_status === 'pending'
                            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {tr.global_review_status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-white/65">
                      {tr.uploader_name || 'User'} (#{tr.uploader_profile_id}) ·{' '}
                      {tr.original_source || tr.artist_name}
                    </div>
                  </div>
                </div>

                {tr.audio_url && (
                  <audio controls preload="metadata" src={tr.audio_url} className="w-full h-9 rounded-lg" />
                )}

                {tr.ownership_declaration && (
                  <p className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 dark:bg-black/25 dark:border-white/10 dark:text-white/80">
                    {tr.ownership_declaration}
                  </p>
                )}

                {tr.ownership_proof_url && (
                  <a
                    href={tr.ownership_proof_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'فتح مستند / رابط إثبات الملكية' : 'Open Ownership Proof'}</span>
                  </a>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input
                    value={noteById[tr.id] || ''}
                    onChange={(e) => setNoteById((p) => ({ ...p, [tr.id]: e.target.value }))}
                    placeholder={isAr ? 'ملاحظة الإدارة (اختياري)...' : 'Admin note (optional)...'}
                    className="flex-1 min-w-[200px] h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === tr.id}
                    onClick={() => handleReviewTrack(tr.id, 'approve')}
                    className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5 me-1" />
                    <span>{isAr ? 'اعتماد ونشر عام' : 'Approve & Publish'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === tr.id}
                    onClick={() => handleReviewTrack(tr.id, 'reject')}
                    className="h-8 border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 text-xs font-bold"
                  >
                    <X className="w-3.5 h-3.5 me-1" />
                    <span>{isAr ? 'رفض' : 'Reject'}</span>
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'reports' ? (
        <div className="space-y-3">
          {data.reports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              {isAr ? 'لا توجد بلاغات حقوق نشر مسجلة.' : 'No copyright reports recorded.'}
            </div>
          ) : (
            data.reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="w-4 h-4 text-rose-500" />
                    <span>{rep.track_title || (isAr ? 'بلاغ مقطع صوتي' : 'Audio Report')}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-white/10">
                      {rep.status}
                    </span>
                  </div>
                  <span className="text-slate-500 dark:text-white/55">
                    {isAr ? 'صاحب الحق:' : 'Rights Holder:'} {rep.rights_holder_name}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-white/80">{rep.claim_details}</p>
                {rep.evidence_url && (
                  <a
                    href={rep.evidence_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-600 hover:underline font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isAr ? 'رابط الدليل' : 'Evidence URL'}</span>
                  </a>
                )}
                {rep.track_audio_url && (
                  <audio controls preload="metadata" src={rep.track_audio_url} className="w-full h-9 rounded-lg" />
                )}
                {rep.status === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Input
                      value={noteById[rep.id] || ''}
                      onChange={(e) => setNoteById((p) => ({ ...p, [rep.id]: e.target.value }))}
                      placeholder={isAr ? 'ملاحظة القرار...' : 'Resolution note...'}
                      className="flex-1 min-w-[180px] h-8 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === rep.id}
                      onClick={() => handleResolveReport(rep.id, 'confirm_dmca')}
                      className="h-8 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      {isAr ? 'تأكيد المخالفة وحذف المقطع' : 'Confirm DMCA Takedown'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === rep.id}
                      onClick={() => handleResolveReport(rep.id, 'dismiss')}
                      className="h-8 text-xs font-bold"
                    >
                      {isAr ? 'رفض البلاغ واستعادة الصوت' : 'Dismiss & Restore'}
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.top_original_sounds.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white/60">
              {isAr
                ? 'لم تُقتبس أصوات أصلية بعد. بمجرد اقتباس المستخدمين للأصوات ستظهر القائمة مرتبة حسب الأكثر تداولاً للمسابقة.'
                : 'No quoted original sounds yet. As users quote original video audio, the top-trending leaderboard appears here.'}
            </div>
          ) : (
            data.top_original_sounds.map((row, idx) => (
              <div
                key={row.id}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-8 w-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 font-black flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 dark:text-white truncate">{row.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-white/60">
                      {isAr ? 'صاحب الصوت الأصلي:' : 'Original Creator:'}{' '}
                      {row.original_creator_name || 'Creator'} (#{row.original_creator_profile_id}) ·{' '}
                      {formatTrackDuration(row.duration_sec)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/15 px-2.5 py-1 font-extrabold text-fuchsia-700 dark:text-fuchsia-300">
                    <Trophy className="w-3.5 h-3.5" />
                    {Number(row.usage_count || 0).toLocaleString()} {isAr ? 'استخدام' : 'uses'}
                  </span>
                  {row.source_post_id && (
                    <Link
                      to={`/post/${row.source_post_id}`}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/10"
                    >
                      {isAr ? 'الفيديو الأصلي' : 'Source Post'}
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
