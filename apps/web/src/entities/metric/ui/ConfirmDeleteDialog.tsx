import { TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Banner,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirm: string;
  busy?: boolean;
  /** Someone changed the row after it was read: say so in the dialog, the data is already re-read. */
  conflict?: boolean;
  onConfirm: () => void;
}

/** The plain "delete?" step of a metric or criterion; the reset question (with numbers) comes after, if the server asks it. */
export function ConfirmDeleteDialog({ open, onOpenChange, title, description, confirm, busy, conflict, onConfirm }: Props) {
  const { t } = useTranslation('metrics');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {conflict ? (
          <Banner role="alert" tone="warning" icon={<TriangleAlertIcon />} title={t('conflict.delete_title')}>
            {t('conflict.delete_description')}
          </Banner>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('delete.cancel')}
          </Button>
          <Button variant="destructive" disabled={busy} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
