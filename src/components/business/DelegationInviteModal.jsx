import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Coins,
  FileText,
  Loader2,
  Lock,
  Megaphone,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  clientRespondDelegation,
  getDelegationInvitePreview,
} from '@/lib/dualTrackAgency';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/components/ui/use-toast';

const DEFAULT_SCOPES = {
  manage_campaigns: true,
  publish_posts: true,
  view_analytics: true,
};

function resolveDelegationErrorMessage(err, t) {
  const code = String(err?.code || err?.message || '').trim();
  switch (code) {
    case 'team_member_cannot_be_client':
      return t('s4.dualTrack.errTeamMemberCannotBeClient', {
        defaultValue: 'Agency owners and team members cannot become delegated clients of their own agency.',
      });
    case 'delegation_already_active':
      return t('s4.dualTrack.errDelegationAlreadyActive', {
        defaultValue: 'You already have an active delegation with this advertising agency.',
      });
    case 'invite_expired':
      return t('s4.dualTrack.errInviteExpired', {
        defaultValue: 'This delegation invite has expired.',
      });
    case 'delegation_not_pending':
      return t('s4.dualTrack.errDelegationNotPending', {
        defaultValue: 'This delegation invitation has already been responded to.',
      });
    case 'invalid_business_page':
      return t('s4.dualTrack.errInvalidBusinessPage', {
        defaultValue: 'The selected Business Page is inactive or not owned by your account.',
      });
    case 'not_authorized':
      return t('s4.dualTrack.errDelegationNotAuthorized', {
        defaultValue: 'This invitation belongs to a different FAMO account.',
      });
    default:
      return err?.message || t('s4.dualTrack.errRespondFailed', {
        defaultValue: 'Could not submit your response. Please try again.',
      });
  }
}

