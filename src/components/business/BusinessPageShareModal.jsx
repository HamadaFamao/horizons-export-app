import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import FriendsPicker from '@/components/FriendsPicker';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { shareBusinessPageToFeed } from '@/lib/phase6Service';
import '@/components/famo-share-sheet.css';

export default function BusinessPageShareModal({
  open,
  onOpenChange,
  page,
  onPublished = null,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [feedCaption, setFeedCaption] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [publishingFeed, setPublishingFeed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !page) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => {
      if (e.key === 'Escape' && !publishingFeed) {
        onOpenChange?.(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, page, publishingFeed, onOpenChange]);

  if (!open || !page) return null;

  const shareOrigin =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? window.location.origin
      : 'https://getfamo.com';
  const pageUrl = `${shareOrigin}/business/${page.slug || page.id}`;
  const shareTitle = page.name || 'Famo Business Page';
  const shareText = page.tagline ? `${shareTitle} — ${page.tagline}` : shareTitle;

  const handlePublishToFeed = async () => {
    if (!user?.id) {
      onOpenChange?.(false);
      navigate('/auth');
      return;
    }
    setPublishingFeed(true);
    try {
      await shareBusinessPageToFeed(page.id, feedCaption.trim(), visibility);
      toast({
        title: t('phase7.business_share.published_feed_title'),
        description: t('phase7.business_share.published_feed_desc'),
      });
      setFeedCaption('');
      onPublished?.();
      onOpenChange?.(false);
    } catch (err) {
      const code = String(err?.message || '');
      toast({
        title: t('phase7.business_share.publish_failed'),
        description: code.includes('profile_quality_required')
          ? t('phase7.business_share.quality_required_hint')
          : err?.message,
        variant: 'destructive',
      });
    } finally {
      setPublishingFeed(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      toast({ title: t('s1.share.link_copied') });
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast({ title: t('s1.share.copy_failed'), variant: 'destructive' });
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: shareTitle,
        text: shareText,
        url: pageUrl,
      });
    } catch {
      /* cancelled */
    }
  };

  const encodedUrl = encodeURIComponent(pageUrl);
  const encodedText = encodeURIComponent(`${shareText}\n${pageUrl}`);

  const externalTargets = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      cls: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:border-emerald-400/35 dark:text-emerald-200 dark:hover:bg-emerald-500/25',
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareText)}`,
      cls: 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100 dark:bg-sky-500/15 dark:border-sky-400/35 dark:text-sky-200 dark:hover:bg-sky-500/25',
    },
    {
      id: 'facebook',
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      cls: 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100 dark:bg-blue-500/15 dark:border-blue-400/35 dark:text-blue-200 dark:hover:bg-blue-500/25',
    },
    {
      id: 'x',
      label: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodedUrl}`,
      cls: 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200 dark:bg-white/10 dark:border-white/20 dark:text-white dark:hover:bg-white/20',
    },
  ];

  const visualBannerSrc = page.cover_url || page.logo_url || null;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden overscroll-none"
      onClick={(e) => {
        if (e.target === e.currentTarget && !publishingFeed) {
          onOpenChange?.(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        dir={i18n.dir()}
        className="w-full sm:max-w-md max-w-full max-h-[88dvh] sm:max-h-[85dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white border-t sm:border border-slate-200 text-slate-900 shadow-2xl box-border dark:bg-[#0f111a] dark:border-white/15 dark:text-white"
      >
        {/* Pinned Header */}
        <div className="shrink-0 px-4 pt-4 pb-3 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white truncate">
              <Share2 className="w-5 h-5 text-amber-500 shrink-0" />
              <span className="truncate">{t('phase7.business_share.modal_title')}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-white/65 line-clamp-2">
              {t('phase7.business_share.modal_subtitle')}
            </p>
          </div>
          <button
            type="button"
            disabled={publishingFeed}
            onClick={() => onOpenChange?.(false)}
            aria-label={t('s1.share.close')}
            className="shrink-0 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition dark:bg-white/10 dark:hover:bg-white/20 dark:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 w-full max-w-full overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-4 space-y-3.5">
          {/* Rich Link & Image Preview Strip */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden w-full min-w-0 dark:border-white/10 dark:bg-white/[0.04]">
            {visualBannerSrc && (
              <div className="h-24 w-full bg-slate-200 dark:bg-[#161926] overflow-hidden relative">
                <img
                  src={visualBannerSrc}
                  alt={page.name}
                  className={
                    page.cover_url
                      ? 'w-full h-full object-cover'
                      : 'w-full h-full object-cover blur-md scale-110 opacity-75'
                  }
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              </div>
            )}
            <div className="p-3 flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#161926] overflow-hidden shrink-0 flex items-center justify-center border border-slate-200 dark:border-white/10">
                {page.logo_url ? (
                  <img src={page.logo_url} alt={page.name} className="w-full h-full object-cover" />
                ) : (
                  <Building2 className="w-5 h-5 text-amber-500" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-bold text-sm text-slate-900 dark:text-white min-w-0">
                  <span className="truncate">{page.name}</span>
                  <VerifiedCheckBadge verified={page.is_verified} size="sm" />
                </div>
                {page.tagline && (
                  <p className="text-[11px] text-slate-600 dark:text-white/70 truncate">{page.tagline}</p>
                )}
                <div className="text-[11px] text-amber-700 dark:text-amber-300/90 truncate" dir="ltr">
                  {pageUrl}
                </div>
              </div>
            </div>
          </div>

          {/* 1. Inside Famo — Publish to Public Feed */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-3 w-full min-w-0 dark:border-amber-400/25 dark:bg-amber-500/[0.06]">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{t('phase7.business_share.publish_feed_heading')}</span>
            </div>

            <Textarea
              rows={2}
              value={feedCaption}
              onChange={(e) => setFeedCaption(e.target.value)}
              maxLength={400}
              placeholder={t('phase7.business_share.caption_placeholder', { name: page.name })}
              className="w-full bg-white border-slate-200 text-slate-900 text-xs placeholder:text-slate-400 dark:bg-black/30 dark:border-white/15 dark:text-white dark:placeholder:text-white/40"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 dark:border-white/15 dark:bg-[#171a26] dark:text-white"
              >
                <option value="public">{t('phase7.business_share.vis_public')}</option>
                <option value="followers">{t('phase7.business_share.vis_followers')}</option>
                <option value="friends">{t('phase7.business_share.vis_friends')}</option>
              </select>

              <Button
                type="button"
                size="sm"
                disabled={publishingFeed}
                onClick={handlePublishToFeed}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 text-slate-950 font-black"
              >
                {publishingFeed ? (
                  <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                ) : (
                  <Send className="w-3.5 h-3.5 me-1.5" />
                )}
                {t('phase7.business_share.publish_feed_btn')}
              </Button>
            </div>
          </div>

          {/* 2. Inside Famo — Direct Chat Share */}
          {user?.id && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 w-full max-w-full min-w-0 overflow-hidden dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white/90">
                <MessageCircle className="w-4 h-4 text-sky-500 shrink-0" />
                <span>{t('phase7.business_share.send_chat_heading')}</span>
              </div>
              <div className="w-full max-w-full min-w-0 overflow-hidden dark:[&_input]:!text-white dark:[&_.famo-share-search]:!bg-black/35 dark:[&_.famo-share-search]:!border-white/15 dark:[&_.famo-share-hint]:!text-white/55 dark:[&_.famo-share-person]:!text-white/90">
                <FriendsPicker
                  variant="share"
                  ar={isRtl}
                  actionLabel={t('s1.share.share_with')}
                  onSelect={(person) => {
                    onOpenChange?.(false);
                    navigate(`/messages/${person.id}`, {
                      state: {
                        contentShare: {
                          kind: 'business',
                          id: String(page.id),
                          recipient: person.id,
                        },
                      },
                    });
                  }}
                />
              </div>
            </div>
          )}

          {/* 3. Outside Famo — Copy Link, Native Share & External Social Apps */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 w-full min-w-0 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white/90">
              <Globe className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{t('phase7.business_share.share_outside_heading')}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopyLink}
                className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-white/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
              >
                {copied ? <Check className="w-3.5 h-3.5 me-1.5 text-emerald-500 shrink-0" /> : <Copy className="w-3.5 h-3.5 me-1.5 shrink-0" />}
                <span className="truncate">{copied ? t('phase7.business_share.copied_btn') : t('s1.share.copy_link')}</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleNativeShare}
                className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
              >
                <Share2 className="w-3.5 h-3.5 me-1.5 shrink-0" />
                <span className="truncate">{t('s1.share.share_externally')}</span>
              </Button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {externalTargets.map((target) => (
                <a
                  key={target.id}
                  href={target.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-bold transition ${target.cls}`}
                >
                  <span className="truncate">{target.label}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
