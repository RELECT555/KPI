import { useEffect, useId, useRef, useState } from 'react';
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
    title: z
      .string()
      .trim()
      .min(1, 'title_required')
      .max(100, 'title_too_long'),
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
  weight:
    criterion?.kind === 'fixed' && criterion.weight != null
      ? String(criterion.weight)
      : '',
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

function FieldError({
  id,
  message,
  ns,
}: {
  id: string;
  message: string | undefined;
  ns: string;
}) {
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
  /** Leave the form: Cancel of an edit, and its successful save. The add row has nothing to leave. */
  onDone?: () => void;
  /** After a successful save, instead of `onDone`: the add row uses it to start clean for the next criterion. */
  onSaved?: () => void;
  /** The add row only: take focus on mount. An edit always opens in its title. */
  autoFocus?: boolean;
  reload: () => void;
  reloading: boolean;
}

function CriterionForm({
  metricId,
  criterion,
  onDone,
  onSaved,
  autoFocus,
  reload,
  reloading,
}: FormProps) {
  const { t } = useTranslation('metrics');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const projects = useProjectsListQuery({});
  const [create, { isLoading: creating }] = useCriteriaCreateMutation();
  const [update, { isLoading: updating }] = useCriteriaUpdateMutation();
  const guard = useResetGuard();
  const [conflict, setConflict] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: valuesOf(criterion),
  });
  const { errors } = form.formState;
  const busy = creating || updating || guard.busy;
  const { setFocus } = form;
  // The add row and an edited row are on screen together: their ids must not meet.
  const uid = useId();
  const adding = criterion === undefined;
  // An edit opens in its title: it keeps focus from being lost when the pencil that opened the form is replaced by
  // it, and scrolls the form into view. The add row is always on screen, so it takes focus only when asked to
  // (after a criterion was just added, for the next one), never on its own when the panel opens.
  const focusTitle = !adding || autoFocus === true;
  useEffect(() => {
    if (focusTitle) setFocus('title');
  }, [setFocus, focusTitle]);
  // The description is optional: it stays behind a link until the person wants it (or it already has text).
  // In the add row the same link also brings the project: the row itself is a title and a size.
  const [showDescription, setShowDescription] = useState(
    Boolean(criterion?.description),
  );
  // Enter twice in a row must not add the criterion twice: the mutation's own flag is a render late for that.
  const inFlight = useRef(false);

  function onError(error: unknown) {
    if (isVersionConflict(error)) {
      setConflict(true);
      reload();
    } else notifyError(error);
  }

  async function save(values: Values) {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await send(values);
    } finally {
      inFlight.current = false;
    }
  }

  async function send(values: Values) {
    setConflict(false);
    const input = inputOf(values);
    await guard.run(async (confirmReset) => {
      const flag = confirmReset ? { confirmReset: true } : {};
      if (criterion) {
        await update({
          id: criterion.id,
          criterionUpdateBodyInput: {
            ...input,
            version: criterion.version,
            ...flag,
          },
        }).unwrap();
      } else {
        await create({
          id: metricId,
          'idempotency-key': newIdempotencyKey(),
          criterionCreateBodyInput: { ...input, ...flag },
        }).unwrap();
      }
      toast.success(t('criterion.saved'));
      (onSaved ?? onDone)?.();
    }, onError);
  }

  const submit = form.handleSubmit((values) => save(values));

  const showProject =
    ((projects.data?.length ?? 0) > 0 || Boolean(criterion?.projectId)) &&
    (!adding || showDescription);

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-4"
    >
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

      {adding ? (
        // The add row: a title, a size, Enter. No labels above it, so it sits in the list like one more row.
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${uid}-new-title`}>{t('criterion.title')}</Label>
            <Input
              id={`${uid}-new-title`}
              className="min-w-0"
              autoComplete="off"
              placeholder={t('criterion.quick_placeholder')}
              aria-label={t('criterion.quick_placeholder')}
              // Not disabled: that would drop the cursor. Whatever is typed while the save runs would be wiped by the
              // fresh row that follows, so it is not taken.
              readOnly={busy}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? `${uid}-title-error` : undefined}
              {...form.register('title')}
            />
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                {t('criterion.size_label')}
              </span>
              <Controller
                control={form.control}
                name="weight"
                render={({ field }) => (
                  <WeightSizePicker
                    value={field.value}
                    onChange={field.onChange}
                    disabled={busy}
                  />
                )}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onDone ? (
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onDone}>
                  {t('criterion.cancel')}
                </Button>
              ) : null}
              {showDescription ? null : (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-9 px-1"
                  onClick={() => setShowDescription(true)}
                >
                  {t('criterion.more')}
                </Button>
              )}
              <Button type="submit" size="sm" disabled={busy}>
                {t('criterion.add')}
              </Button>
            </div>
          </div>
          <FieldError
            id={`${uid}-title-error`}
            ns="form.error"
            message={errors.title?.message}
          />
          <FieldError
            id={`${uid}-weight-error`}
            ns="form.error"
            message={errors.weight?.message}
          />
        </div>
      ) : (
        /* The title takes what the size picker leaves; when the form is too narrow for both, the picker drops under it. */
        <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5">
            <Label htmlFor={`${uid}-title`}>{t('criterion.title')}</Label>
            <Input
              id={`${uid}-title`}
              autoComplete="off"
              disabled={locked}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? `${uid}-title-error` : undefined}
              {...form.register('title')}
            />
            <FieldError
              id={`${uid}-title-error`}
              ns="form.error"
              message={errors.title?.message}
            />
          </div>

          {/* Capped, so the off-scale warning wraps inside it instead of widening it and pushing the picker down. */}
          <div className="flex max-w-56 flex-col gap-1.5">
            <span className="text-sm font-medium">
              {t('criterion.size_label')}
            </span>
            <Controller
              control={form.control}
              name="weight"
              render={({ field }) => (
                <WeightSizePicker
                  value={field.value}
                  onChange={field.onChange}
                  disabled={locked}
                />
              )}
            />
            <FieldError
              id={`${uid}-weight-error`}
              ns="form.error"
              message={errors.weight?.message}
            />
          </div>
        </div>
      )}

      {showDescription ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-description`}>
            {t('criterion.description')}
          </Label>
          <Textarea
            id={`${uid}-description`}
            rows={2}
            disabled={locked}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={
              errors.description ? `${uid}-description-error` : undefined
            }
            {...form.register('description')}
          />
          <FieldError
            id={`${uid}-description-error`}
            ns="form.error"
            message={errors.description?.message}
          />
        </div>
      ) : null}

      {showProject ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${uid}-project`}>{t('criterion.project')}</Label>
          <NativeSelect
            id={`${uid}-project`}
            disabled={locked}
            {...form.register('projectId')}
          >
            <option value="">{t('criterion.project_none')}</option>
            {(projects.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      {adding ? null : (
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          {locked ? null : (
            <Can action="metric.manage">
              <Button type="submit" disabled={busy}>
                {t('criterion.save')}
              </Button>
            </Can>
          )}
          <Button type="button" variant="ghost" onClick={onDone}>
            {t('criterion.cancel')}
          </Button>
          {showDescription ? null : (
            <Button
              type="button"
              variant="link"
              size="sm"
              disabled={locked}
              className="h-9 px-2"
              onClick={() => setShowDescription(true)}
            >
              + {t('criterion.add_description')}
            </Button>
          )}
        </div>
      )}
      <ResetConfirmDialog guard={guard} />
    </form>
  );
}

/**
 * Create (`criterionId="new"`) or edit one criterion the manager writes: a title and a size S/M/L (its
 * percent comes from the directory scale). Creating is one row (title, size, Enter) that the caller keeps at
 * the end of the list; editing is the full form with Save and Cancel. A metric whose criteria the employee adds is not edited
 * here: it is the «employee adds criteria himself» box (`features/employee-fills`). Changing a weight
 * resets the answers to the criterion: the server asks for confirmation (INV-8).
 */
export function SaveCriterionForm({
  metricId,
  criterionId,
  onDone,
  onSaved,
  autoFocus,
}: {
  metricId: string;
  criterionId: string;
  onDone?: () => void;
  onSaved?: () => void;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId });
  if (query.isLoading) return <Skeleton className="h-40 w-full" />;
  const criterion = query.data?.criteria.find((c) => c.id === criterionId);
  if (!query.data || (criterionId !== NEW_CRITERION && !criterion)) {
    return (
      <StateMessage
        layout="row"
        role="alert"
        title={t('criterion.not_found')}
      />
    );
  }
  return (
    <CriterionForm
      key={criterion?.id ?? NEW_CRITERION}
      metricId={metricId}
      criterion={criterion}
      onDone={onDone}
      onSaved={onSaved}
      autoFocus={autoFocus}
      reload={() => void query.refetch()}
      reloading={query.isFetching}
    />
  );
}
