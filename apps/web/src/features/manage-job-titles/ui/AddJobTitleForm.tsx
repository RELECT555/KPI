import { useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { Button, Input, Label } from '@/shared/ui';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { DirectoryFooterForm, useJobTitlesCreateMutation } from '@/entities/directory';

const MAX_NAME = 100;

/** Add a job title: one field, one button, in the foot of the panel. */
export function AddJobTitleForm() {
  const { t } = useTranslation('directories');
  const notifyError = useErrorToast();
  const [create, { isLoading }] = useJobTitlesCreateMutation();
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState(false);

  async function submit() {
    const trimmed = name.trim();
    if (trimmed === '' || trimmed.length > MAX_NAME) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    try {
      await create({ 'idempotency-key': newIdempotencyKey(), jobTitleCreateBodyInput: { name: trimmed } }).unwrap();
      setName('');
      toast.success(t('job_titles.added', { name: trimmed }));
    } catch (error) {
      notifyError(error);
    }
  }

  return (
    <Can action="directory.manage">
      <DirectoryFooterForm
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <Label htmlFor="job-title-new" className="text-sm leading-5 text-muted-foreground">
              {t('job_titles.add_label')}
            </Label>
            <Input
              id="job-title-new"
              autoComplete="off"
              className="h-11"
              value={name}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={invalid ? 'job-title-new-error' : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setInvalid(false);
              }}
            />
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={isLoading}>
            <PlusIcon />
            {t('job_titles.add')}
          </Button>
        </div>
        {invalid ? (
          <p id="job-title-new-error" role="alert" className="text-sm text-destructive">
            {t('job_titles.name_invalid', { max: MAX_NAME })}
          </p>
        ) : null}
      </DirectoryFooterForm>
    </Can>
  );
}
