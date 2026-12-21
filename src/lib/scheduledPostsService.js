import { supabase } from '@/lib/supabaseClient';

export {
  MAX_SCHEDULE_DAYS_AHEAD,
  MIN_SCHEDULE_LEAD_MS,
  toLocalDateTimeInputValue,
  parseScheduleDateTimeInput,
  buildQuickSchedulePresets,
  isPostScheduledFuture,
  formatScheduledCountdown,
} from './scheduledPostsUtils.js';

export async function fetchAdminDemoAccounts({ search = '', limit = 80 } = {}) {
  const { data, error } = await supabase.rpc('admin_list_demo_accounts', {
    p_search: String(search || '').trim() || null,
    p_limit: limit,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'admin_list_demo_accounts_failed');
  }
  return Array.isArray(data?.accounts) ? data.accounts : [];
}

export async function fetchAdminScheduledPosts({
  status = 'upcoming',
  userId = null,
  limit = 60,
} = {}) {
  const { data, error } = await supabase.rpc('admin_list_scheduled_posts', {
    p_status: status,
    p_user_id: userId || null,
    p_limit: limit,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'admin_list_scheduled_posts_failed');
  }
  return {
    posts: Array.isArray(data?.posts) ? data.posts : [],
    counts: data?.counts || { upcoming: 0, published: 0, all: 0 },
    serverNow: data?.server_now || null,
  };
}

export async function adminManageScheduledPost({ postId, action, scheduledAt = null }) {
  const { data, error } = await supabase.rpc('admin_manage_scheduled_post', {
    p_post_id: Number(postId),
    p_action: action,
    p_scheduled_at: scheduledAt || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'admin_manage_scheduled_post_failed');
  }
  return data;
}

export async function fetchMyScheduledPosts({ limit = 30 } = {}) {
  const { data, error } = await supabase.rpc('list_my_scheduled_posts', {
    p_limit: limit,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'list_my_scheduled_posts_failed');
  }
  return Array.isArray(data?.posts) ? data.posts : [];
}

export async function manageMyScheduledPost({ postId, action, scheduledAt = null }) {
  const { data, error } = await supabase.rpc('manage_my_scheduled_post', {
    p_post_id: Number(postId),
    p_action: action,
    p_scheduled_at: scheduledAt || null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'manage_my_scheduled_post_failed');
  }
  return data;
}
