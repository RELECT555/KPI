import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { TriangleAlert } from 'lucide-react';
import { useJobTitlesListQuery } from '@/entities/directory';
import { isVersionConflict } from '@/entities/manager-review';
import { Can } from '@/entities/permission';
import { useUsersJobTitleSetMutation } from '@/entities/team-member';
import { useErrorToast } from '@/shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Skeleton,
} from '@/shared/ui';

interface Props {
  employeeId: string;
  /** `version` of the user row: a stale one is rejected, nothing is lost (INV-5). */
  userVersion: number;
  currentJobTitleId: string;
  onConflict: () => void;
}

/**
 * Change an employee's job title. It resets this quarter's scores of the employee and sends the review back to
 * `draft` (docs/product/01-business-logic.md §8), so the warning is on the dialog and the confirm button names it
 * (INV-8): the request carries `confirmReset` only after that click.
 */
export function ChangeJobTitleButton({ employeeId, userVersion, currentJobTitleId, onConflict }: Props) {
  const { t } = useTranslation('employeeReview');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(currentJobTitleId);
  const titles = useJobTitlesListQuery(undefined, { skip: !open });
  const [run, { isLoading }] = useUsersJobTitleSetMutation();
  const notifyError = useErrorToast();

  const confirm = async () => {
    try {
      await run({
        id: employeeId,
        confirmReset: 'true',
        userJobTitleBodyInput: { jobTitleId: selected, version: userVersion },
      }).unwrap();
      toast.success(t('jobTitle.changed'));
      setOpen(false);
    } catch (error) {
      if (isVersionConflict(error)) {
        setOpen(false);
        onConflict();
        return;
      }
      notifyError(error);
    }
  };

  return (
    <Can action="user.job_title.change">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setSelected(currentJobTitleId);
        }}
      >
        <DialogTrigger asChild>
          <Button variant="ghost" size="sm">
            {t('jobTitle.action')}
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('jobTitle.title')}</DialogTitle>
            <DialogDescription>{t('jobTitle.description')}</DialogDescription>
          </DialogHeader>

          {titles.isLoading ? (
            <div className="flex flex-col gap-2" role="status" aria-label={t('loading')}>
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : titles.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {t('jobTitle.load_failed')}
            </p>
          ) : (
            <div role="radiogroup" aria-label={t('jobTitle.title')} className="flex flex-col gap-1">
              {(titles.data ?? []).map((title) => (
                <label
                  key={title.id}
                  className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-accent has-[:checked]:bg-primary-subtle has-[:checked]:text-primary-hover"
                >
                  <input
                    type="radio"
                    name="job-title"
                    className="size-4 accent-primary"
                    checked={selected === title.id}
                    onChange={() => setSelected(title.id)}
                  />
                  {title.name}
                </label>
              ))}
            </div>
          )}

          <p className="flex items-start gap-2 rounded-md bg-warning/10 p-3 text-sm text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{t('jobTitle.warning')}</span>
          </p>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('jobTitle.cancel')}
            </Button>
            <Button variant="destructive" disabled={isLoading || selected === currentJobTitleId} onClick={() => void confirm()}>
              {t('jobTitle.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
