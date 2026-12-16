import { useState } from 'react';
import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { Button, Input, Label } from '@/shared/ui';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { DirectoryFooterForm, parsePercent, useWeightsCreateMutation } from '@/entities/directory';

export const MAX_WEIGHT_NAME = 50;

/** Add a weight: a name and a percent, in the foot of the panel. */
export function AddWeightForm() {
  const { t } = useTranslation('directories');
  const notifyError = useErrorToast();
  const [create, { isLoading }] = useWeightsCreateMutation();
  const [name, setName] = useState('');
  const [percent, setPercent] = useState('');
  const [error, setError] = useState<string>();

  async function submit() {
    const trimmed = name.trim();
    const parsed = parsePercent(percent);
    if (trimmed === '' || trimmed.length > MAX_WEIGHT_NAME) return setError(t('weights.name_invalid', { max: MAX_WEIGHT_NAME }));
    if ('error' in parsed) return setError(t(`weights.error.${parsed.error}`));
    setError(undefined);
    try {
      await create({ 'idempotency-key': newIdempotencyKey(), weightCreateBodyInput: { name: trimmed, percent: parsed.value } }).unwrap();
      setName('');
      setPercent('');
      toast.success(t('weights.added', { name: trimmed }));
    } catch (e) {
      notifyError(e);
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
            <Label htmlFor="weight-new-name" className="text-sm leading-5 text-muted-foreground">
              {t('weights.add_name')}
            </Label>
            <Input
              id="weight-new-name"
              autoComplete="off"
              className="h-11"
              value={name}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setError(undefined);
              }}
            />
          </div>
          <div className="flex w-28 flex-col gap-1.5">
            <Label htmlFor="weight-new-percent" className="text-sm leading-5 text-muted-foreground">
              {t('weights.add_percent')}
            </Label>
            <Input
              id="weight-new-percent"
              inputMode="decimal"
              autoComplete="off"
              className="h-11 tabular-nums"
              value={percent}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setPercent(event.target.value);
                setError(undefined);
              }}
            />
          </div>
          <Button type="submit" size="lg" className="h-11" disabled={isLoading}>
            <PlusIcon />
            {t('weights.add')}
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </DirectoryFooterForm>
    </Can>
  );
}
