import './agency-responsive.css';
import FamilyActivitySeen from '@/components/family/FamilyActivitySeen.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { AGENCY_TRACKS, hasAdAgencyTrack, hasCreatorTrack, normalizeAgencyTrack } from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Megaphone, PlusCircle, Search, Sparkles, Users } from 'lucide-react';
import CreateFamilyRequestModal from '@/components/family/CreateFamilyRequestModal';

const TABLE_CANDIDATES = ['agencies', 'families'];

export default function AgencySection({ profile, onProfileUpdate }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const familyId = profile?.family_id ?? profile?.agency_id ?? null;
  const familyName = profile?.family_name ?? profile?.agency_name ?? null;
  const familyCode = profile?.family_code ?? profile?.agency_code ?? null;

  const isInFamily = !!familyId || !!familyName;

  const [loading, setLoading] = useState(true);
  const [families, setFamilies] = useState([]);
  const [memberCounts, setMemberCounts] = useState({});
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState('all');
  const [requestingId, setRequestingId] = useState(null);
  const [inlineError, setInlineError] = useState('');

  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [myPendingRequests, setMyPendingRequests] = useState([]);
  const [myInvites, setMyInvites] = useState([]);
  const [agencyNameMap, setAgencyNameMap] = useState({});

  const [cancelingId, setCancelingId] = useState(null);
  const [createFamilyOpen, setCreateFamilyOpen] = useState(false);
  const [acceptingInviteId, setAcceptingInviteId] = useState(null);
  const [rejectingInviteId, setRejectingInviteId] = useState(null);

  const pendingFromInbox = useMemo(() => {
    const pr = Array.isArray(myPendingRequests) && myPendingRequests.length > 0;
    const pi = Array.isArray(myInvites) && myInvites.some((x) => (x?.status || '').toLowerCase() === 'pending');
    return pr || pi;
  }, [myPendingRequests, myInvites]);

  const pendingFamilyRequest =
    profile?.family_request_status === 'pending' ||
    profile?.agency_request_status === 'pending' ||
    profile?.agency_join_status === 'pending' ||
    profile?.family_join_status === 'pending' ||
    pendingFromInbox ||
    false;

  const safeLower = (v) => String(v || '').toLowerCase();

  const fetchAgenciesMapBestEffort = async (ids) => {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    if (uniq.length === 0) return {};

    for (const table of TABLE_CANDIDATES) {
      try {
        const { data, error } = await supabase.from(table).select('id, name').in('id', uniq);
        if (error) throw error;

        const map = {};
        for (const r of data || []) {
          if (r?.id) map[r.id] = r?.name || r.id;
        }
        return map;
      } catch (e) {
        console.warn(`[AgencySection] fetchAgenciesMap failed on ${table}:`, e?.message || e);
      }
    }

    const map = {};
    uniq.forEach((id) => (map[id] = id));
    return map;
  };

  useEffect(() => {
    let mounted = true;

    const fetchMemberCountsSafe = async (familyIds) => {
      try {
        const { data, error } = await supabase
          .from('agency_memberships')
          .select('agency_id')
          .in('agency_id', familyIds);

        if (error) throw error;

        const map = {};
        for (const row of data || []) {
          const id = row?.agency_id;
          if (!id) continue;
          map[id] = (map[id] || 0) + 1;
        }
        if (mounted) setMemberCounts(map);
      } catch (err) {
        console.warn('[AgencySection] agency_memberships not available:', err?.message || err);
        if (mounted) setMemberCounts({});
      }
    };

    const fetchWithFallback = async () => {
      setLoading(true);
      setInlineError('');
      setFamilies([]);
      setMemberCounts({});

      for (const table of TABLE_CANDIDATES) {
        try {
          const selectCols =
            table === 'agencies'
              ? 'id, name, agency_type, agency_code, supports_creator_management, supports_ad_agency'
              : 'id, name';
          const { data, error } = await supabase
            .from(table)
            .select(selectCols)
            .order('name', { ascending: true });

          if (error) throw error;
          if (!mounted) return;

          const list = Array.isArray(data) ? data : [];
          setFamilies(list);

          const ids = list.map((x) => x.id).filter(Boolean);
          if (ids.length) fetchMemberCountsSafe(ids);

          setLoading(false);
          return;
        } catch (err) {
          console.warn(`[AgencySection] Failed to read from "${table}":`, err?.message || err);
        }
      }

      if (!mounted) return;
      setLoading(false);
      setInlineError(t('s4.agency.familySection.errors.loadFamilies'));
    };

    fetchWithFallback();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = (search || '').trim().toLowerCase();
    return families.filter((f) => {
      if (trackFilter !== 'all' && normalizeAgencyTrack(f?.agency_type) !== trackFilter) {
        return false;
      }
      if (!q) return true;
      const n = (f?.name || '').toLowerCase();
      const c = (f?.agency_code || '').toLowerCase();
      return n.includes(q) || c.includes(q);
    });
  }, [families, search, trackFilter]);

  const submitJoinRequestRPC = async ({ agencyId, note = null }) => {
    try {
      const payload =
        note !== null && note !== undefined
          ? { p_agency_id: agencyId, p_note: note }
          : { p_agency_id: agencyId };

      const { data, error } = await supabase.rpc('request_to_join_agency', payload);
      if (!error) return { fn: 'request_to_join_agency', data };

      console.warn('[AgencySection] request_to_join_agency error:', error?.message || error);
    } catch (e) {
      console.warn('[AgencySection] request_to_join_agency failed:', e?.message || e);
    }

    const { data, error } = await supabase.rpc('submit_agency_join_request', {
      p_agency_id: agencyId,
    });
    if (error) throw error;
    return { fn: 'submit_agency_join_request', data };
  };

  const requestToJoin = async (family) => {
    if (!family?.id) return;

    try {
      setRequestingId(family.id);
      setInlineError('');

      await submitJoinRequestRPC({ agencyId: family.id });

      onProfileUpdate?.({
        agency_request_status: 'pending',
        family_request_status: 'pending',
        agency_join_status: 'pending',
        family_join_status: 'pending',
      });

      await loadInbox();
    } catch (err) {
      console.error('[AgencySection] request join error:', err);
      setInlineError(
        t('s4.agency.familySection.errors.requestFailed', {
          message: err?.message || t('s4.agency.familySection.errors.unknown'),
        })
      );
    } finally {
      setRequestingId(null);
    }
  };

  const loadInbox = async () => {
    try {
      setInboxLoading(true);
      setInboxError('');
      setMyPendingRequests([]);
      setMyInvites([]);

      const resReq = await supabase.rpc('list_my_own_agency_requests');
      if (resReq.error) throw resReq.error;

      const reqList = Array.isArray(resReq.data) ? resReq.data : [];
      const pendingReq = reqList.filter((x) => safeLower(x?.status) === 'pending');

      const resInv = await supabase.rpc('list_my_agency_invites');
      if (resInv.error) throw resInv.error;

      const invList = Array.isArray(resInv.data) ? resInv.data : [];
      const pendingInv = invList.filter((x) => safeLower(x?.status) === 'pending');

      const ids = [
        ...pendingReq.map((x) => x?.agency_id),
        ...pendingInv.map((x) => x?.agency_id),
      ].filter(Boolean);

      const map = await fetchAgenciesMapBestEffort(ids);

      setAgencyNameMap(map);
      setMyPendingRequests(pendingReq);
      setMyInvites(pendingInv);
    } catch (e) {
      console.error('[AgencySection] loadInbox error:', e);
      setInboxError(e?.message || t('s4.agency.familySection.errors.loadInbox'));
    } finally {
      setInboxLoading(false);
    }
  };

  useEffect(() => {
    if (isInFamily) return;
    loadInbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInFamily]);

  const cancelJoinRequest = async (requestId) => {
    try {
      if (!requestId) return;
      setCancelingId(requestId);
      setInboxError('');

      const { data, error } = await supabase.rpc('cancel_agency_join_request', {
        p_request_id: requestId,
      });

      if (error) throw error;
      if (data?.success === false) {
        throw new Error(data?.message || t('s4.agency.familySection.errors.cancelFailedShort'));
      }

      await loadInbox();

      onProfileUpdate?.({
        agency_request_status: null,
        family_request_status: null,
        agency_join_status: null,
        family_join_status: null,
      });
    } catch (e) {
      console.error('[AgencySection] cancelJoinRequest error:', e);
      setInboxError(e?.message || t('s4.agency.familySection.errors.cancelRequest'));
    } finally {
      setCancelingId(null);
    }
  };

  const acceptInvite = async (inviteId, agencyId) => {
    try {
      if (!inviteId) return;
      setAcceptingInviteId(inviteId);
      setInboxError('');

      const { error } = await supabase.rpc('accept_agency_invite', {
        p_invite_id: inviteId,
      });

      if (error) throw error;

      const agencyName = agencyNameMap?.[agencyId] || null;

      onProfileUpdate?.({
        agency_id: agencyId,
        agency_name: agencyName,
        family_id: agencyId,
        family_name: agencyName,
        agency_request_status: null,
        family_request_status: null,
        agency_join_status: null,
        family_join_status: null,
      });

      await loadInbox();
    } catch (e) {
      console.error('[AgencySection] acceptInvite error:', e);
      setInboxError(e?.message || t('s4.agency.familySection.errors.acceptInvite'));
    } finally {
      setAcceptingInviteId(null);
    }
  };

  const rejectInvite = async (inviteId) => {
    try {
      if (!inviteId) return;
      setRejectingInviteId(inviteId);
      setInboxError('');

      const { error } = await supabase.rpc('reject_agency_invite', {
        p_invite_id: inviteId,
      });

      if (error) throw error;

      await loadInbox();
    } catch (e) {
      console.error('[AgencySection] rejectInvite error:', e);
      setInboxError(e?.message || t('s4.agency.familySection.errors.rejectInvite'));
    } finally {
      setRejectingInviteId(null);
    }
  };

  return (
    <div dir={i18n.dir()} className="agency-layout bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-2xl shadow-lg p-6 sm:p-8 mb-10">
      <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100">{t('s4.agency.familySection.title')}</h2>
          <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
            {t('s4.agency.familySection.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isInFamily && (
            <Button
              type="button"
              onClick={() => setCreateFamilyOpen(true)}
              className="bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white text-xs sm:text-sm"
            >
              <PlusCircle className="w-4 h-4 me-1.5" />
              {t('phase6.family.request_create_btn', { defaultValue: 'Request New Family' })}
            </Button>
          )}
          {pendingFamilyRequest && !isInFamily && (
            <span className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/30">
              {t('s4.agency.familySection.pendingBadge')}
            </span>
          )}
        </div>
      </div>

      <CreateFamilyRequestModal
        open={createFamilyOpen}
        onClose={() => setCreateFamilyOpen(false)}
        isVerified={Boolean(profile?.verified)}
        onSubmitted={() => {
          loadInbox();
          onProfileUpdate?.({});
        }}
      />

      {inlineError ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300 whitespace-pre-line">
          {inlineError}
        </div>
      ) : null}

      {isInFamily && (
        <div className="mb-8 rounded-xl border border-gray-200 bg-gray-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-gray-500 dark:text-slate-400 mb-1">{t('s4.agency.familySection.yourFamily')}</p>
              <p className="text-lg font-semibold text-gray-900 dark:text-slate-100">{familyName || '—'}</p>
              {familyCode ? (
                <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
                  {t('s4.agency.familySection.codeLabel')}{' '}
                  <span className="font-mono">{familyCode}</span>
                </p>
              ) : null}
            </div>

            <span className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
              {t('s4.agency.familySection.joinedBadge')}
            </span>
          </div>
        </div>
      )}

      {!isInFamily && (
        <div className="mb-8">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-300">
              {t('s4.agency.familySection.yourInbox')}
            </h3>
            <Button variant="outline" size="sm" onClick={loadInbox} disabled={inboxLoading} className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              {t('s4.agency.familySection.refresh')}
            </Button>
          </div>

          {inboxLoading ? (
            <div className="flex items-center gap-2 text-gray-600 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm">{t('s4.agency.familySection.loading')}</span>
            </div>
          ) : inboxError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300 whitespace-pre-line">
              {inboxError}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-gray-200 dark:border-slate-800 dark:bg-slate-950/40 p-4 mb-4">
                <p className="text-sm font-semibold text-gray-900 dark:text-slate-100 mb-2">
                  {t('s4.agency.familySection.invitesTitle')}
                </p>

                {myInvites.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-slate-400">
                    {t('s4.agency.familySection.noPendingInvites')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {myInvites.map((inv) => {
                      const aName = agencyNameMap?.[inv.agency_id] || inv.agency_id;
                      return (
                        <FamilyActivitySeen
                          activityKey={`invitation:${inv.invite_id}`}
                          key={inv.invite_id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-slate-800 dark:bg-slate-900 p-3"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 dark:text-slate-100 truncate">{aName}</p>
                            <p className="text-xs text-gray-500 dark:text-slate-400">
                              {t('s4.agency.familySection.inviteIdLabel')}{' '}
                              <span className="font-mono">{inv.invite_id}</span>
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Button
                              variant="outline"
                              disabled={rejectingInviteId === inv.invite_id}
                              onClick={() => rejectInvite(inv.invite_id)}
                              className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              {rejectingInviteId === inv.invite_id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                t('s4.agency.familySection.reject')
                              )}
                            </Button>

                            <Button
                              disabled={acceptingInviteId === inv.invite_id}
                              onClick={() => acceptInvite(inv.invite_id, inv.agency_id)}
                            >
                              {acceptingInviteId === inv.invite_id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                t('s4.agency.familySection.accept')
                              )}
                            </Button>
                          </div>
                        </FamilyActivitySeen>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-gray-200 dark:border-slate-800 dark:bg-slate-950/40 p-4">
                <p className="text-sm font-semibold text-gray-900 dark:text-slate-100 mb-2">
                  {t('s4.agency.familySection.joinRequestsTitle')}
                </p>

                {myPendingRequests.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-slate-400">
                    {t('s4.agency.familySection.noPendingRequests')}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {myPendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-slate-800 dark:bg-slate-900 p-3"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900 dark:text-slate-100 truncate">
                            {req.agency_name || req.agency_id}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-slate-400">
                            {new Date(req.requested_at).toLocaleDateString(locale)}
                          </p>
                        </div>

                        <Button
                          variant="outline"
                          disabled={cancelingId === req.id}
                          onClick={() => cancelJoinRequest(req.id)}
                          className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {cancelingId === req.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            t('s4.agency.familySection.cancel')
                          )}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {!isInFamily && (
        <>
          <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-300 mb-3">
            {t('s4.agency.familySection.browseActiveFamilies')}
          </h3>

          {/* Track Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {[
              {
                id: 'all',
                label: t('s4.dualTrack.directory.filterAll', { defaultValue: 'All' }),
                icon: null,
              },
              {
                id: AGENCY_TRACKS.CREATOR_MANAGEMENT,
                label: t('s4.dualTrack.tracks.creatorManagementTitle', {
                  defaultValue: 'Creator Management',
                }),
                icon: Users,
              },
              {
                id: AGENCY_TRACKS.AD_AGENCY,
                label: t('s4.dualTrack.tracks.adAgencyTitle', {
                  defaultValue: 'Advertising Agency',
                }),
                icon: Megaphone,
              },
              {
                id: AGENCY_TRACKS.HYBRID,
                label: t('phase21.tracks.hybridTitle', {
                  defaultValue: 'Full-Service Agency',
                }),
                icon: Sparkles,
              },
            ].map(({ id, label, icon: FilterIcon }) => {
              const active = trackFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTrackFilter(id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200'
                      : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {FilterIcon ? <FilterIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="mb-4 relative">
            <Search className="h-4 w-4 text-gray-400 dark:text-slate-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('s4.agency.familySection.searchPlaceholder')}
              className="ps-9 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-100"
            />
          </div>

          {loading ? (
            <div className="flex items-center gap-2 text-gray-600 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm">{t('s4.agency.familySection.loading')}</span>
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-slate-400">{t('s4.agency.familySection.noFamiliesFound')}</p>
          ) : (
            <div className="space-y-3">
              {filtered.map((f) => {
                const count = memberCounts?.[f.id];
                const track = normalizeAgencyTrack(f.agency_type);
                const isHybrid =
                  track === AGENCY_TRACKS.HYBRID || (hasCreatorTrack(f) && hasAdAgencyTrack(f));
                const isAdAgency = !isHybrid && hasAdAgencyTrack(f);
                return (
                  <div
                    key={f.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-gray-200 p-4 hover:bg-gray-50 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/60 transition"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-gray-900 dark:text-slate-100 truncate">{f.name}</p>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            isHybrid
                              ? 'border-purple-300 bg-gradient-to-r from-purple-50 to-amber-50 text-purple-900 dark:border-purple-400/40 dark:from-purple-500/20 dark:to-amber-500/20 dark:text-amber-200'
                              : isAdAgency
                              ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                              : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200'
                          }`}
                        >
                          {isHybrid ? (
                            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                          ) : isAdAgency ? (
                            <Megaphone className="h-3 w-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          {isHybrid
                            ? t('phase21.tracks.hybridTitle', { defaultValue: 'Full-Service Agency' })
                            : isAdAgency
                            ? t('s4.dualTrack.tracks.adAgencyTitle', { defaultValue: 'Advertising Agency' })
                            : t('s4.dualTrack.tracks.creatorManagementTitle', {
                                defaultValue: 'Creator Management',
                              })}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-slate-400">
                        {typeof count === 'number' ? (
                          <span>
                            {t('s4.agency.familySection.membersCount', { count: count.toLocaleString(locale) })}
                          </span>
                        ) : null}
                        {f.agency_code ? (
                          <span className="font-mono text-[11px] text-gray-500 dark:text-slate-500">
                            {f.agency_code}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <Button
                      onClick={() => requestToJoin(f)}
                      disabled={requestingId === f.id || pendingFamilyRequest}
                      className="min-w-[140px] shrink-0"
                      variant={pendingFamilyRequest ? 'outline' : 'default'}
                    >
                      {requestingId === f.id ? (
                        <>
                          <Loader2 className="me-2 h-4 w-4 animate-spin" />
                          {t('s4.agency.familySection.sending')}
                        </>
                      ) : pendingFamilyRequest ? (
                        t('s4.agency.familySection.pendingBadge')
                      ) : (
                        t('s4.agency.familySection.requestToJoin')
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
