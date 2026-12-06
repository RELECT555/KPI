import { useEffect, useRef } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button, Checkbox, Input, Label } from '@/shared/ui';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { JobTitleToggles, WeightSizePicker } from '@/entities/directory';
import {
  ResetConfirmDialog,
  parseWeight,
  useCriteriaCreateMutation,
  useMetricsCreateMutation,
  useResetGuard,
  useSettingsLocked,
  weightErrorOf,
  type CriterionInput,
} from '@/entities/metric';

const rowSchema = z.object({
  title: z.string(),
  /** The text of the chosen size's percent (from the scale), or `''` while no size is chosen. */
  weight: z.string(),
});
type Row = z.infer<typeof rowSchema>;

/** A row nobody wrote in: dropped on save. The spare row at the end of the list is one. */
const isBlank = (row: Row): boolean =>
  row.title.trim() === '' && row.weight.trim() === '';

const spareRow = (): Row => ({ title: '', weight: '' });

const schema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'title_required')
      .max(100, 'title_too_long'),
    jobTitleIds: z.array(z.string()),
    /** The employee adds the criteria himself and picks their sizes: the manager writes none. */
    employeeFills: z.boolean(),
    /** Only for `employeeFills`: what an employee enters in a position. */
    source: z.enum(['free', 'projects']),
    criteria: z.array(rowSchema),
  })
  .superRefine((value, ctx) => {
    if (value.employeeFills) return;
    const filled = value.criteria.flatMap((row, index) =>
      isBlank(row) ? [] : [{ row, index }],
    );
    if (filled.length === 0)
      ctx.addIssue({
        code: 'custom',
        path: ['criteria'],
        message: 'criteria_required',
      });
    for (const { row, index } of filled) {
      const title = row.title.trim();
      if (title === '')
        ctx.addIssue({
          code: 'custom',
          path: ['criteria', index, 'title'],
          message: 'title_required',
        });
      else if (title.length > 100)
        ctx.addIssue({
          code: 'custom',
          path: ['criteria', index, 'title'],
          message: 'title_too_long',
        });
      const message = weightErrorOf(row.weight);
      if (message)
        ctx.addIssue({
          code: 'custom',
          path: ['criteria', index, 'weight'],
          message,
        });
    }
  });
type Values = z.infer<typeof schema>;

/** What is sent, in order: the manager's rows, or one manual criterion that the employee fills. */
function criteriaOf(
  values: Values,
): Array<{ title: string; input: CriterionInput }> {
  if (values.employeeFills) {
    const title = values.title.trim();
    return [
      {
        title,
        input: {
          kind: 'manual',
          title,
          description: '',
          source: values.source,
        },
      },
    ];
  }
  return values.criteria
    .filter((row) => !isBlank(row))
    .map((row) => {
      const title = row.title.trim();
      return {
        title,
        input: {
          kind: 'fixed',
          title,
          description: '',
          weight: parseWeight(row.weight),
        },
      };
    });
}

function FieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  const { t } = useTranslation('metrics');
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {t(`form.error.${message}`)}
    </p>
  );
}

interface Props {
  /** Everything was saved. */
  onDone: () => void;
  /** The metric exists but a criterion did not save: the caller opens the metric's editor. */
  onPartial: (metricId: string) => void;
  onCancel: () => void;
  /** True from the click on the button until everything is saved or given up: the panel must not close meanwhile. */
  onSavingChange?: (saving: boolean) => void;
}

/**
 * Create a metric in one column: title, who it is for, criteria as rows, one button.
 * Nothing is saved until the button: the metric, then its criteria in row order. Absent from the DOM
 * without `metric.manage` and in a published quarter.
 */
export function CreateMetricForm(props: Props) {
  const locked = useSettingsLocked();
  if (locked) return null;
  return (
    <Can action="metric.manage">
      <CreateMetricFields {...props} />
    </Can>
  );
}

