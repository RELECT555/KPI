import { Button } from './button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './dialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirm: string;
  cancel: string;
  busy?: boolean;
  onConfirm: () => void;
}

/** "Are you sure" before something goes away: the question, what follows, two buttons. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirm, cancel, busy, onConfirm }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="min-w-0 sm:flex-wrap sm:justify-between">
          <Button className="h-auto min-h-9 max-w-full whitespace-normal" variant="ghost" onClick={() => onOpenChange(false)}>
            {cancel}
          </Button>
          <Button className="h-auto min-h-9 max-w-full whitespace-normal" variant="destructive" disabled={busy} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
