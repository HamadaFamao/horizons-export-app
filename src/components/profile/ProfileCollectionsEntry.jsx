import React from 'react';
import { useTranslation } from 'react-i18next';
import ProfileInventory from '@/features/inventory/ProfileInventory';
import { Backpack, ShoppingBag } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';

export default function ProfileCollectionsEntry() {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('s1.collections_entry.aria_label')}
      className="grid grid-cols-2 gap-3 mb-5"
    >
      <Dialog.Root>
        <Dialog.Trigger className="min-w-0 rounded-2xl border border-indigo-100 bg-white p-4 text-start hover:bg-indigo-50">
          <Backpack aria-hidden="true" className="text-indigo-500 mb-2" size={22} />
          <span className="block text-sm font-bold text-slate-800">
            {t('s1.collections_entry.inventory_bag')}
          </span>
          <span className="text-xs text-slate-500">
            {t('s1.collections_entry.rewards_desc')}
          </span>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/50 z-[100]" />
          <Dialog.Content className="bag-dialog">
            <Dialog.Title className="sr-only">
              {t('s1.collections_entry.inventory_bag')}
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              {t('s1.collections_entry.manage_desc')}
            </Dialog.Description>
            <Dialog.Close className="bag-close">{t('s1.collections_entry.close')}</Dialog.Close>
            <ProfileInventory />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Link
        to="/store"
        className="min-w-0 rounded-2xl border border-cyan-200 dark:border-cyan-800 bg-gradient-to-br from-cyan-50 to-orange-50 dark:from-slate-900 dark:to-slate-800 p-4 text-start hover:shadow-md transition-shadow"
      >
        <ShoppingBag
          aria-hidden="true"
          className="text-cyan-700 dark:text-cyan-300 mb-2"
          size={22}
        />
        <span className="block text-sm font-bold text-slate-800 dark:text-white">
          {t('s1.collections_entry.store')}
        </span>
      </Link>
    </section>
  );
}
