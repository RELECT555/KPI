import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
  VersionConflictBanner,
} from '@/shared/ui';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can } from '@/entities/permission';
import { WeightSizePicker, useProjectsListQuery } from '@/entities/directory';
import {
  ResetConfirmDialog,
  parseWeight,
  weightErrorOf,
  useCriteriaCreateMutation,
  useCriteriaUpdateMutation,
  useMetricsGetQuery,
  useResetGuard,
  useSettingsLocked,
  type Criterion,
  type CriterionInput,
} from '@/entities/metric';

/** The id that stands for "a criterion that does not exist yet". */
export const NEW_CRITERION = 'new';

const schema = z
  .object({
    title: z.string().trim().min(1, 'title_required').max(100, 'title_too_long'),
    description: z.string().max(1000, 'description_too_long'),
    weight: z.string(),
    projectId: z.string(),
  })
  .superRefine((value, ctx) => {
    const message = weightErrorOf(value.weight);
    if (message) ctx.addIssue({ code: 'custom', path: ['weight'], message });
  });
type Values = z.infer<typeof schema>;

const valuesOf = (criterion: Criterion | undefined): Values => ({
  title: criterion?.title ?? '',
  description: criterion?.description ?? '',
  weight: criterion?.kind === 'fixed' && criterion.weight != null ? String(criterion.weight) : '',
  projectId: criterion?.projectId ?? '',
});

function inputOf(values: Values): CriterionInput {
  return {
    kind: 'fixed',
    title: values.title.trim(),
    description: values.description,
    weight: parseWeight(values.weight),
    projectId: values.projectId || null,
  };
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
  /** After a successful save, instead of `onDone`: the add form uses it to stay open for the next criterion. */
  onSaved?: () => void;
  reload: () => void;
  reloading: boolean;
}

function CriterionForm({ metricId, criterion, onDone, onSaved, reload, reloading }: FormProps) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const projects = useProjectsListQuery({});
  const [create, { isLoading: creating }] = useCriteriaCreateMutation();
  const [update, { isLoading: updating }] = useCriteriaUpdateMutation();
  const guard = useResetGuard();
  const [conflict, setConflict] = useState(false);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: valuesOf(criterion) });
  const { errors } = form.formState;
  const busy = creating || updating || guard.busy;
  const { setFocus } = form;
  // A new criterion starts in its title: typing, Enter, next one.
  useEffect(() => {
    if (!criterion) setFocus('title');
  }, [criterion, setFocus]);
  // The description is optional: it stays behind a link until the person wants it (or it already has text).
  const [showDescription, setShowDescription] = useState(Boolean(criterion?.description));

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
      (onSaved ?? onDone)();
    }, onError);
  }

  const submit = form.handleSubmit((values) => save(values));

  const showProject = (projects.data?.length ?? 0) > 0 || Boolean(criterion?.projectId);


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
          <span className="text-sm font-medium">{t('criterion.size_label')}</span>
          <Controller
            control={form.control}
            name="weight"
            render={({ field }) => <WeightSizePicker value={field.value} onChange={field.onChange} disabled={locked} />}
          />
          <FieldError id="criterion-weight-error" ns="form.error" message={errors.weight?.message} />
      </div>

      {showDescription ? (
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
      ) : (
        <Button
          type="button"
          variant="link"
          size="sm"
          disabled={locked}
          className="-mt-2 h-auto w-fit px-0"
          onClick={() => setShowDescription(true)}
        >
          + {t('criterion.add_description')}
        </Button>
      )}

      {showProject ? (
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
        </div>
      ) : null}

      <div className="flex gap-2">
        {locked ? null : (
          <Can action="metric.manage">
            <Button type="submit" disabled={busy}>
              {criterion ? t('criterion.save') : t('criterion.add_submit')}
            </Button>
          </Can>
        )}
        <Button type="button" variant="ghost" onClick={onDone}>
          {criterion ? t('criterion.cancel') : t('criterion.close')}
        </Button>
      </div>
      <ResetConfirmDialog guard={guard} />
    </form>
  );
}

/**
 * Create (`criterionId="new"`) or edit one criterion the manager writes: a title and a size S/M/L (its
 * percent comes from the directory scale). A metric whose criteria the employee adds is not edited
 * here: it is the «employee adds criteria himself» box (`features/employee-fills`). Changing a weight
 * resets the answers to the criterion: the server asks for confirmation (INV-8).
 */
export function SaveCriterionForm({
  metricId,
  criterionId,
  onDone,
  onSaved,
}: {
  metricId: string;
  criterionId: string;
  onDone: () => void;
  onSaved?: () => void;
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
      onSaved={onSaved}
      reload={() => void query.refetch()}
      reloading={query.isFetching}
    />
  );
}
