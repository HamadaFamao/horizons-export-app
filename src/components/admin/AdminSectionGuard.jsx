import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';

export default function AdminSectionGuard({ permission, children }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { permissions, staffRole, loading } = useAdminPermissions() || {};

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
      </div>
    );
  }

  const isTopManager =
    user?.isadmin === true ||
    staffRole === 'manager' ||
    staffRole === 'super_admin';

  const allowed =
    isTopManager ||
    !permission ||
    permissions?.[permission] === true ||
    (permission === 'can_send_notifications' &&
      permissions?.can_manage_notifications === true);

  if (!allowed) {
    return (
      <div
        dir={i18n.dir()}
        className="max-w-lg mx-auto my-16 rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm space-y-4"
      >
        <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {t('phase8.admin.access_denied_title')}
        </h2>
        <p className="text-sm text-slate-600">
          {t('phase8.admin.access_denied_desc')}
        </p>
        <Link
          to="/admin/dashboard"
          className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
        >
          {t('phase8.admin.back_to_overview')}
        </Link>
      </div>
    );
  }

  return children;
}
