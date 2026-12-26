import i18n from '@/i18n';

export const FAMILY_MEETING_PATH = '/profile?space=family-meeting';
export const canManageMeeting = state => state?.role === 'leader' || (state?.role === 'moderator' && state?.can_manage === true);

const MEETING_ERROR_KEYS = new Set([
  'meeting_audience_denied',
  'family_membership_required',
  'authentication_required',
  'family_leader_required',
  'meeting_changed',
  'meeting_removed',
  'meeting_target_invalid',
  'meeting_client_refresh_required',
  'meeting_media_unavailable',
  'meeting_plan_changed',
  'meeting_already_active',
]);

export function meetingError(error) {
  const code = error?.message;
  if (code && MEETING_ERROR_KEYS.has(code)) {
    return i18n.t(`s4.familyMeet.errors.${code}`);
  }
  return i18n.t('s4.familyMeet.errors.default');
}

// A small coordination adapter, deliberately independent of any media transport.
// One request at a time prevents a delayed poll from undoing a completed action.
export function watchFamilyMeeting({ client, familyId, onState, page = document, view = window, now = Date.now }) {
  let active = true, busy = false, queued = false, data = null, lastHeartbeat = 0, settled = Promise.resolve();
  async function run(action = 'read', target = null, options = {}) {
    if (!active || !familyId) return false;
    const requestedMeetingId = data?.meeting?.id;
    if (busy) {
      if (queued || action === 'read' || action === 'heartbeat') return false;
      queued = true;
      await settled;
      queued = false;
      if (!active) return false;
    }
    busy = true;
    let finish;
    settled = new Promise(resolve => { finish = resolve; });
    onState({ data, loading: !data, pending: action === 'read' || action === 'heartbeat' ? '' : action, error: null });
    try {
      const result = await client.rpc('family_meeting_state', { p_family_id: familyId, p_action: action, p_meeting_id: requestedMeetingId ?? data?.meeting?.id ?? null, p_target_user_id: target, ...(options.planId ? {p_plan_id:options.planId} : {}) });
      if (!active) return false;
      if (result.error) throw result.error;
      data = result.data;
      if (action === 'heartbeat' || action === 'join' || action === 'start') lastHeartbeat = now();
      onState({ data, loading: false, pending: '', error: null });
      return true;
    } catch (error) {
      if (active) {
        if (['family_membership_required', 'authentication_required','meeting_audience_denied'].includes(error.message)) data = null;
        onState({ data, loading: false, pending: '', error });
      }
      return false;
    } finally { busy = false; finish(); }
  }
  const refresh = () => run(data?.self?.joined && now() - lastHeartbeat >= 20000 ? 'heartbeat' : 'read');
  const whenVisible = () => { if (!page.hidden || data?.self?.joined) refresh(); };
  const timer = view.setInterval(whenVisible, 8000);
  page.addEventListener('visibilitychange', whenVisible);
  view.addEventListener('focus', whenVisible);
  run();
  return {
    run,
    refresh,
    getMeetingId: () => data?.meeting?.id || null,
    stop() { active = false; view.clearInterval(timer); page.removeEventListener('visibilitychange', whenVisible); view.removeEventListener('focus', whenVisible); },
  };
}
