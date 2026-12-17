import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Loader2,
  Music2,
  Play,
  Scissors,
  Sparkles,
  Trophy,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { extractAudioClipFromVideoUrl, MAX_PUBLIC_CLIP_SECONDS } from '@/lib/audioClipTools';
import { registerQuotedPostAudio, trackDisplayTitle } from '@/lib/audioLibraryClient';
import { formatEpisodeDuration } from '@/lib/videoFormatHelpers';
import { resolvePostDisplayIdentity, safeMediaUrl } from '@/lib/postsService';

export default function QuoteAudioModal({
  open,
  onOpenChange,
  post,
  isAr = false,
}) {
  const { i18n } = useTranslation();
  const isArabic = isAr || String(i18n.language || '').startsWith('ar');
  const navigate = useNavigate();
  const { user } = useAuth();
  const videoPreviewRef = useRef(null);

  const identity = resolvePostDisplayIdentity(post);
  const creatorName = identity?.name || (isArabic ? 'مبدع فامو' : 'Famo Creator');
  const existingAudio =
    post?.audio?.id &&
    post.audio.allowed_in_posts !== false &&
    post.audio.allowedInPosts !== false &&
    !post.audio.is_muted_dmca &&
    !post.audio.isMutedDmca
      ? post.audio
      : null;

  const videoUrl = safeMediaUrl(post?.media_url || post?.mediaUrl);
  const [totalDur, setTotalDur] = useState(() =>
    Math.max(1, Math.round(Number(post?.duration_seconds || post?.durationSeconds || 30)))
  );
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(MAX_PUBLIC_CLIP_SECONDS);
  const [soundTitle, setSoundTitle] = useState('');
  const [extracting, setExtracting] = useState(false);

  useEffect(() => {
    const v = videoPreviewRef.current;
    if (!open && v) {
      try {
        v.muted = true;
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        /* ignore */
      }
      return undefined;
    }
    if (!open || !post) return undefined;
    const baseDur = Math.max(
      1,
      Math.round(Number(post.duration_seconds || post.durationSeconds || 30))
    );
    setTotalDur(baseDur);
    setStartSec(0);
    setEndSec(Math.min(baseDur, MAX_PUBLIC_CLIP_SECONDS));
    setSoundTitle(
      isArabic ? `الصوت الأصلي — ${creatorName}` : `Original Sound — ${creatorName}`
    );
    return () => {
      try {
        if (v) {
          v.muted = true;
          v.pause();
        }
      } catch {
        /* ignore */
      }
    };
  }, [open, post, creatorName, isArabic]);

  useEffect(
    () => () => {
      try {
        const v = videoPreviewRef.current;
        if (v) {
          v.muted = true;
          v.pause();
          v.removeAttribute('src');
          v.load();
        }
      } catch {
        /* ignore */
      }
    },
    []
  );

  const clipLen = Math.max(1, Math.min(MAX_PUBLIC_CLIP_SECONDS, endSec - startSec));

  const handleStartChange = (rawVal) => {
    const nextStart = Math.max(0, Math.min(totalDur - 1, Number(rawVal) || 0));
    setStartSec(nextStart);
    setEndSec((prevEnd) => {
      const minEnd = Math.min(totalDur, nextStart + 1);
      const maxEnd = Math.min(totalDur, nextStart + MAX_PUBLIC_CLIP_SECONDS);
      return Math.max(minEnd, Math.min(maxEnd, Math.max(prevEnd, minEnd)));
    });
  };

  const handleEndChange = (rawVal) => {
    const maxEnd = Math.min(totalDur, startSec + MAX_PUBLIC_CLIP_SECONDS);
    const nextEnd = Math.max(startSec + 1, Math.min(maxEnd, Number(rawVal) || maxEnd));
    setEndSec(nextEnd);
  };

  const handlePreviewClip = () => {
    const v = videoPreviewRef.current;
    if (!v) return;
    try {
      v.currentTime = startSec;
      v.muted = false;
      void v.play();
    } catch {
      /* ignore */
    }
  };

  const handleUseExistingSound = () => {
    if (!existingAudio?.id) return;
    onOpenChange?.(false);
    navigate(`/create-moment?audio=${encodeURIComponent(existingAudio.id)}`);
  };

  const handleExtractAndUse = async () => {
    if (!user?.id) {
      onOpenChange?.(false);
      navigate('/auth');
      return;
    }
    if (!videoUrl || !post?.id || extracting) return;
    setExtracting(true);
    try {
      const { file, durationSec } = await extractAudioClipFromVideoUrl(
        videoUrl,
        startSec,
        startSec + clipLen,
        `post-${post.id}-sound`
      );
      const res = await registerQuotedPostAudio({
        sourcePostId: post.id,
        audioFile: file,
        title: soundTitle.trim() || (isArabic ? `الصوت الأصلي — ${creatorName}` : `Original Sound — ${creatorName}`),
        durationSec,
      });
      if (!res.success || !res.track?.id) {
        throw new Error(res.error || 'quote_audio_failed');
      }
      toast({
        title: isArabic
          ? 'تم اقتباس الصوت وإدراجه في المكتبة العامة بنجاح!'
          : 'Original sound extracted & added to Public Library!',
        description: isArabic
          ? `نُسب المقطع (${durationSec}ث) إلى ${creatorName} ويمكن استخدامه الآن في الفيديو الجديد.`
          : `Credited to ${creatorName} (${durationSec}s). Ready for your video!`,
      });
      onOpenChange?.(false);
      navigate(`/create-moment?audio=${encodeURIComponent(res.track.id)}`);
    } catch (err) {
      toast({
        title: isArabic ? 'تعذر اقتباس الصوت من الفيديو' : 'Could not extract audio clip',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setExtracting(false);
    }
  };

  if (!post) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="quote-audio-modal"
        className="max-w-md w-[94vw] max-h-[88dvh] overflow-y-auto border border-slate-200 bg-white text-slate-900 p-4 sm:p-5 dark:border-white/15 dark:bg-[#0f111a] dark:text-white"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <Scissors className="w-4 h-4 text-fuchsia-500" />
            <span>
              {existingAudio
                ? isArabic
                  ? 'استخدام الصوت في فيديو جديد'
                  : 'Use This Sound'
                : isArabic
                ? 'اقتباس الصوت الأصلي (حتى 30 ثانية)'
                : 'Quote Original Sound (up to 30s)'}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-white/65">
            {existingAudio
              ? isArabic
                ? 'هذا المقطع الصوتي متاح بالفعل في المكتبة العامة؛ سيتم زيادة عداد تداول الصوت الأصلي عند استخدامه.'
                : 'Use this public track directly for your next video and boost its creator usage counter.'
              : isArabic
              ? 'اختر الجزء المناسب من صوت الفيديو (بحد أقصى 30 ثانية) وسيُدرج تلقائياً في المكتبة العامة منسوباً لصاحب الفيديو الأصلي.'
              : 'Select up to 30 seconds from this video. It will be added automatically to the Public Library credited to the original creator.'}
          </DialogDescription>
        </DialogHeader>

        {existingAudio ? (
          <div className="space-y-3 text-xs pt-1">
            <div className="rounded-2xl border border-amber-300/70 bg-amber-50/60 p-3.5 space-y-2 dark:border-amber-500/30 dark:bg-amber-950/20">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shrink-0">
                  <Music2 className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                    {trackDisplayTitle(existingAudio, i18n.language)}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-white/65 truncate">
                    {existingAudio.original_source || existingAudio.artist_name || creatorName}
                  </div>
                </div>
              </div>
              {Number(existingAudio.usage_count || 0) > 0 && (
                <div className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-black/30 dark:text-amber-300">
                  <Trophy className="w-3 h-3" />
                  <span>
                    {isArabic
                      ? `استُخدم في ${Number(existingAudio.usage_count).toLocaleString()} فيديو`
                      : `Used in ${Number(existingAudio.usage_count).toLocaleString()} videos`}
                  </span>
                </div>
              )}
            </div>

            <Button
              type="button"
              onClick={handleUseExistingSound}
              className="w-full bg-gradient-to-r from-fuchsia-500 to-rose-500 hover:opacity-95 text-white font-extrabold text-xs"
            >
              <Sparkles className="w-4 h-4 me-1.5" />
              <span>{isArabic ? 'صناعة لحظة على هذا الصوت' : 'Create Moment with This Sound'}</span>
            </Button>
          </div>
        ) : (
          <div className="space-y-3.5 text-xs pt-1">
            {videoUrl && (
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-black dark:border-white/15">
                <video
                  ref={videoPreviewRef}
                  src={videoUrl}
                  crossOrigin="anonymous"
                  controls
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = Math.max(1, Math.round(e.currentTarget.duration || 30));
                    setTotalDur(dur);
                    setEndSec(Math.min(dur, MAX_PUBLIC_CLIP_SECONDS));
                  }}
                  onTimeUpdate={(e) => {
                    if (e.currentTarget.currentTime >= startSec + clipLen) {
                      e.currentTarget.pause();
                    }
                  }}
                  className="w-full max-h-44 object-contain"
                />
              </div>
            )}

            <div className="rounded-2xl border border-fuchsia-200/80 bg-fuchsia-50/50 p-3 space-y-2.5 dark:border-fuchsia-500/25 dark:bg-fuchsia-950/15">
              <div className="flex items-center justify-between gap-2 font-bold">
                <span>
                  {isArabic ? 'تحديد جزء الصوت المقتبس' : 'Clip Selection'}
                </span>
                <span className="rounded-full bg-fuchsia-600 text-white px-2 py-0.5 text-[10px]">
                  {formatEpisodeDuration(startSec)} – {formatEpisodeDuration(startSec + clipLen)} ({clipLen}s / 30s)
                </span>
              </div>

              <div className="space-y-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-600 dark:text-white/70">
                    {isArabic ? 'نقطة البداية:' : 'Start time:'} {formatEpisodeDuration(startSec)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, totalDur - 1)}
                    step={1}
                    value={startSec}
                    onChange={(e) => handleStartChange(e.target.value)}
                    className="w-full accent-fuchsia-600"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-600 dark:text-white/70">
                    {isArabic ? 'نقطة النهاية (بحد أقصى 30 ثانية):' : 'End time (max 30s clip):'} {formatEpisodeDuration(startSec + clipLen)}
                  </span>
                  <input
                    type="range"
                    min={Math.min(totalDur, startSec + 1)}
                    max={Math.min(totalDur, startSec + MAX_PUBLIC_CLIP_SECONDS)}
                    step={1}
                    value={startSec + clipLen}
                    onChange={(e) => handleEndChange(e.target.value)}
                    className="w-full accent-rose-500"
                  />
                </label>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handlePreviewClip}
                  className="w-full h-8 text-[11px] font-bold"
                >
                  <Play className="w-3.5 h-3.5 me-1" />
                  <span>{isArabic ? 'معاينة المقطع المحدد' : 'Preview Selected Clip'}</span>
                </Button>
              </div>
            </div>

            <div>
              <label className="font-bold block mb-1">
                {isArabic ? 'اسم المقطع في المكتبة العامة' : 'Public Library Sound Title'}
              </label>
              <Input
                value={soundTitle}
                onChange={(e) => setSoundTitle(e.target.value)}
                maxLength={120}
                className="h-9 text-xs"
              />
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-start gap-2 text-[11px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/20 dark:text-emerald-200">
              <User className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {isArabic
                  ? `سيتم إدراج المقطع تلقائياً في المكتبة العامة ونسبته لصاحب الفيديو الأصلي (${creatorName}) مع احتساب التداول للمسابقات.`
                  : `Added automatically to the Public Library & credited to ${creatorName} for future creator sound leaderboards.`}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => onOpenChange?.(false)}>
                {isArabic ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="button"
                disabled={extracting || !videoUrl}
                onClick={handleExtractAndUse}
                className="bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:opacity-95 text-white font-extrabold text-xs"
              >
                {extracting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                ) : (
                  <Check className="w-3.5 h-3.5 me-1.5" />
                )}
                <span>
                  {isArabic ? 'اقتباس وإدراج ثم التصوير' : 'Extract, Publish & Create'}
                </span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
