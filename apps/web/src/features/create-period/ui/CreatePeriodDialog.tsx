import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { nextQuarter, usePeriodsCreateMutation, usePeriodsListQuery } from '@/entities/period';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { errorMessage } from '@/shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Skeleton,
  Label,
  Toggle,
} from '@/shared/ui';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Values {
  year: number;
  quarter: 1 | 2 | 3 | 4;
}

const QUARTERS = [1, 2, 3, 4] as const;

/**
 * «Создать квартал»: the manager picks a year and a quarter; the server derives title, dates and deadline
 * (docs/product/01-business-logic.md §6). Opened by the one-shot `?create=period` intent of the page.
 * The component must be gated by `<Can action="period.create">` where it is mounted.
 */
export function CreatePeriodDialog({ open, onOpenChange }: Props) {
  const periods = usePeriodsListQuery(undefined, { skip: !open });
  // The form starts from the quarter after the newest one, so it is mounted once that is known (the list answered
  // or failed) and again on every open: a person's own input is never overwritten by a late answer.
  const known = !periods.isLoading;
  const suggested = useMemo(() => nextQuarter(periods.data ?? [], new Date()), [periods.data]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {known ? <CreatePeriodForm initial={suggested} onOpenChange={onOpenChange} /> : <FormSkeleton />}
      </DialogContent>
    </Dialog>
  );
}

function FormSkeleton() {
  const { t } = useTranslation('periods');
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('create.title')}</DialogTitle>
        <DialogDescription>{t('create.description')}</DialogDescription>
      </DialogHeader>
      <Skeleton className="h-20" />
    </>
  );
}

function CreatePeriodForm({ initial, onOpenChange }: { initial: Values; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation('periods');
  const [create, { isLoading }] = usePeriodsCreateMutation();
  const [serverError, setServerError] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      z.object({
        year: z.number(t('create.year_invalid')).int(t('create.year_invalid')).min(2000, t('create.year_invalid')).max(2100, t('create.year_invalid')),
        quarter: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      }),
    [t],
  );
  const { register, handleSubmit, control, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const period = await create({ 'idempotency-key': newIdempotencyKey(), periodCreateBodyInput: values }).unwrap();
      toast.success(t('create.created', { title: period.title }));
      onOpenChange(false);
    } catch (error) {
      setServerError(errorMessage(error, t));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('create.title')}</DialogTitle>
            <DialogDescription>{t('create.description')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="period-year">{t('create.year')}</Label>
            <Input
              id="period-year"
              type="number"
              inputMode="numeric"
              className="w-32 tabular-nums"
              aria-invalid={formState.errors.year ? true : undefined}
              aria-describedby={formState.errors.year ? 'period-year-error' : undefined}
              {...register('year', { valueAsNumber: true })}
            />
            {formState.errors.year ? (
              <p id="period-year-error" role="alert" className="text-sm text-destructive">
                {formState.errors.year.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <span id="period-quarter-label" className="text-sm font-medium">
              {t('create.quarter')}
            </span>
            <Controller
              control={control}
              name="quarter"
              render={({ field }) => (
                <div role="group" aria-labelledby="period-quarter-label" className="flex gap-2">
                  {QUARTERS.map((q) => (
                    <Toggle
                      key={q}
                      variant="outline"
                      pressed={field.value === q}
                      onPressedChange={() => field.onChange(q)}
                      className="min-w-14"
                    >
                      {t('create.quarter_short', { n: q })}
                    </Toggle>
                  ))}
                </div>
              )}
            />
          </div>

          {serverError ? (
            <p role="alert" className="text-sm text-destructive">
              {serverError}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('create.cancel')}
            </Button>
            <Button type="submit" disabled={isLoading}>
              {t('create.submit')}
            </Button>
          </DialogFooter>
        </form>
  );
}
