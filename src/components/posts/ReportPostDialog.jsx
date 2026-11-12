import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  REPORT_REASONS,
  REPORT_REASON_KEYS,
  errorMessageKey,
  reportAudioCopyright,
  reportPost,
} from '@/lib/postsService';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';

const REASON_FALLBACKS = {
  spam: 'Spam or misleading',
  nudity: 'Nudity or sexual content',
  violence: 'Violence or dangerous content',
  harassment: 'Harassment or bullying',
  hate: 'Hate speech',
  scam: 'Scam or fraud',
  copyright: 'Copyright infringement',
  other: 'Other',
};

/**
 * Report a post (`report_post` RPC) or file an audio DMCA copyright claim (`submit_audio_copyright_report` RPC).
 */
export default function ReportPostDialog({ post, comment = null, audioMode = false, open, onClose }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [reason, setReason] = useState(audioMode ? 'copyright' : '');
  const [details, setDetails] = useState('');
  const [rightsHolder, setRightsHolder] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  useEffect(() => {
    if (open) {
      setReason(audioMode ? 'copyright' : '');
      setDetails('');
      setRightsHolder('');
      setSubmitting(false);
    }
  }, [open, audioMode]);

  if (!post) return null;

  const audioTrackId = post.audio?.id || post.audio_track_id || null;
  const needsDetails = reason === 'other' || (audioMode && reason === 'copyright');
  const needsHolder = audioMode && reason === 'copyright' && Boolean(audioTrackId);
  const valid =
    Boolean(reason) &&
    (!needsDetails || details.trim().length >= 5) &&
    (!needsHolder || rightsHolder.trim().length >= 2);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!valid || submitting) return;
    setSubmitting(true);

    const context = [];
    if (comment) context.push(`[comment #${comment.id}] ${String(comment.content || '').slice(0, 200)}`);
    if (audioMode && post?.audio) {
      context.push(
        `[audio "${post.audio.title || ''}" – ${post.audio.artistName || post.audio.artist_name || '?'} / ${audioTrackId || 'n/a'}]`
      );
    }
    if (rightsHolder.trim()) context.push(`[rights holder: ${rightsHolder.trim()}]`);
    if (details.trim()) context.push(details.trim());
    const payload = context.join('\n');

    let res = await reportPost(post.id, reason, payload || null);
    let claimFailed = false;

    if (needsHolder) {
      const claim = await reportAudioCopyright({
        trackId: audioTrackId,
        postId: post.id,
        rightsHolder,
        details: details.trim() || payload,
      });
      if (claim.success && !res.success && res.error === 'cannot_report_own_post') {
        res = { success: true };
      } else if (!claim.success) {
        claimFailed = true;
      }
    }

    setSubmitting(false);

    if (!res.success) {
      toast({
        title:
          res.error === 'already_reported'
            ? t('feed.report.already', 'You already reported this post')
            : t('feed.errors.title', 'Something went wrong'),
        description:
          res.error === 'already_reported'
            ? undefined
            : t(errorMessageKey(res.error), res.message || 'Please try again.'),
        variant: res.error === 'already_reported' ? 'default' : 'destructive',
      });
      if (res.error === 'already_reported') onClose?.();
      return;
    }

    toast({
      title: t('feed.report.thanks_title', 'Report sent'),
      description: claimFailed
        ? t(
            'feed.report.claim_failed',
            'Your report was sent, but the copyright claim form could not be filed. Please contact support.'
          )
        : t('feed.report.thanks_desc', 'Thanks for helping keep Famo safe. Our team will review it.'),
    });
    onClose?.();
  };

  return (
    <Dialog open={Boolean(open)} onOpenChange={(next) => !next && onClose?.()}>
      <DialogContent
        dir={isRtl ? 'rtl' : 'ltr'}
        className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-xl"
      >
        <DialogHeader className="text-start">
          <DialogTitle className="text-base font-bold text-gray-900">
            {audioMode
              ? t('feed.report.title_audio', 'Report audio copyright')
              : comment
                ? t('feed.report.title_comment', 'Report comment')
                : t('feed.report.title', 'Report post')}
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-500">
            {t('feed.report.subtitle', 'Why are you reporting this? Your report is confidential.')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3 pt-1">
          <fieldset className="space-y-1.5">
            <legend className="sr-only">{t('feed.report.reason', 'Reason')}</legend>
            {REPORT_REASONS.filter((r) => !audioMode || r === 'copyright').map((r) => (
              <label
                key={r}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition focus-within:ring-2 focus-within:ring-rose-400',
                  reason === r
                    ? 'border-rose-400 bg-rose-50 text-rose-700'
                    : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                )}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={r}
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="h-4 w-4 accent-rose-500"
                />
                <span>{t(REPORT_REASON_KEYS[r], REASON_FALLBACKS[r] || r)}</span>
              </label>
            ))}
          </fieldset>

          {needsHolder && (
            <div>
              <label htmlFor="report-holder" className="mb-1 block text-xs font-semibold text-gray-600">
                {t('feed.report.rights_holder', 'Rights holder name')}
              </label>
              <input
                id="report-holder"
                value={rightsHolder}
                onChange={(event) => setRightsHolder(event.target.value.slice(0, 200))}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-200"
                dir="auto"
              />
            </div>
          )}

          {(reason === 'other' || reason === 'copyright' || details) && (
            <div>
              <label htmlFor="report-details" className="mb-1 block text-xs font-semibold text-gray-600">
                {needsDetails
                  ? t('feed.report.details_required', 'Details (required, at least 5 characters)')
                  : t('feed.report.details', 'Details (optional)')}
              </label>
              <textarea
                id="report-details"
                value={details}
                onChange={(event) => setDetails(event.target.value.slice(0, 800))}
                rows={3}
                dir="auto"
                className="w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-200"
              />
              <p className="mt-0.5 text-end text-[11px] text-gray-400">{details.length}/800</p>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              {t('feed.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={!valid || submitting}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {t('feed.report.submit', 'Submit report')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