function CreateMetricFields({
  onDone,
  onPartial,
  onCancel,
  onSavingChange,
}: Props) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const [createMetric] = useMetricsCreateMutation();
  const [createCriterion] = useCriteriaCreateMutation();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      jobTitleIds: [],
      employeeFills: false,
      source: 'free',
      criteria: [spareRow()],
    },
  });
  const { control, register, setFocus } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'criteria',
  });
  const { errors, isSubmitting } = form.formState;
  const rows = form.watch('criteria');
  const inFlight = useRef(false);
  const guard = useResetGuard();
  const progress = useRef<
    | {
        metricId: string;
        rows: Array<{ title: string; input: CriterionInput }>;
        next: number;
      }
    | undefined
  >(undefined);
  const employeeFills = form.watch('employeeFills');
  useEffect(() => setFocus('title'), [setFocus]);

  // A spare row is always last: when the last one gets written in, another one appears.
  const last = rows[rows.length - 1];
  const needsSpare = last === undefined || !isBlank(last);
  useEffect(() => {
    if (needsSpare) append(spareRow(), { shouldFocus: false });
  }, [needsSpare, append]);

  const giveUp = (error?: unknown) => {
    const state = progress.current;
    if (!state) return;
    if (error !== undefined) notifyError(error);
    toast.error(
      t('create.partial', { title: state.rows[state.next]?.title ?? '' }),
    );
    onPartial(state.metricId);
  };

  /** Creates the rows from `next` on. A reset question (INV-8) pauses it and `confirm` resumes from the same row. */
  const createRows = async (confirmReset: boolean) => {
    const state = progress.current;
    if (!state) return;
    for (; state.next < state.rows.length; state.next += 1) {
      const row = state.rows[state.next] as {
        title: string;
        input: CriterionInput;
      };
      await createCriterion({
        id: state.metricId,
        'idempotency-key': newIdempotencyKey(),
        criterionCreateBodyInput: {
          ...row.input,
          ...(confirmReset ? { confirmReset: true } : {}),
        },
      }).unwrap();
    }
    toast.success(t('save.created'));
    onDone();
  };

  async function save(values: Values) {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      let metricId: string;
      try {
        const metric = await createMetric({
          'idempotency-key': newIdempotencyKey(),
          metricCreateBodyInput: {
            title: values.title.trim(),
            description: '',
            jobTitleIds: values.jobTitleIds,
          },
        }).unwrap();
        metricId = metric.id;
      } catch (error) {
        notifyError(error);
        return;
      }
      progress.current = { metricId, rows: criteriaOf(values), next: 0 };
      await guard.run(createRows, giveUp);
    } finally {
      inFlight.current = false;
    }
  }

  // Declining the reset question leaves the metric with the rows saved so far: its editor opens.
  const resetGuard = {
    ...guard,
    cancel: () => {
      guard.cancel();
      giveUp();
    },
  };

  const submit = form.handleSubmit((values) => save(values));
  const saving = isSubmitting || guard.pending !== undefined || guard.busy;
  useEffect(() => onSavingChange?.(saving), [saving, onSavingChange]);

  const focusNext = (index: number) => {
    if (index + 1 < fields.length) setFocus(`criteria.${index + 1}.title`);
  };
  const criteriaError =
    errors.criteria?.message ?? errors.criteria?.root?.message;

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="metric-title">{t('form.title')}</Label>
        <Input
          id="metric-title"
          autoComplete="off"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? 'metric-title-error' : undefined}
          {...register('title')}
        />
        <FieldError id="metric-title-error" message={errors.title?.message} />
      </div>

      <div
        className="flex flex-col gap-2"
        role="group"
        aria-labelledby="metric-assignment-label"
      >
        <span id="metric-assignment-label" className="text-sm font-medium">
          {t('form.assignment')}
        </span>
        <Controller
          control={control}
          name="jobTitleIds"
          render={({ field }) => (
            <JobTitleToggles value={field.value} onChange={field.onChange} />
          )}
        />
        <p className="text-sm text-muted-foreground">
          {t('form.assignment_hint')}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Controller
          control={control}
          name="employeeFills"
          render={({ field }) => (
            <div className="flex items-start gap-2">
              <Checkbox
                id="employee-fills"
                className="mt-0.5"
                checked={field.value}
                onCheckedChange={(on) => field.onChange(on === true)}
              />
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="employee-fills">
                  {t('create.employee_fills')}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {t('create.employee_fills_hint')}
                </p>
              </div>
            </div>
          )}
        />
        {employeeFills ? (
          <Controller
            control={control}
            name="source"
            render={({ field }) => (
              <div className="flex items-center gap-2 pl-6">
                <Checkbox
                  id="employee-source-projects"
                  checked={field.value === 'projects'}
                  onCheckedChange={(on) =>
                    field.onChange(on === true ? 'projects' : 'free')
                  }
                />
                <Label
                  htmlFor="employee-source-projects"
                  className="text-sm font-normal text-muted-foreground"
                >
                  {t('create.source_projects')}
                </Label>
              </div>
            )}
          />
        ) : null}
      </div>

      {employeeFills ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">
            {t('create.criteria_label')}
          </legend>
          <ul className="flex flex-col gap-2">
            {fields.map((field, index) => {
              const row = rows[index];
              if (!row) return null;
              const rowErrors = errors.criteria?.[index];
              const removable = !isBlank(row);
              return (
                <li key={field.id} className="flex flex-col gap-1">
                  <div className="flex items-start gap-2">
                    <Input
                      autoComplete="off"
                      placeholder={t('create.criterion_title')}
                      aria-label={t('create.criterion_title')}
                      aria-invalid={rowErrors?.title ? true : undefined}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        event.preventDefault();
                        focusNext(index);
                      }}
                      {...register(`criteria.${index}.title`)}
                    />
                    {
                      // The spare row stays quiet until somebody writes in it: three buttons on an empty row are noise.
                      <div className={isBlank(row) ? 'invisible' : undefined}>
                        <Controller
                          control={control}
                          name={`criteria.${index}.weight`}
                          render={({ field }) => (
                            <WeightSizePicker
                              value={field.value}
                              onChange={field.onChange}
                              label={t('create.criterion_size', {
                                title: row.title.trim(),
                              })}
                            />
                          )}
                        />
                      </div>
                    }
                    {removable ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-muted-foreground"
                        aria-label={t('create.remove', {
                          title: row.title.trim(),
                        })}
                        onClick={() => remove(index)}
                      >
                        <XIcon />
                      </Button>
                    ) : (
                      <span aria-hidden="true" className="size-9 shrink-0" />
                    )}
                  </div>
                  <FieldError
                    id={`criterion-${index}-title-error`}
                    message={rowErrors?.title?.message}
                  />
                  <FieldError
                    id={`criterion-${index}-weight-error`}
                    message={rowErrors?.weight?.message}
                  />
                </li>
              );
            })}
          </ul>
          <FieldError id="criteria-error" message={criteriaError} />
        </fieldset>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {t('create.submit')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={saving}
          onClick={onCancel}
        >
          {t('create.cancel')}
        </Button>
      </div>
      <ResetConfirmDialog guard={resetGuard} />
    </form>
  );
}
