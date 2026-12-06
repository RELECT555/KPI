import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button, Input, Label, Skeleton, StateMessage, Textarea, Toggle, VersionConflictBanner } from '@/shared/ui';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { useJobTitlesListQuery } from '@/entities/directory';
import {
  ResetConfirmDialog,
  useMetricsCreateMutation,
  useMetricsGetQuery,
  useMetricsUpdateMutation,
  useResetGuard,
  useSettingsLocked,
  type Metric,
  type MetricInput,
} from '@/entities/metric';

/** The id that stands for "a metric that does not exist yet" (`?metric=new`). */
export const NEW_METRIC = 'new';

const schema = z.object({
  title: z.string().trim().min(1, 'title_required').max(100, 'title_too_long'),
  description: z.string().max(1000, 'description_too_long'),
  jobTitleIds: z.array(z.string()),
});
type Values = z.infer<typeof schema>;

const valuesOf = (metric: Metric | undefined): Values => ({
  title: metric?.title ?? '',
  description: metric?.description ?? '',
  jobTitleIds: metric?.jobTitleIds ?? [],
});

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** Only what the person changed goes to the server: an untouched assignment must not ask for a reset. */
function changesOf(metric: Metric, values: Values): Partial<MetricInput> {
  const changes: Partial<MetricInput> = {};
  if (values.title.trim() !== metric.title) changes.title = values.title.trim();
  if (values.description !== metric.description) changes.description = values.description;
  if (!sameSet(values.jobTitleIds, metric.jobTitleIds)) changes.jobTitleIds = values.jobTitleIds;
  return changes;
}

interface FormProps {
  metric: Metric | undefined;
  onSaved: (metricId: string) => void;
  /** Re-read the row after a conflict. */
  reload?: () => void;
  reloading?: boolean;
}

function MetricForm({ metric, onSaved, reload, reloading }: FormProps) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const jobTitles = useJobTitlesListQuery();
  const [create, { isLoading: creating }] = useMetricsCreateMutation();
  const [update, { isLoading: updating }] = useMetricsUpdateMutation();
  const guard = useResetGuard();
  const [conflict, setConflict] = useState(false);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: valuesOf(metric) });
  const { errors } = form.formState;

  function onError(error: unknown) {
    if (isVersionConflict(error)) {
      setConflict(true);
      reload?.();
    } else notifyError(error);
  }

  async function save(values: Values) {
    setConflict(false);
    if (!metric) {
      try {
        const created = await create({
          body: { title: values.title.trim(), description: values.description, jobTitleIds: values.jobTitleIds },
        }).unwrap();
        toast.success(t('save.created'));
        onSaved(created.id);
      } catch (error) {
        notifyError(error);
      }
      return;
    }
    const changes = changesOf(metric, values);
    if (Object.keys(changes).length === 0) return;
    await guard.run(async (confirmReset) => {
      await update({
        id: metric.id,
        metricUpdateBodyInput: { ...changes, version: metric.version, ...(confirmReset ? { confirmReset: true } : {}) },
      }).unwrap();
      toast.success(t('save.saved'));
      form.reset({ ...values, title: values.title.trim() });
      onSaved(metric.id);
    }, onError);
  }

  const submit = form.handleSubmit((values) => save(values));
  const busy = creating || updating || guard.busy;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-5">
      {conflict ? (
        <VersionConflictBanner
          busy={reloading || busy}
          onKeepMine={() => void submit()}
          onTakeTheirs={() => {
            form.reset(valuesOf(metric));
            setConflict(false);
          }}
        />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="metric-title">{t('form.title')}</Label>
        <Input
          id="metric-title"
          autoComplete="off"
          disabled={locked}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? 'metric-title-error' : undefined}
          {...form.register('title')}
        />
        {errors.title ? (
          <p id="metric-title-error" role="alert" className="text-sm text-destructive">
            {t(`form.error.${errors.title.message ?? 'title_required'}`)}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="metric-description">{t('form.description')}</Label>
        <Textarea
          id="metric-description"
          rows={3}
          disabled={locked}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? 'metric-description-error' : undefined}
          {...form.register('description')}
        />
        {errors.description ? (
          <p id="metric-description-error" role="alert" className="text-sm text-destructive">
            {t(`form.error.${errors.description.message ?? 'description_too_long'}`)}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2" role="group" aria-labelledby="metric-assignment-label">
        <span id="metric-assignment-label" className="text-sm font-medium">
          {t('form.assignment')}
        </span>
        {jobTitles.isLoading ? (
          <Skeleton className="h-8 w-64" />
        ) : jobTitles.isError ? (
          <StateMessage
            layout="row"
            role="alert"
            title={t('form.job_titles_failed')}
            action={
              <Button type="button" size="sm" variant="outline" onClick={() => void jobTitles.refetch()}>
                {t('form.retry')}
              </Button>
            }
          />
        ) : (
          <Controller
            control={form.control}
            name="jobTitleIds"
            render={({ field }) => (
              <div className="flex flex-wrap gap-1.5">
                {(jobTitles.data ?? []).map((title) => (
                  <Toggle
                    key={title.id}
                    size="sm"
                    variant="outline"
                    disabled={locked}
                    pressed={field.value.includes(title.id)}
                    onPressedChange={(on) =>
                      field.onChange(on ? [...field.value, title.id] : field.value.filter((id) => id !== title.id))
                    }
                  >
                    {title.name}
                  </Toggle>
                ))}
              </div>
            )}
          />
        )}
        <p className="text-sm text-muted-foreground">{t('form.assignment_hint')}</p>
        {metric ? <p className="text-sm text-muted-foreground">{t('form.assignment_reset_hint')}</p> : null}
      </div>

      {locked ? null : (
        <Can action="metric.manage">
          <div>
            <Button type="submit" disabled={busy}>
              {metric ? t('save.update') : t('save.create')}
            </Button>
          </div>
        </Can>
      )}

      <ResetConfirmDialog guard={guard} />
    </form>
  );
}

/**
 * Create (`metricId="new"`) or edit one metric's own fields: title, description and
 * the job titles it is assigned to. Criteria are `save-criterion`'s. Props are ids only.
 */
export function SaveMetricForm({ metricId, onSaved }: { metricId: string; onSaved: (metricId: string) => void }) {
  if (metricId === NEW_METRIC) return <MetricForm metric={undefined} onSaved={onSaved} />;
  return <ExistingMetricForm metricId={metricId} onSaved={onSaved} />;
}

function ExistingMetricForm({ metricId, onSaved }: { metricId: string; onSaved: (metricId: string) => void }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  if (query.isLoading) return <Skeleton className="h-48 w-full" />;
  if (!query.data) {
    // 403 and 404 look the same (INV-1); anything else is a failure worth retrying.
    const status = (query.error as { status?: unknown } | undefined)?.status;
    if (status === 404 || status === 403) {
      return <StateMessage title={t('editor.not_found_title')} description={t('editor.not_found_description')} />;
    }
    return (
      <StateMessage
        role="alert"
        title={t('editor.error_title')}
        action={
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            {t('form.retry')}
          </Button>
        }
      />
    );
  }
  return (
    <MetricForm
      key={query.data.id}
      metric={query.data}
      onSaved={onSaved}
      reload={() => void query.refetch()}
      reloading={query.isFetching}
    />
  );
}
