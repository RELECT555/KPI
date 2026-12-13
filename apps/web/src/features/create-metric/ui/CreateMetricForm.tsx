import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button, Input, Label, Textarea } from '@/shared/ui';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { JobTitleToggles } from '@/entities/directory';
import {
  ManualSourceSwitch,
  ResetConfirmDialog,
  useCriteriaCreateMutation,
  useMetricsCreateMutation,
  useResetGuard,
  useSettingsLocked,
} from '@/entities/metric';

const schema = z.object({
  title: z.string().trim().min(1, 'title_required').max(100, 'title_too_long'),
  description: z.string().max(1000, 'description_too_long'),
  jobTitleIds: z.array(z.string()),
  /** The type of the metric's criteria: «Текст» (written by hand) or «Список» (picked from a directory). */
  source: z.enum(['free', 'projects']),
});
type Values = z.infer<typeof schema>;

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
  /** The metric exists but its criteria container did not save: the caller opens the metric's editor. */
  onPartial: (metricId: string) => void;
  onCancel: () => void;
  /** True from the click on the button until everything is saved or given up: the panel must not close meanwhile. */
  onSavingChange?: (saving: boolean) => void;
  /** Reports whether anything was typed or picked, so the panel can ask before it closes over it. */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * Where the Create / Cancel buttons go. `undefined`: at the end of the form. An element: into it (the panel's
   * sticky footer), so they stay in view however many criteria are typed. `null`: the element is not there yet.
   */
  actionsTarget?: HTMLElement | null;
}

/** The submit button may live outside the `<form>` (in the panel's footer), so it names the form it belongs to. */
const FORM_ID = 'create-metric-form';

/**
 * Create a metric in one column: title, who it is for, the type of its criteria, one button.
 * Nothing is saved until the button: the metric, then the one manual criterion that carries the type — the
 * container people add their criteria to on the assessment screen. Absent from the DOM without `metric.manage`
 * and in a published quarter.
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
  onDirtyChange,
  actionsTarget,
}: Props) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const [createMetric] = useMetricsCreateMutation();
  const [createCriterion] = useCriteriaCreateMutation();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { title: '', description: '', jobTitleIds: [], source: 'free' },
  });
  const { control, register, setFocus } = form;
  const { errors, isSubmitting } = form.formState;
  const inFlight = useRef(false);
  const guard = useResetGuard();
  const progress = useRef<{ metricId: string; title: string; source: Values['source'] } | undefined>(undefined);
  useEffect(() => setFocus('title'), [setFocus]);

  const giveUp = (error?: unknown) => {
    const state = progress.current;
    if (!state) return;
    if (error !== undefined) notifyError(error);
    toast.error(t('create.partial', { title: state.title }));
    onPartial(state.metricId);
  };

  /** Creates the container. A reset question (INV-8) pauses it and `confirm` resumes it. */
  const createContainer = async (confirmReset: boolean) => {
    const state = progress.current;
    if (!state) return;
    await createCriterion({
      id: state.metricId,
      'idempotency-key': newIdempotencyKey(),
      criterionCreateBodyInput: {
        kind: 'manual',
        title: state.title,
        description: '',
        source: state.source,
        ...(confirmReset ? { confirmReset: true } : {}),
      },
    }).unwrap();
    toast.success(t('save.created'));
    onDone();
  };

  async function save(values: Values) {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      let metricId: string;
      const title = values.title.trim();
      try {
        const metric = await createMetric({
          'idempotency-key': newIdempotencyKey(),
          metricCreateBodyInput: { title, description: values.description, jobTitleIds: values.jobTitleIds },
        }).unwrap();
        metricId = metric.id;
      } catch (error) {
        notifyError(error);
        return;
      }
      progress.current = { metricId, title, source: values.source };
      await guard.run(createContainer, giveUp);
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
  const { isDirty } = form.formState;
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);
  // The form is gone (saved, cancelled): nothing is left unsaved here.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const actions = (
    <>
      <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
        {t('create.cancel')}
      </Button>
      <Button type="submit" form={FORM_ID} disabled={saving}>
        {t('create.submit')}
      </Button>
    </>
  );

  return (
    <form
      id={FORM_ID}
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

      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="metric-description">{t('form.description')}</Label>
          <span className="text-xs text-muted-foreground">{t('form.optional')}</span>
        </div>
        <Textarea
          id="metric-description"
          rows={3}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? 'metric-description-error' : undefined}
          {...register('description')}
        />
        <FieldError id="metric-description-error" message={errors.description?.message} />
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
            <JobTitleToggles
              value={field.value}
              onChange={field.onChange}
              allLabel={t('board.assigned_all')}
            />
          )}
        />
      </div>

      <div className="flex flex-col gap-2" role="group" aria-labelledby="metric-type-label">
        <span id="metric-type-label" className="text-sm font-medium">
          {t('create.type_label')}
        </span>
        <Controller
          control={control}
          name="source"
          render={({ field }) => (
            <>
              <ManualSourceSwitch source={field.value} onSourceChange={field.onChange} />
              <p className="text-sm text-muted-foreground">{t(field.value === 'projects' ? 'source.projects_hint' : 'source.free_hint')}</p>
            </>
          )}
        />
      </div>

      {actionsTarget === undefined ? (
        // Standalone: the primary action first, as it always was.
        <div className="flex gap-2">
          <Button type="submit" form={FORM_ID} disabled={saving}>
            {t('create.submit')}
          </Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
            {t('create.cancel')}
          </Button>
        </div>
      ) : actionsTarget ? (
        createPortal(actions, actionsTarget)
      ) : null}
      <ResetConfirmDialog guard={resetGuard} />
    </form>
  );
}
