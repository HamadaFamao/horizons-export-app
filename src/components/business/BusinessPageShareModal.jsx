import React, { useState } from 'react';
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
} from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import FriendsPicker from '@/components/FriendsPicker';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { shareBusinessPageToFeed } from '@/lib/phase6Service';

export default function BusinessPageShareModal({ open, onOpenChange, page }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [feedCaption, setFeedCaption] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [publishingFeed, setPublishingFeed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!page) return null;

  const pageUrl = `${window.location.origin}/business/${page.slug || page.id}`;
  const shareTitle = page.name || 'Famo Business Page';
  const shareText = page.tagline
    ? `${shareTitle} — ${page.tagline}`
    : shareTitle;

  const handlePublishToFeed = async () => {
    if (!user?.id) {
      onOpenChange(false);
      navigate('/login');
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
      onOpenChange(false);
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
      cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25',
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareText)}`,
      cls: 'bg-sky-500/15 border-sky-400/35 text-sky-200 hover:bg-sky-500/25',
    },
    {
      id: 'facebook',
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      cls: 'bg-blue-500/15 border-blue-400/35 text-blue-200 hover:bg-blue-500/25',
    },
    {
      id: 'x',
      label: 'X',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodedUrl}`,
      cls: 'bg-white/10 border-white/20 text-white hover:bg-white/20',
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={i18n.dir()}
        className="max-w-lg w-[95vw] max-h-[88dvh] overflow-y-auto bg-[#0f111a] border border-white/15 text-white p-5 space-y-4"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Share2 className="w-5 h-5 text-amber-400" />
            {t('phase7.business_share.modal_title')}
          </DialogTitle>
          <DialogDescription className="text-xs text-white/65">
            {t('phase7.business_share.modal_subtitle')}
          </DialogDescription>
        </DialogHeader>

        {/* Preview Strip */}
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <div className="w-11 h-11 rounded-xl bg-[#161926] overflow-hidden shrink-0 flex items-center justify-center border border-white/10">
            {page.logo_url ? (
              <img src={page.logo_url} alt={page.name} className="w-full h-full object-cover" />
            ) : (
              <Building2 className="w-5 h-5 text-amber-400" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-bold text-sm text-white truncate">
              <span className="truncate">{page.name}</span>
              <VerifiedCheckBadge verified={page.is_verified} size="sm" />
            </div>
            <div className="text-[11px] text-amber-300/90 truncate" dir="ltr">
              {pageUrl}
            </div>
          </div>
        </div>

        {/* 1. Inside Famo — Publish to Public Feed */}
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.06] p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>{t('phase7.business_share.publish_feed_heading')}</span>
          </div>

          <Textarea
            rows={2}
            value={feedCaption}
            onChange={(e) => setFeedCaption(e.target.value)}
            maxLength={400}
            placeholder={t('phase7.business_share.caption_placeholder', { name: page.name })}
            className="bg-black/30 border-white/15 text-white text-xs placeholder:text-white/40"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className="h-9 rounded-xl border border-white/15 bg-[#171a26] px-3 text-xs text-white"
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
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-white/90">
              <MessageCircle className="w-4 h-4 text-sky-400" />
              <span>{t('phase7.business_share.send_chat_heading')}</span>
            </div>
            <FriendsPicker
              variant="share"
              ar={isRtl}
              actionLabel={t('s1.share.share_with')}
              onSelect={(person) => {
                onOpenChange(false);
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
        )}

        {/* 3. Outside Famo — Copy Link, Native Share & External Social Apps */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white/90">
            <Globe className="w-4 h-4 text-emerald-400" />
            <span>{t('phase7.business_share.share_outside_heading')}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyLink}
              className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              {copied ? <Check className="w-3.5 h-3.5 me-1.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 me-1.5" />}
              {copied ? t('phase7.business_share.copied_btn') : t('s1.share.copy_link')}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleNativeShare}
              className="border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 hover:text-white"
            >
              <Share2 className="w-3.5 h-3.5 me-1.5" />
              {t('s1.share.share_externally')}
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
                <span>{target.label}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
