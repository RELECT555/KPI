import { useState } from 'react';
import { CheckIcon, PencilIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, Input, VersionConflictBanner } from '@/shared/ui';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { useCan } from '@/entities/permission';
import { useJobTitlesListQuery, useJobTitlesUpdateMutation } from '@/entities/directory';

const MAX_NAME = 100;

/**
 * A job title's name, renamed in place (no dialog). Renaming resets no scores
 * (docs/product/01-business-logic.md §8). Without `directory.manage` it is just text.
 */
export function RenameJobTitle({ jobTitleId }: { jobTitleId: string }) {
  const { t } = useTranslation('directories');
  const notifyError = useErrorToast();
  const canManage = useCan('directory.manage');
  const list = useJobTitlesListQuery({});
  const [update, { isLoading }] = useJobTitlesUpdateMutation();
  const [draft, setDraft] = useState<string | undefined>();
  const [conflict, setConflict] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const jobTitle = list.data?.find((j) => j.id === jobTitleId);
  if (!jobTitle) return null;
  const current = jobTitle;

  async function save() {
    const name = (draft ?? current.name).trim();
    if (name === '' || name.length > MAX_NAME) {
      setInvalid(true);
      return;
    }
    if (name === current.name) {
      setDraft(undefined);
      return;
    }
    setConflict(false);
    try {
      await update({ id: current.id, jobTitleUpdateBodyInput: { name, version: current.version } }).unwrap();
      setDraft(undefined);
      toast.success(t('job_titles.renamed'));
    } catch (error) {
      if (isVersionConflict(error)) {
        setConflict(true);
        void list.refetch();
      } else notifyError(error);
    }
  }

  if (draft === undefined) {
    // Two flex children of the row, not a wrapper: the name takes the free width, so this button and the
    // delete button that follows it sit together at the right edge (a 36 px target each).
    return (
      <>
        <span className="min-w-0 flex-1 truncate font-medium">{current.name}</span>
        {canManage ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-10 text-muted-foreground"
            aria-label={t('job_titles.rename_label', { name: current.name })}
            onClick={() => {
              setInvalid(false);
              setConflict(false);
              setDraft(current.name);
            }}
          >
            <PencilIcon />
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {conflict ? (
        <VersionConflictBanner
          busy={list.isFetching || isLoading}
          onKeepMine={() => void save()}
          onTakeTheirs={() => {
            setDraft(undefined);
            setConflict(false);
          }}
        />
      ) : null}
      <form
        noValidate
        className="flex items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Input
          autoFocus
          autoComplete="off"
          className="flex-1"
          aria-label={t('job_titles.rename_field', { name: current.name })}
          aria-invalid={invalid ? true : undefined}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(undefined);
          }}
        />
        <Button type="submit" variant="ghost" size="icon" disabled={isLoading} aria-label={t('job_titles.rename_save')}>
          <CheckIcon />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t('job_titles.rename_cancel')} onClick={() => setDraft(undefined)}>
          <XIcon />
        </Button>
      </form>
      {invalid ? (
        <p role="alert" className="text-sm text-destructive">
          {t('job_titles.name_invalid', { max: MAX_NAME })}
        </p>
      ) : null}
    </div>
  );
}
