import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Button,
  Input,
  Label,
  NativeSelect,
  Skeleton,
  StateMessage,
  Textarea,
  Toggle,
  VersionConflictBanner,
} from '@/shared/ui';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { cn, isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { useProjectsListQuery, useWeightScaleGetQuery } from '@/entities/directory';
import {
  ResetConfirmDialog,
  fixedWeightOf,
  formatWeight,
  useCriteriaCreateMutation,
  useCriteriaUpdateMutation,
  useMetricsGetQuery,
  useMetricsSummaryQuery,
  useResetGuard,
  useSettingsLocked,
  type Criterion,
  type CriterionInput,
  type CriterionKind,
  type ManualSource,
  type ScaleWeights,
} from '@/entities/metric';

/** The id that stands for "a criterion that does not exist yet". */
export const NEW_CRITERION = 'new';

const MAX_DECIMALS = 3;

const parseWeight = (raw: string): number => Number(raw.trim().replace(',', '.'));
const decimalsOf = (n: number): number => (String(n).split('.')[1] ?? '').length;

const schema = z
  .object({
    kind: z.enum(['fixed', 'manual']),
    title: z.string().trim().min(1, 'title_required').max(100, 'title_too_long'),
    description: z.string().max(1000, 'description_too_long'),
    weight: z.string(),
    projectId: z.string(),
    source: z.enum(['free', 'projects']),
  })
  .superRefine((value, ctx) => {
    if (value.kind !== 'fixed') return;
    const weight = parseWeight(value.weight);
    const fail = (message: string) => ctx.addIssue({ code: 'custom', path: ['weight'], message });
    if (value.weight.trim() === '' || !Number.isFinite(weight)) fail('weight_required');
    else if (weight < 1 || weight > 100) fail('weight_range');
    else if (decimalsOf(weight) > MAX_DECIMALS) fail('weight_precision');
  });
type Values = z.infer<typeof schema>;

const valuesOf = (criterion: Criterion | undefined): Values => ({
  kind: criterion?.kind ?? 'fixed',
  title: criterion?.title ?? '',
  description: criterion?.description ?? '',
  weight: criterion?.kind === 'fixed' && criterion.weight != null ? String(criterion.weight) : '',
  projectId: criterion?.projectId ?? '',
  source: criterion?.source ?? 'free',
});

function inputOf(values: Values): CriterionInput {
  const title = values.title.trim();
  return values.kind === 'fixed'
    ? { kind: 'fixed', title, description: values.description, weight: parseWeight(values.weight), projectId: values.projectId || null }
    : { kind: 'manual', title, description: values.description, source: values.source };
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; text: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <Toggle
          key={option.value}
          size="sm"
          variant="outline"
          disabled={disabled}
          pressed={option.value === value}
          onPressedChange={() => onChange(option.value)}
        >
          {option.text}
        </Toggle>
      ))}
    </div>
  );
}

function FieldError({ id, message, ns }: { id: string; message: string | undefined; ns: string }) {
  const { t } = useTranslation('metrics');
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {t(`${ns}.${message}`)}
    </p>
  );
}

interface FormProps {
  metricId: string;
  criterion: Criterion | undefined;
  onDone: () => void;
  reload: () => void;
  reloading: boolean;
}

