import { useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { Button, Input, Label } from '@/shared/ui';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { useJobTitlesCreateMutation } from '@/entities/directory';

const MAX_NAME = 100;

/** Add a job title: one field, one button, in place. */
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
      <form
        noValidate
        className="flex flex-col gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Label htmlFor="job-title-new">{t('job_titles.add_label')}</Label>
        <div className="flex gap-2">
          <Input
            id="job-title-new"
            autoComplete="off"
            className="h-10 max-w-xs"
            value={name}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? 'job-title-new-error' : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setInvalid(false);
            }}
          />
          <Button type="submit" variant="outline" size="lg" disabled={isLoading}>
            <PlusIcon />
            {t('job_titles.add')}
          </Button>
        </div>
        {invalid ? (
          <p id="job-title-new-error" role="alert" className="text-sm text-destructive">
            {t('job_titles.name_invalid', { max: MAX_NAME })}
          </p>
        ) : null}
      </form>
    </Can>
  );
}
