import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { AlertTriangle } from 'lucide-react';

const ConfirmDialog = ({ open, onStay, onLeave, title, description }) => {
  const { t } = useTranslation();

  return (
    <AlertDialog open={open} onOpenChange={(val) => !val && onStay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-100 rounded-full">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            </div>
            <AlertDialogTitle>{title || t('s1.confirm.unsaved_title')}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="pt-2">
            {description || t('s1.confirm.unsaved_desc')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onStay}>{t('s1.confirm.stay')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onLeave}
            className="bg-rose-600 hover:bg-rose-700 text-white"
          >
            {t('s1.confirm.discard_leave')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default ConfirmDialog;