function CriterionForm({ metricId, criterion, onDone, reload, reloading }: FormProps) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const projects = useProjectsListQuery({});
  const scale = useWeightScaleGetQuery({}, { skip: criterion?.kind === 'manual' });
  const summary = useMetricsSummaryQuery();
  const [create, { isLoading: creating }] = useCriteriaCreateMutation();
  const [update, { isLoading: updating }] = useCriteriaUpdateMutation();
  const guard = useResetGuard();
  const [conflict, setConflict] = useState(false);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: valuesOf(criterion) });
  const { errors } = form.formState;
  const kind = form.watch('kind');
  const source = form.watch('source');
  const typedWeight = form.watch('weight');
  const busy = creating || updating || guard.busy;

  function onError(error: unknown) {
    if (isVersionConflict(error)) {
      setConflict(true);
      reload();
    } else notifyError(error);
  }

  async function save(values: Values) {
    setConflict(false);
    const input = inputOf(values);
    await guard.run(async (confirmReset) => {
      const flag = confirmReset ? { confirmReset: true } : {};
      if (criterion) {
        await update({ id: criterion.id, criterionUpdateBodyInput: { ...input, version: criterion.version, ...flag } }).unwrap();
      } else {
        await create({
          id: metricId,
          'idempotency-key': newIdempotencyKey(),
          criterionCreateBodyInput: { ...input, ...flag },
        }).unwrap();
      }
      toast.success(t('criterion.saved'));
      onDone();
    }, onError);
  }

  const submit = form.handleSubmit((values) => save(values));

  // What the sum of fixed weights becomes if this is saved. Display arithmetic only (INV-4 is about the bonus).
  const entered = parseWeight(typedWeight);
  const total =
    summary.data && kind === 'fixed' && Number.isFinite(entered) && typedWeight.trim() !== ''
      ? summary.data.fixedTotal - (criterion ? fixedWeightOf(criterion) : 0) + entered
      : undefined;

  const scaleWeights: ScaleWeights | undefined = criterion?.weights ?? scale.data;
  const kindChanged = criterion !== undefined && criterion.kind !== kind;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {conflict ? (
        <VersionConflictBanner
          busy={reloading || busy}
          onKeepMine={() => void submit()}
          onTakeTheirs={() => {
            form.reset(valuesOf(criterion));
            setConflict(false);
          }}
        />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span id="criterion-kind-label" className="text-sm font-medium">
          {t('criterion.kind_label')}
        </span>
        <Choice<CriterionKind>
          label={t('criterion.kind_label')}
          value={kind}
          disabled={locked}
          onChange={(next) => form.setValue('kind', next, { shouldDirty: true })}
          options={[
            { value: 'fixed', text: t('criterion.kind.fixed') },
            { value: 'manual', text: t('criterion.kind.manual') },
          ]}
        />
        <p className="text-sm text-muted-foreground">{t(`criterion.kind_hint.${kind}`)}</p>
        {kindChanged ? (
          <p role="status" className="text-sm text-warning">
            {t('criterion.kind_change_hint')}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="criterion-title">{t('criterion.title')}</Label>
        <Input
          id="criterion-title"
          autoComplete="off"
          disabled={locked}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? 'criterion-title-error' : undefined}
          {...form.register('title')}
        />
        <FieldError id="criterion-title-error" ns="form.error" message={errors.title?.message} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="criterion-description">{t('criterion.description')}</Label>
        <Textarea
          id="criterion-description"
          rows={2}
          disabled={locked}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? 'criterion-description-error' : undefined}
          {...form.register('description')}
        />
        <FieldError id="criterion-description-error" ns="form.error" message={errors.description?.message} />
      </div>

      {kind === 'fixed' ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="criterion-weight">{t('criterion.weight')}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="criterion-weight"
                inputMode="decimal"
                autoComplete="off"
                disabled={locked}
                className="w-28 text-right tabular-nums"
                aria-invalid={errors.weight ? true : undefined}
                aria-describedby={errors.weight ? 'criterion-weight-error' : 'criterion-weight-total'}
                {...form.register('weight')}
              />
              <span aria-hidden="true" className="text-sm text-muted-foreground">
                %
              </span>
            </div>
            <FieldError id="criterion-weight-error" ns="form.error" message={errors.weight?.message} />
            <p id="criterion-weight-total" role="status" className="text-sm text-muted-foreground">
              {summary.data?.hasManual
                ? t('criterion.weight_normalised')
                : total === undefined
                  ? t('criterion.weight_hint')
                  : total === 100
                    ? t('criterion.weight_total_exact')
                    : total < 100
                      ? t('criterion.weight_total_under', { total: formatWeight(total), rest: formatWeight(100 - total) })
                      : (
                          <span className="text-warning">
                            {t('criterion.weight_total_over', { total: formatWeight(total), over: formatWeight(total - 100) })}
                          </span>
                        )}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="criterion-project">{t('criterion.project')}</Label>
            <NativeSelect id="criterion-project" disabled={locked} {...form.register('projectId')}>
              <option value="">{t('criterion.project_none')}</option>
              {(projects.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </NativeSelect>
            <p className="text-sm text-muted-foreground">{t('criterion.project_hint')}</p>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('criterion.source_label')}</span>
            <Choice<ManualSource>
              label={t('criterion.source_label')}
              value={source}
              disabled={locked}
              onChange={(next) => form.setValue('source', next, { shouldDirty: true })}
              options={[
                { value: 'free', text: t('criterion.source.free') },
                { value: 'projects', text: t('criterion.source.projects') },
              ]}
            />
            <p className="text-sm text-muted-foreground">{t(`criterion.source_hint.${source}`)}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('criterion.sizes_label')}</span>
            {scaleWeights ? (
              <dl className="flex gap-4 text-sm">
                {(['s', 'm', 'l'] as const).map((size) => (
                  <div key={size} className="flex gap-1.5">
                    <dt className="font-medium">{size.toUpperCase()}</dt>
                    <dd className={cn('tabular-nums text-muted-foreground')}>{formatWeight(scaleWeights[size])}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <Skeleton className="h-5 w-32" />
            )}
            <p className="text-sm text-muted-foreground">
              {criterion ? t('criterion.sizes_hint_saved') : t('criterion.sizes_hint_new')}
            </p>
          </div>
        </>
      )}

      <div className="flex gap-2">
        {locked ? null : (
          <Can action="metric.manage">
            <Button type="submit" disabled={busy}>
              {criterion ? t('criterion.save') : t('criterion.add_submit')}
            </Button>
          </Can>
        )}
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('criterion.cancel')}
        </Button>
      </div>
      <ResetConfirmDialog guard={guard} />
    </form>
  );
}

/**
 * Create (`criterionId="new"`) or edit one criterion of a metric, either kind: fixed weight set
 * by the manager, or manual (the employee adds positions; weights come from the S/M/L scale).
 * Changing the kind resets the answers of the criterion: the server asks for confirmation (INV-8).
 */
export function SaveCriterionForm({
  metricId,
  criterionId,
  onDone,
}: {
  metricId: string;
  criterionId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  if (query.isLoading) return <Skeleton className="h-40 w-full" />;
  const criterion = query.data?.criteria.find((c) => c.id === criterionId);
  if (!query.data || (criterionId !== NEW_CRITERION && !criterion)) {
    return <StateMessage layout="row" role="alert" title={t('criterion.not_found')} />;
  }
  return (
    <CriterionForm
      key={criterion?.id ?? NEW_CRITERION}
      metricId={metricId}
      criterion={criterion}
      onDone={onDone}
      reload={() => void query.refetch()}
      reloading={query.isFetching}
    />
  );
}
