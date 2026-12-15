import React, { useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import Inventory from './Inventory';
import VipVouchersBagPanel from './VipVouchersBagPanel';
import { createInventoryAdapter } from './adapter';

export default function ProfileInventory({ embedded = false }) {
  const { user, session } = useAuth();
  const adapter = useMemo(
    () => createInventoryAdapter(supabase, user?.id),
    [user?.id, session?.access_token]
  );

  return (
    <div className={embedded ? 'w-full' : 'min-h-screen bg-slate-50 dark:bg-slate-950 py-4'}>
      <VipVouchersBagPanel />
      <Inventory
        key={(user?.id || 'signed-out') + ':' + (session?.access_token || '')}
        adapter={adapter}
      />
    </div>
  );
}
