import './agency-responsive.css';
import FamilyActivitySeen from '@/components/family/FamilyActivitySeen.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import FamiliesDirectoryHub from '@/components/family/FamiliesDirectoryHub';

const TABLE_CANDIDATES = ['agencies', 'families'];

export default function AgencySection({ profile, onProfileUpdate }) {
  const { t, i18n } = useTranslation();

  const familyId = profile?.family_id ?? profile?.agency_id ?? null;
  const familyName = profile?.family_name ?? profile?.agency_name ?? null;
  const isInFamily = !!familyId || !!familyName;

  const [requestingId, setRequestingId] = useState(null);
  const [inlineError, setInlineError] = useState('');
  const [inboxLoading, setInboxLoading] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [myPendingRequests, setMyPendingRequests] = useState([]);
  const [myInvites, setMyInvites] = useState([]);
  const [agencyNameMap, setAgencyNameMap] = useState({});
  const [cancelingId, setCancelingId] = useState(null);
  const [acceptingInviteId, setAcceptingInviteId] = useState(null);
  const [rejectingInviteId, setRejectingInviteId] = useState(null);

  const safeLower = (v) => String(v || '').toLowerCase();

  const pendingFromInbox = useMemo(() => {
    const pr = Array.isArray(myPendingRequests) && myPendingRequests.length > 0;
    const pi = Array.isArray(myInvites) && myInvites.some((x) => safeLower(x?.status) === 'pending');
    return pr || pi;
  }, [myPendingRequests, myInvites]);

  const pendingFamilyRequest =
    profile?.family_request_status === 'pending' ||
    profile?.agency_request_status === 'pending' ||
    profile?.agency_join_status === 'pending' ||
    profile?.family_join_status === 'pending' ||
    pendingFromInbox ||
    false;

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
      } catch {
        // fallback next table
      }
    }
    const map = {};
    uniq.forEach((id) => {
      map[id] = id;
    });
    return map;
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
      setInboxError(e?.message || t('s4.agency.familySection.errors.loadInbox'));
    } finally {
      setInboxLoading(false);
    }
  };

  useEffect(() => {
    if (isInFamily) return;
    void loadInbox();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInFamily]);

  const submitJoinRequestRPC = async ({ agencyId, note = null }) => {
    try {
      const payload = note !== null && note !== undefined
        ? { p_agency_id: agencyId, p_note: note }
        : { p_agency_id: agencyId };
      const { data, error } = await supabase.rpc('request_to_join_agency', payload);
      if (!error) return { fn: 'request_to_join_agency', data };
    } catch {
      // fallback below
    }
    const { data, error } = await supabase.rpc('submit_agency_join_request', { p_agency_id: agencyId });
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
      setInlineError(
        t('s4.agency.familySection.errors.requestFailed', {
          message: err?.message || t('s4.agency.familySection.errors.unknown'),
        })
      );
    } finally {
      setRequestingId(null);
    }
  };

  const cancelJoinRequest = async (requestId) => {
    if (!requestId) return;
    try {
      setCancelingId(requestId);
      setInboxError('');
      const { data, error } = await supabase.rpc('cancel_agency_join_request', { p_request_id: requestId });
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
      setInboxError(e?.message || t('s4.agency.familySection.errors.cancelRequest'));
    } finally {
      setCancelingId(null);
    }
  };

  const acceptInvite = async (inviteId, agencyId) => {
    if (!inviteId) return;
    try {
      setAcceptingInviteId(inviteId);
      setInboxError('');
      const { error } = await supabase.rpc('accept_agency_invite', { p_invite_id: inviteId });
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
      setInboxError(e?.message || t('s4.agency.familySection.errors.acceptInvite'));
    } finally {
      setAcceptingInviteId(null);
    }
  };

  const rejectInvite = async (inviteId) => {
    if (!inviteId) return;
    try {
      setRejectingInviteId(inviteId);
      setInboxError('');
      const { error } = await supabase.rpc('reject_agency_invite', { p_invite_id: inviteId });
      if (error) throw error;
      await loadInbox();
    } catch (e) {
      setInboxError(e?.message || t('s4.agency.familySection.errors.rejectInvite'));
    } finally {
      setRejectingInviteId(null);
    }
  };

  return (
    <div dir={i18n.dir()} className="space-y-4">
      <FamilyActivitySeen />

      {!isInFamily && (inboxLoading || inboxError || myPendingRequests.length > 0 || myInvites.length > 0) && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 dark:border-amber-700/60 dark:bg-amber-950/30 p-4 space-y-3">
          {inboxLoading && (
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t('s4.agency.familySection.loadingInbox', { defaultValue: 'Checking pending requests & invites...' })}</span>
            </div>
          )}
          {inboxError && <div className="text-xs text-rose-600 font-semibold">{inboxError}</div>}

          {myInvites.map((inv) => {
            const label = agencyNameMap?.[inv.agency_id] || inv.agency_name || inv.agency_id;
            return (
              <div key={inv.id} className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {t('s4.agency.familySection.inviteFrom', { defaultValue: 'Invitation from' })}: {label}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={acceptingInviteId === inv.id}
                    onClick={() => void acceptInvite(inv.id, inv.agency_id)}
                    className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {acceptingInviteId === inv.id ? <Loader2 className="w-3 h-3 animate-spin" /> : t('common.accept', { defaultValue: 'Accept' })}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={rejectingInviteId === inv.id}
                    onClick={() => void rejectInvite(inv.id)}
                    className="h-7 text-xs"
                  >
                    {rejectingInviteId === inv.id ? <Loader2 className="w-3 h-3 animate-spin" /> : t('common.decline', { defaultValue: 'Decline' })}
                  </Button>
                </div>
              </div>
            );
          })}

          {myPendingRequests.map((req) => {
            const label = agencyNameMap?.[req.agency_id] || req.agency_id;
            return (
              <div key={req.id} className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {t('s4.agency.familySection.pendingRequestFor', { defaultValue: 'Pending join request' })}: {label}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cancelingId === req.id}
                  onClick={() => void cancelJoinRequest(req.id)}
                  className="h-7 text-xs text-rose-600 border-rose-200"
                >
                  {cancelingId === req.id ? <Loader2 className="w-3 h-3 animate-spin" /> : t('common.cancel', { defaultValue: 'Cancel' })}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {inlineError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 px-3 py-2 text-xs font-semibold">
          {inlineError}
        </div>
      )}

      <FamiliesDirectoryHub
        embedded
        isInFamily={isInFamily}
        pendingFamilyRequest={pendingFamilyRequest}
        requestingId={requestingId}
        onRequestJoin={requestToJoin}
      />
    </div>
  );
}
