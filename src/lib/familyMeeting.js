export const FAMILY_MEETING_PATH = '/profile?space=family-meeting';
export const canManageMeeting = state => state?.role === 'leader' || (state?.role === 'moderator' && state?.can_manage === true);
export function meetingError(error, ar = false) {
  const messages = {
    meeting_audience_denied: ['This meeting is for a different audience. Return to Studio for your invitations.','اللقاء مخصص لأعضاء آخرين. ارجع للاستوديو لدعواتك.'],
    family_membership_required: ['Your Family access has changed. Return to Headquarters.', 'عضويتك في العيلة اتغيّرت. ارجع لمقر العيلة.'],
    authentication_required: ['Please sign in again.', 'سجّل الدخول من جديد.'],
    family_leader_required: ['Meeting controls belong to the Leader, or a Moderator while the Leader is away.', 'إدارة اللقاء للقائد، أو للمشرف أثناء غياب القائد.'],
    meeting_changed: ['The meeting has changed. Refresh to continue.', 'اللقاء اتغيّر. حدّث الصفحة علشان تكمّل.'],
    meeting_removed: ['The Family Leader removed you from this meeting.', 'قائد العيلة أخرجك من اللقاء ده.'],
    meeting_target_invalid: ['This participant is no longer available.', 'المشارك ده مش موجود في اللقاء دلوقتي.'],
    meeting_client_refresh_required: ['Reload Famo to use the updated meeting room.', 'حدّث Famo علشان تستخدم غرفة اللقاء الجديدة.'],
    meeting_media_unavailable: ['The meeting connection is temporarily unavailable. Please retry.', 'اتصال اللقاء مش متاح مؤقتًا. حاول تاني.'],
    meeting_plan_changed: ['This invitation has changed. Return to Studio and refresh.', 'الدعوة اتغيّرت. ارجع للاستوديو وحدّث الصفحة.'],
    meeting_already_active: ['Another meeting is already live. Return to Studio to open it.', 'فيه لقاء تاني شغّال. ارجع للاستوديو علشان تدخله.'],
  };
  return (messages[error?.message] || ['Could not update the meeting. Please retry.', 'تعذّر تحديث اللقاء. حاول تاني.'])[ar ? 1 : 0];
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
  const timer = view.setInterval(whenVisible, 5000);
  page.addEventListener('visibilitychange', whenVisible);
  view.addEventListener('focus', whenVisible);
  run();
  return { run, refresh, stop() { active = false; view.clearInterval(timer); page.removeEventListener('visibilitychange', whenVisible); view.removeEventListener('focus', whenVisible); } };
}
