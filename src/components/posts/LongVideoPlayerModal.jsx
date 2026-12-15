import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Download,
  Eye,
  Film,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  Share2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import FamoVideoWatermark from '@/components/posts/FamoVideoWatermark';
import PostSeriesBar from '@/components/posts/PostSeriesBar';
import PostAudioBadge from '@/components/posts/PostAudioBadge';
import QuoteAudioModal from '@/components/posts/QuoteAudioModal';
import ContentShareDialog from '@/components/ContentShareDialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { downloadVideoWithFamoWatermark } from '@/lib/videoWatermarkDownload';
import { formatEpisodeDuration } from '@/lib/videoFormatHelpers';
import { resolvePostDisplayIdentity, safeMediaUrl } from '@/lib/postsService';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export default function LongVideoPlayerModal({
  open,
  post,
  onClose,
  onSelectPost,
  isOwner = false,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const videoRef = useRef(null);
  const stageRef = useRef(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() => Number(post?.duration_seconds || 0));
  const [speedIdx, setSpeedIdx] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const mediaUrl = safeMediaUrl(post?.media_url || post?.mediaUrl);
  const posterUrl = safeMediaUrl(post?.thumbnail_url || post?.thumbnailUrl);
  const identity = resolvePostDisplayIdentity(post);
  const creatorHandle = identity?.username || identity?.profileId || '';

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape' && !quoteOpen && !shareOpen) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, quoteOpen, shareOpen, onClose]);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(Number(post?.duration_seconds || 0));
    setSpeedIdx(1);
    setPlaying(false);
  }, [post?.id, post?.duration_seconds]);

  if (!open || !post) return null;

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const skipBy = (delta) => {
    const v = videoRef.current;
    if (!v) return;
    const next = Math.max(0, Math.min(v.duration || duration || 0, v.currentTime + delta));
    v.currentTime = next;
    setCurrentTime(next);
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
    setSpeedIdx(nextIdx);
    if (videoRef.current) {
      videoRef.current.playbackRate = SPEED_OPTIONS[nextIdx];
    }
  };

  const handleFullscreen = () => {
    const el = stageRef.current || videoRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else if (el.requestFullscreen) {
      void el.requestFullscreen();
    } else if (videoRef.current?.webkitEnterFullscreen) {
      videoRef.current.webkitEnterFullscreen();
    }
  };

  const handleDownload = async () => {
    if (!mediaUrl || downloading) return;
    setDownloading(true);
    setDownloadPct(0);
    try {
      const res = await downloadVideoWithFamoWatermark({
        videoUrl: mediaUrl,
        creatorHandle,
        postId: post.id,
        durationSeconds: duration || post.duration_seconds || 0,
        onProgress: (p) => setDownloadPct(Math.round(p * 100)),
      });
      toast({
        title: res.watermarked
          ? isAr ? 'تم حفظ الفيديو بعلامة فامو المائية!' : 'Saved video with FAMO watermark!'
          : isAr ? 'بدأ تنزيل الفيديو إلى جهازك' : 'Video download started',
      });
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنزيل الفيديو' : 'Download failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setDownloading(false);
      setDownloadPct(0);
    }
  };

  return createPortal(
    <div
      data-testid="long-video-cinema-player"
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[125] bg-black/90 backdrop-blur-md flex flex-col justify-between overflow-y-auto text-white"
    >
      {/* Top Cinema Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300 shrink-0">
            <Film className="w-3.5 h-3.5" />
            <span>{isAr ? 'فيديو طويل / حلقة' : 'Full Video / Episode'}</span>
          </span>
          {duration > 0 && (
            <span className="text-xs font-semibold text-white/75 tabular-nums shrink-0">
              {formatEpisodeDuration(duration)}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-xs text-white/65 tabular-nums">
            <Eye className="w-3.5 h-3.5" />
            {Number(post.view_count || 0).toLocaleString()}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق المشغل' : 'Close Player'}
          className="h-9 w-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Center Video Stage */}
      <div className="max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 flex-1 flex flex-col justify-center gap-3">
        <div
          ref={stageRef}
          className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl flex items-center justify-center"
        >
          {mediaUrl && (
            <video
              ref={videoRef}
              src={mediaUrl}
              poster={posterUrl || undefined}
              playsInline
              autoPlay
              muted={muted}
              onClick={togglePlay}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setDuration(dur);
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              className="h-full w-full object-contain cursor-pointer"
            />
          )}

          <FamoVideoWatermark
            handle={creatorHandle}
            className="absolute top-3 end-3 z-10"
          />

          {!playing && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isAr ? 'تشغيل' : 'Play'}
              className="absolute inset-0 flex items-center justify-center bg-black/25"
            >
              <span className="h-16 w-16 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-xl hover:scale-105 transition">
                <Play className="w-7 h-7 fill-current ms-0.5" />
              </span>
            </button>
          )}
        </div>

        {/* Custom Cinema Controls Bar */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-mono tabular-nums text-white/80 shrink-0">
              {formatEpisodeDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, Math.floor(duration || 1))}
              value={Math.min(Math.floor(currentTime), Math.max(1, Math.floor(duration || 1)))}
              onChange={(e) => {
                const val = Number(e.target.value) || 0;
                if (videoRef.current) videoRef.current.currentTime = val;
                setCurrentTime(val);
              }}
              className="w-full accent-amber-500 cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-white/60 shrink-0">
              {formatEpisodeDuration(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                onClick={togglePlay}
                className="h-8 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs"
              >
                {playing ? <Pause className="w-3.5 h-3.5 me-1" /> : <Play className="w-3.5 h-3.5 me-1" />}
                <span>{playing ? (isAr ? 'إيقاف' : 'Pause') : (isAr ? 'تشغيل' : 'Play')}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => skipBy(-10)}
                className="h-8 text-xs text-white hover:bg-white/10"
              >
                <RotateCcw className="w-3.5 h-3.5 me-1" />
                10s
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => skipBy(10)}
                className="h-8 text-xs text-white hover:bg-white/10"
              >
                10s
                <RotateCw className="w-3.5 h-3.5 ms-1" />
              </Button>
              <button
                type="button"
                onClick={cycleSpeed}
                className="h-8 px-2.5 rounded-md border border-white/20 bg-white/10 text-[11px] font-extrabold hover:bg-white/20"
              >
                {SPEED_OPTIONS[speedIdx]}x
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="h-8 w-8 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleFullscreen}
                aria-label={isAr ? 'ملء الشاشة' : 'Fullscreen'}
                className="h-8 w-8 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  videoRef.current?.pause();
                  setQuoteOpen(true);
                }}
                className="h-8 border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100 hover:bg-fuchsia-500/25 text-xs font-bold"
              >
                <Scissors className="w-3.5 h-3.5 me-1" />
                <span>{isAr ? 'اقتباس الصوت' : 'Quote Sound'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={downloading}
                onClick={handleDownload}
                className="h-8 border-white/25 bg-white/10 text-white hover:bg-white/20 text-xs font-bold"
              >
                {downloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                ) : (
                  <Download className="w-3.5 h-3.5 me-1" />
                )}
                <span>
                  {downloading
                    ? `${downloadPct || 1}%`
                    : isAr
                    ? 'تحميل'
                    : 'Download'}
                </span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShareOpen(true)}
                className="h-8 border-white/25 bg-white/10 text-white hover:bg-white/20 text-xs font-bold"
              >
                <Share2 className="w-3.5 h-3.5 me-1" />
                <span>{isAr ? 'مشاركة' : 'Share'}</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Episode Meta, Series Bar, & Audio */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {identity?.name && (
              <Link
                to={identity.profilePath || '/profile'}
                onClick={() => onClose?.()}
                className="inline-flex items-center gap-2 font-bold text-white hover:text-amber-300"
              >
                {identity.avatarUrl && (
                  <img src={identity.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
                )}
                <span>{identity.name}</span>
              </Link>
            )}
            {post.series?.id && (
              <PostSeriesBar
                postId={post.id}
                seriesPreview={post.series}
                isOwner={isOwner}
                onSelectPost={(targetPost) => onSelectPost?.(targetPost)}
              />
            )}
          </div>
          {post.caption && (
            <p dir="auto" className="text-white/85 whitespace-pre-line leading-relaxed">
              {post.caption}
            </p>
          )}
          {post.audio && (
            <PostAudioBadge
              audio={post.audio}
              tone="dark"
              onUseSound={() => {
                videoRef.current?.pause();
                setQuoteOpen(true);
              }}
            />
          )}
        </div>
      </div>

      <QuoteAudioModal
        open={quoteOpen}
        onOpenChange={setQuoteOpen}
        post={post}
        isAr={isAr}
      />

      <ContentShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        content={{
          kind: 'post',
          id: post.id,
          title: post.caption || identity?.name || 'Famo Video',
          path: `/post/${post.id}`,
        }}
      />
    </div>,
    document.body
  );
}