export default function DelegationInviteModal({
  open,
  inviteToken = '',
  delegation = null,
  myPages = [],
  onClose,
  onResponded,
}) {
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();

  const [previewData, setPreviewData] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [businessPageId, setBusinessPageId] = useState('');
  const [scopes, setScopes] = useState(DEFAULT_SCOPES);
  const [submittingDecision, setSubmittingDecision] = useState('');

  useEffect(() => {
    if (!open) return undefined;

    if (delegation) {
      setPreviewData(null);
      setPreviewError('');
      setLoadingPreview(false);
      return undefined;
    }

    const token = String(inviteToken || '').trim();
    if (!token) {
      setPreviewData(null);
      setPreviewError(
        t('s4.dualTrack.inviteNotFound', {
          defaultValue: 'This delegation invitation link is invalid or no longer available.',
        })
      );
      setLoadingPreview(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingPreview(true);
    setPreviewError('');
    getDelegationInvitePreview(token)
      .then((res) => {
        if (cancelled) return;
        if (!res || res.success === false) {
          setPreviewError(
            t('s4.dualTrack.inviteNotFound', {
              defaultValue: 'This delegation invitation link is invalid or no longer available.',
            })
          );
          setPreviewData(null);
          return;
        }
        setPreviewData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setPreviewError(
          err?.message ||
            t('s4.dualTrack.inviteNotFound', {
              defaultValue: 'This delegation invitation link is invalid or no longer available.',
            })
        );
        setPreviewData(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, delegation, inviteToken, t]);

  const resolved = useMemo(() => {
    if (delegation) {
      return {
        delegationId: delegation.id || null,
        inviteToken: inviteToken || delegation.invite_token || '',
        agencyName: delegation.agency?.name || '',
        agencyLogo: delegation.agency?.logo_url || '',
        agencyCode: delegation.agency?.agency_code || '',
        agencyType: delegation.agency?.agency_type || 'ad_agency',
        note: delegation.note || '',
        status: delegation.status || 'pending',
        expiresAt: delegation.expires_at || null,
        scopes: delegation.scopes || DEFAULT_SCOPES,
        businessPage: delegation.business_page || null,
        businessPageId: delegation.business_page_id || delegation.business_page?.id || '',
      };
    }
    if (previewData) {
      return {
        delegationId: previewData.delegation_id || null,
        inviteToken: String(inviteToken || '').trim(),
        agencyName: previewData.agency_name || '',
        agencyLogo: previewData.agency_logo || '',
        agencyCode: previewData.agency_code || '',
        agencyType: previewData.agency_type || 'ad_agency',
        note: previewData.note || '',
        status: previewData.status || (previewData.already_accepted ? 'active' : 'pending'),
        expiresAt: previewData.expires_at || null,
        scopes: previewData.scopes || DEFAULT_SCOPES,
        businessPage: previewData.business_page || null,
        businessPageId: previewData.business_page?.id || '',
      };
    }
    return null;
  }, [delegation, previewData, inviteToken]);

  useEffect(() => {
    if (!open || !resolved) return;
    setBusinessPageId(resolved.businessPageId || '');
    const src = resolved.scopes || {};
    setScopes({
      manage_campaigns: src.manage_campaigns !== false,
      publish_posts: src.publish_posts !== false,
      view_analytics: src.view_analytics !== false,
    });
  }, [open, resolved]);

  const isExpired = Boolean(
    resolved?.expiresAt &&
      Number.isFinite(Date.parse(resolved.expiresAt)) &&
      Date.parse(resolved.expiresAt) < Date.now()
  );
  const effectiveStatus = resolved?.status === 'pending' && isExpired ? 'expired' : resolved?.status;
  const canRespond = Boolean(resolved && effectiveStatus === 'pending');
  const hasAnyScope = Boolean(scopes.manage_campaigns || scopes.publish_posts || scopes.view_analytics);

  const scopeOptions = [
    {
      key: 'manage_campaigns',
      icon: Megaphone,
      title: t('s4.dualTrack.scopeManageCampaigns', { defaultValue: 'Manage Ad Campaigns' }),
      desc: t('s4.dualTrack.scopeManageCampaignsDesc', {
        defaultValue: 'Create and submit campaigns funded exclusively by Promo Cards you approve.',
      }),
    },
    {
      key: 'publish_posts',
      icon: FileText,
      title: t('s4.dualTrack.scopePublishPosts', { defaultValue: 'Publish Business Page Posts' }),
      desc: t('s4.dualTrack.scopePublishPostsDesc', {
        defaultValue: 'Publish promotional posts on your delegated Business Page.',
      }),
    },
    {
      key: 'view_analytics',
      icon: BarChart3,
      title: t('s4.dualTrack.scopeViewAnalytics', { defaultValue: 'View Campaign Analytics' }),
      desc: t('s4.dualTrack.scopeViewAnalyticsDesc', {
        defaultValue: 'Inspect impressions, clicks, and status on delegated campaigns.',
      }),
    },
  ];

  const handleToggleScope = (key) => {
    if (!canRespond || submittingDecision) return;
    setScopes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDecision = async (decision) => {
    if (!resolved || !canRespond || submittingDecision) return;
    if (decision === 'accept' && !hasAnyScope) {
      toast({
        title: t('s4.dualTrack.selectAtLeastOneScopeTitle', {
          defaultValue: 'Select at least one permission',
        }),
        description: t('s4.dualTrack.selectAtLeastOneScopeDesc', {
          defaultValue: 'Enable at least one delegation scope before accepting.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setSubmittingDecision(decision);
    try {
      const res = await clientRespondDelegation({
        delegationId: resolved.delegationId || null,
        inviteToken: resolved.inviteToken || null,
        decision,
        businessPageId: decision === 'accept' ? businessPageId || null : null,
        scopes: decision === 'accept' ? scopes : null,
      });

      toast({
        title:
          decision === 'accept'
            ? t('s4.dualTrack.delegationAcceptedTitle', { defaultValue: 'Agency Delegation Approved' })
            : t('s4.dualTrack.delegationDeclinedTitle', { defaultValue: 'Invitation Declined' }),
        description:
          decision === 'accept'
            ? t('s4.dualTrack.delegationAcceptedDesc', {
                agency: resolved.agencyName,
                defaultValue: '{{agency}} is now authorized. You can fund Promo Cards or revoke access anytime.',
              })
            : t('s4.dualTrack.delegationDeclinedDesc', {
                agency: resolved.agencyName,
                defaultValue: 'You declined the delegation invitation from {{agency}}.',
              }),
      });
      await onResponded?.(res, decision);
      onClose?.();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.delegationRespondFailedTitle', {
          defaultValue: 'Could not update delegation',
        }),
        description: resolveDelegationErrorMessage(err, t),
        variant: 'destructive',
      });
    } finally {
      setSubmittingDecision('');
    }
  };

  const selectablePages = useMemo(() => {
    const map = new Map();
    (myPages || []).forEach((p) => {
      if (p?.id) map.set(p.id, p);
    });
    if (resolved?.businessPage?.id && !map.has(resolved.businessPage.id)) {
      map.set(resolved.businessPage.id, resolved.businessPage);
    }
    return Array.from(map.values());
  }, [myPages, resolved?.businessPage]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !submittingDecision) onClose?.();
      }}
    >
      <DialogContent
        dir={dir}
        className="max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
      >
        <DialogHeader className="text-start pe-7 rtl:ps-7 rtl:pe-0">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {t('s4.dualTrack.inviteModalTitle', {
                defaultValue: 'Ad Agency Delegation Request',
              })}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 text-start">
            {t('s4.dualTrack.inviteModalSubtitle', {
              defaultValue: 'Review the agency identity, limit scope to your Business Page, and keep full control over your funds.',
            })}
          </DialogDescription>
        </DialogHeader>

        {loadingPreview ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
            <span>
              {t('s4.dualTrack.loadingInvitePreview', {
                defaultValue: 'Loading delegation invitation...',
              })}
            </span>
          </div>
        ) : previewError || !resolved ? (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                {t('s4.dualTrack.inviteUnavailableTitle', {
                  defaultValue: 'Invitation Unavailable',
                })}
              </div>
              <p>
                {previewError ||
                  t('s4.dualTrack.inviteNotFound', {
                    defaultValue: 'This delegation invitation link is invalid or no longer available.',
                  })}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Agency Identity Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 overflow-hidden flex items-center justify-center shrink-0">
                  {resolved.agencyLogo ? (
                    <img
                      src={resolved.agencyLogo}
                      alt={resolved.agencyName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Megaphone className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                    {resolved.agencyName || t('s4.dualTrack.unknownAgency', { defaultValue: 'Advertising Agency' })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-400/30 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                      <Megaphone className="w-3 h-3" />
                      {t('s4.dualTrack.trackAdAgency', { defaultValue: 'Advertising Agency' })}
                    </span>
                    {resolved.agencyCode && (
                      <span
                        dir="ltr"
                        className="inline-flex items-center rounded-full bg-slate-200/80 dark:bg-slate-700/80 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {resolved.agencyCode}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {resolved.note && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 px-3 py-2 text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 me-1">
                    {t('s4.dualTrack.inviterNoteLabel', { defaultValue: 'Note:' })}
                  </span>
                  <span>{resolved.note}</span>
                </div>
              )}
            </div>

            {effectiveStatus !== 'pending' && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 p-3 flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {effectiveStatus === 'active'
                    ? t('s4.dualTrack.inviteAlreadyActiveBanner', {
                        defaultValue: 'This delegation invitation has already been accepted and is currently active.',
                      })
                    : effectiveStatus === 'expired'
                    ? t('s4.dualTrack.inviteExpiredBanner', {
                        defaultValue: 'This delegation invitation has expired. Ask the agency to send a new link.',
                      })
                    : t('s4.dualTrack.inviteClosedBanner', {
                        status: effectiveStatus,
                        defaultValue: 'This invitation is no longer pending (status: {{status}}).',
                      })}
                </span>
              </div>
            )}

            {/* Business Page Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="delegation-business-page"
                className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200"
              >
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>
                  {t('s4.dualTrack.businessPageScopeLabel', {
                    defaultValue: 'Business Page Scope',
                  })}
                </span>
              </label>
              <select
                id="delegation-business-page"
                value={businessPageId}
                disabled={!canRespond || Boolean(submittingDecision)}
                onChange={(e) => setBusinessPageId(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60"
              >
                <option value="">
                  {t('s4.dualTrack.allMyBusinessPages', {
                    defaultValue: 'Open to all my Business Pages',
                  })}
                </option>
                {selectablePages.map((page) => (
                  <option key={page.id} value={page.id}>
                    {page.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('s4.dualTrack.businessPageScopeHint', {
                  defaultValue: 'Restrict this agency to one specific Business Page or leave open across your pages.',
                })}
              </p>
            </div>

            {/* Permission Scope Checkboxes */}
            <div className="space-y-2">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {t('s4.dualTrack.permissionScopesTitle', {
                  defaultValue: 'Granted Agency Permissions',
                })}
              </div>
              <div className="space-y-2">
                {scopeOptions.map((opt) => {
                  const Icon = opt.icon;
                  const checked = Boolean(scopes[opt.key]);
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-3 rounded-xl border p-2.5 cursor-pointer transition ${
                        checked
                          ? 'border-sky-300 dark:border-sky-500/40 bg-sky-50/70 dark:bg-sky-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30'
                      } ${!canRespond ? 'opacity-65 cursor-not-allowed' : ''}`}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={!canRespond || Boolean(submittingDecision)}
                        onCheckedChange={() => handleToggleScope(opt.key)}
                        className="mt-0.5"
                      />
                      <Icon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{opt.title}</div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">{opt.desc}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Client Protection Guarantee Card */}
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-gradient-to-br from-emerald-50 to-sky-50 dark:from-emerald-950/60 dark:to-sky-950/60 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {t('s4.dualTrack.clientProtectionTitle', {
                    defaultValue: 'Client Protection Guarantee',
                  })}
                </span>
              </div>
              <ul className="space-y-2 text-[11px] text-emerald-950 dark:text-emerald-100/90">
                <li className="flex items-start gap-2">
                  <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {t('s4.dualTrack.guaranteeNoWalletOrFamilyAccess', {
                      defaultValue: 'Agency CANNOT join your Family chat, view private messages, change security settings, or withdraw from your personal wallet.',
                    })}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Coins className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  <span>
                    {t('s4.dualTrack.guaranteePromoCardsZeroMarkup', {
                      defaultValue: 'Campaigns require Promo Cards you fund yourself at standard published FAMO prices (0% markup).',
                    })}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {t('s4.dualTrack.guaranteeOneClickRevoke', {
                      defaultValue: 'You can revoke delegation anytime in 1 click, auto-refunding all unused Promo Card Coins immediately.',
                    })}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2 pt-2">
          {canRespond ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(submittingDecision)}
                onClick={() => handleDecision('decline')}
                className="border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                {submittingDecision === 'decline' ? (
                  <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                ) : (
                  <XCircle className="w-4 h-4 me-1.5" />
                )}
                {t('s4.dualTrack.declineBtn', { defaultValue: 'Decline' })}
              </Button>
              <Button
                type="button"
                disabled={Boolean(submittingDecision) || !hasAnyScope}
                onClick={() => handleDecision('accept')}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                {submittingDecision === 'accept' ? (
                  <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 me-1.5" />
                )}
                {t('s4.dualTrack.acceptDelegationBtn', { defaultValue: 'Approve Delegation' })}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => onClose?.()}
              className="border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              {t('s4.dualTrack.closeBtn', { defaultValue: 'Close' })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
