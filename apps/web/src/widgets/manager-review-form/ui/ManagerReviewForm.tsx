import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Eye, EyeOff, ListPlus, ListX, Lock, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useReviewsGetQuery, type ManagerReview, type ReviewItem, type ReviewMetric } from '@/entities/manager-review';
import { useProjectsListQuery, WeightSelect } from '@/entities/directory';
import { Can } from '@/entities/permission';
import { usePeriodMetricPlanQuery } from '@/entities/period';
import { useChooseReviewMetrics, type MetricsAffected } from '@/features/choose-review-metrics';
import { useFinishReview } from '@/features/finish-review';
import { ReturnReviewButton } from '@/features/return-review';
import { useScoreEmployee } from '@/features/score-employee';
import { formatNumber, formatPercent } from '@/shared/lib/format';
import { isNotFoundError } from '@/shared/lib/not-found';
import { cn } from '@/shared/lib';
import { Banner, BottomBar, Button, ConfirmDialog, Input, Label, NativeSelect, Skeleton, StateMessage, Textarea, Toggle, VersionConflictBanner } from '@/shared/ui';
import {
  contributionOf,
  draftOf,
  filledCount,
  hasIncompletePosition,
  hasInvalid,
  isDirty,
  itemsOf,
  metricsOf,
  parseScore,
  potentialOf,
  previewPercent,
  selfContributionOf,
  toPatch,
  type Draft,
  type PositionDraft,
} from '../lib/draft';
import { METRIC_DRAG_TYPE, MetricPool } from './MetricPool';

const MAX_COMMENT = 2000;
/** The counter of the comment appears only when the limit is near: `maxLength` otherwise cuts a paste silently. */
const COMMENT_COUNTER_FROM = 1800;

/**
 * The two figures at the right of every row of the assessment: the potential and the score. A figure standing over a
 * score field (a total, a header) ends where the digits typed in the field end: the field's padding plus its border.
 */
const POTENTIAL = 'w-14 shrink-0 text-right tabular-nums';
const SCORE = 'w-20 shrink-0 pr-[calc(--spacing(3)+1px)] text-right tabular-nums';
const SELF_KEY = 'kpi_review_self';

/** The «show self-assessment» switch is remembered: a manager going through a team wants it the same on every page. */
function useRememberedFlag(key: string): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(() => {
    try {
      return window.localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, next ? '1' : '0');
    } catch {
      /* a private window: the choice lasts until the page is closed */
    }
  };
  return [value, set];
}

/**
 * The manager's side of one review, as a workspace: the assessment field with the metrics chosen for this employee
 * (potential and score per metric and criterion; zero is a filled score), the employee's self-assessment beside it on
 * demand, and the quarter's metrics at the right to drag into the field. A live «Расчёт премии» from `@kpi/scoring`
 * is marked as preliminary (FE-INV-6); save / finish / return.
 * The draft is unsaved input in this component; every server value stays in the RTK Query cache (FE-INV-1).
 */
export function ManagerReviewForm({ reviewId }: { reviewId: string }) {
  const { t } = useTranslation('employeeReview');
  const query = useReviewsGetQuery({ id: reviewId });

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label={t('loading')}>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (!query.data) {
    return isNotFoundError(query.error) ? (
      <StateMessage title={t('not_found.title')} description={t('not_found.description')} />
    ) : (
      <StateMessage
        role="alert"
        title={t('error.title')}
        description={t('error.description')}
        action={
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t('error.retry')}
          </Button>
        }
      />
    );
  }
  return <FormBody key={query.data.id} review={query.data} refreshing={query.isFetching} refetch={() => void query.refetch()} />;
}

interface BodyProps {
  review: ManagerReview;
  refreshing: boolean;
  refetch: () => void;
}

function FormBody({ review, refreshing, refetch }: BodyProps) {
  const { t, i18n } = useTranslation('employeeReview');
  const [draft, setDraft] = useState<Draft>(() => draftOf(review));
  const [conflict, setConflict] = useState(false);
  const { save, saving } = useScoreEmployee();
  const { finish, finishing } = useFinishReview();
  const { choose, choosing } = useChooseReviewMetrics();
  const listRef = useRef<HTMLDivElement>(null);
  const [showSelf, setShowSelf] = useRememberedFlag(SELF_KEY);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [overField, setOverField] = useState(false);
  const [pendingSet, setPendingSet] = useState<{ ids: string[]; affected: MetricsAffected } | null>(null);

  // A new server value replaces the draft only when the draft had no unsaved changes against the previous one.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const previous = useRef(review);
  useEffect(() => {
    const before = previous.current;
    if (before === review) return;
    previous.current = review;
    if (!isDirty(before, draftRef.current)) setDraft(draftOf(review));
  }, [review]);

  // What the sheet shows: the server's rows with the manager's own positions as the draft has them.
  const metrics = metricsOf(review, draft);
  const items = itemsOf(review, draft);
  const readOnly = review.periodStatus === 'published';
  const returned = review.status === 'draft' && Boolean(review.returnComment);
  const editable = !readOnly;
  const dirty = isDirty(review, draft);
  const incomplete = hasIncompletePosition(review, draft);
  const projects = useProjectsListQuery({});
  const filled = filledCount(review, draft);
  const invalid = hasInvalid(review, draft);
  const missing = items.length - filled;
  const busy = saving || finishing || choosing;
  const canChoose = review.metricsEditable;
  const assigned = new Set(review.metrics.map((m) => m.id));
  // The same query as the pool's: one request. An empty plan changes what the empty field tells the manager to do.
  const plan = usePeriodMetricPlanQuery({ id: review.periodId });
  const planEmpty = plan.isSuccess && plan.data.metrics.length === 0;
  const hasMetrics = review.metrics.length > 0;
  // An empty plan leaves nothing to drag: the column of the pool would be an empty card, so the field takes the width.
  const showPool = !(planEmpty && canChoose && editable);

  // Unsaved input → the preview of @kpi/scoring; saved → the server's own number (FE-INV-6).
  const preview = dirty ? previewPercent(review, draft) : (review.percent ?? undefined);
  // Same rule as the team list: the figure is final only when the review is finished (or the quarter published).
  const preliminary = preview !== undefined && !readOnly && (dirty || review.status !== 'reviewed');

  const onConflict = () => {
    setConflict(true);
    refetch();
  };

  const onSave = async () => {
    const outcome = await save(toPatch(review, draft));
    if (outcome.ok) setDraft(draftOf(outcome.review));
    else if (outcome.conflict) onConflict();
  };

  const onFinish = async () => {
    let current = review;
    if (dirty) {
      const saved = await save(toPatch(review, draft), { silent: true });
      if (!saved.ok) {
        if (saved.conflict) onConflict();
        return;
      }
      current = saved.review;
      setDraft(draftOf(current));
    }
    const done = await finish({ reviewId: current.id, version: current.version });
    if (!done.ok && done.conflict) onConflict();
  };

  // «Keep mine»: the draft goes again on top of the freshly read version.
  const keepMine = async () => {
    const outcome = await save(toPatch(review, draft));
    if (outcome.ok) {
      setConflict(false);
      setDraft(draftOf(outcome.review));
    } else if (outcome.conflict) refetch();
  };
  const acceptTheirs = () => {
    setDraft(draftOf(review));
    setConflict(false);
  };

  /** The whole set of the employee's metrics; a 409 that says something would be lost is asked first (INV-8). */
  const applyMetrics = async (ids: string[], confirmReset = false) => {
    const outcome = await choose(review, ids, confirmReset);
    if (outcome.ok) setPendingSet(null);
    else if (outcome.conflict) {
      setPendingSet(null);
      onConflict();
    } else if (outcome.confirm) setPendingSet({ ids, affected: outcome.confirm });
  };
  const addMetric = (id: string) => {
    if (canChoose && !assigned.has(id)) void applyMetrics([...assigned, id]);
  };
  const removeMetric = (id: string) => void applyMetrics([...assigned].filter((m) => m !== id));
  const toggleCollapsed = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const onFieldDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setOverField(false);
    addMetric(event.dataTransfer.getData(METRIC_DRAG_TYPE));
  };

  const addPosition = (criterionId: string) =>
    setDraft((d) => ({
      ...d,
      positions: [...d.positions, { id: crypto.randomUUID(), criterionId, title: '', projectId: null, weightId: null, weight: null }],
    }));
  const changePosition = (id: string, patch: Partial<Omit<PositionDraft, 'id' | 'criterionId'>>) =>
    setDraft((d) => ({ ...d, positions: d.positions.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const removePosition = (id: string) =>
    setDraft((d) => {
      const { [id]: _dropped, ...scores } = d.scores;
      return { ...d, scores, positions: d.positions.filter((p) => p.id !== id) };
    });

  // Enter in a score field goes to the next one, the last one goes to the comment (docs/frontend/01-overview.md §12).
  // A field reached this way is selected: typing replaces the old score instead of gluing digits to it.
  const onScoreKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const fields = [...(listRef.current?.querySelectorAll<HTMLInputElement>('input[data-score-input]') ?? [])];
    const next = fields[fields.indexOf(event.currentTarget) + 1] ?? document.getElementById('manager-comment');
    next?.focus();
    if (next instanceof HTMLInputElement) next.select();
  };

  // The line under the figure: why saving is blocked, otherwise how far the review is.
  const reasonText = invalid ? t('summary.invalid') : incomplete ? t('summary.position_incomplete') : null;

  return (
    // `max-sm:pb-10`: on a phone the pinned bar wraps to two rows and is taller than the spacer under it.
    <div className="flex flex-col gap-6 max-sm:pb-10">
      {readOnly ? (
        <Banner icon={<Lock />} title={t('banner.published_title')}>
          {t('banner.published_text')}
        </Banner>
      ) : null}
      {returned ? (
        <Banner icon={<RotateCcw />} title={t('banner.returned_title')}>
          <p>
            {t('banner.returned_reason')}{' '}
            <span className="break-words whitespace-pre-wrap text-foreground">{review.returnComment}</span>
          </p>
        </Banner>
      ) : null}
      {conflict ? <VersionConflictBanner busy={refreshing || busy} onKeepMine={() => void keepMine()} onTakeTheirs={acceptTheirs} /> : null}

      <div className={cn('grid items-start gap-4', showPool && 'lg:grid-cols-[minmax(0,1fr)_17rem]')}>
        <div className="flex min-w-0 flex-col gap-4">
          {/* Same height as the pool's header at the right: the two cards start on one line. */}
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t('workspace.mine')}</h2>
            {/* With no metrics there is nothing to put the self-assessment beside, unless it has a comment to show. */}
            {hasMetrics || review.selfComment ? (
              <Toggle
                variant="outline"
                size="sm"
                className="border-border"
                pressed={showSelf}
                onPressedChange={setShowSelf}
                aria-label={t('workspace.self_toggle')}
              >
                {showSelf ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
                {t('workspace.self')}
              </Toggle>
            ) : null}
          </div>

          <div
            ref={listRef}
            aria-label={t('workspace.drop_zone')}
            onDragOver={(event) => {
              if (!canChoose) return;
              event.preventDefault();
              setOverField(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOverField(false);
            }}
            onDrop={canChoose ? onFieldDrop : undefined}
            className={cn(
              'flex flex-col gap-3 rounded-2xl border bg-background p-3 transition-colors sm:p-4',
              // No metrics yet: the card is itself the drop target, drawn as one dashed area instead of a frame in a frame.
              !hasMetrics && 'border-dashed border-muted-foreground/35 bg-surface-hover/50',
              overField && 'border-primary bg-primary-subtle',
            )}
          >
            {overField ? <p className="text-center text-sm font-medium text-primary-hover">{t('workspace.drop_hint')}</p> : null}
            <div className={cn('grid gap-x-4', showSelf ? 'md:grid-cols-2' : 'grid-cols-1')}>
              {hasMetrics ? (
                <>
                  <div className="flex items-end justify-between gap-3 px-3 pb-1 text-xs font-medium text-muted-foreground">
                    {/* The name only tells the two columns apart; alone the page title already says whose it is. */}
                    <span className="min-w-0 truncate">{showSelf ? review.employee.displayName : null}</span>
                    <span className="flex gap-3">
                      <span className={POTENTIAL}>{t('workspace.potential')}</span>
                      <span className={SCORE}>{t('workspace.score')}</span>
                    </span>
                  </div>
                  {showSelf ? <p className="flex items-end px-3 pb-1 text-xs font-medium text-muted-foreground">{t('workspace.self')}</p> : null}

                  <div className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm font-semibold">
                    <span>{t('workspace.total')}</span>
                    <span className="flex gap-3">
                      <span className={POTENTIAL}>{percentLabel(potentialOf(items), i18n.language)}</span>
                      <span className={SCORE} data-testid="total-score">
                        {preview === undefined ? '—' : formatPercent(preview, i18n.language)}
                      </span>
                    </span>
                  </div>
                  {showSelf ? (
                    <div className="flex items-center justify-end px-3 py-1.5 text-sm font-semibold tabular-nums">
                      {(() => {
                        const own = selfContributionOf(items);
                        return own === undefined ? '—' : formatPercent(own, i18n.language);
                      })()}
                    </div>
                  ) : null}
                </>
              ) : canChoose ? (
                <StateMessage
                  className="py-6 md:col-span-2"
                  icon={<ListPlus />}
                  title={t('empty.title')}
                  description={planEmpty ? t('empty.description_no_plan') : t('empty.description')}
                  action={
                    planEmpty ? (
                      <Can action="period.create">
                        <Button asChild size="sm" variant="outline">
                          <Link to="/admin/quarters">{t('empty.open_plan')}</Link>
                        </Button>
                      </Can>
                    ) : undefined
                  }
                />
              ) : (
                <StateMessage
                  className="py-6 md:col-span-2"
                  icon={<ListX />}
                  title={t('empty_locked.title')}
                  description={t('empty_locked.description')}
                />
              )}

              {metrics.map((metric) => {
                const open = !collapsed.has(metric.id);
                const own = selfContributionOf(metric.items);
                const gives = contributionOf(metric.items, draft);
                return (
                  <MetricSection
                    key={metric.id}
                    metric={metric}
                    open={open}
                    showSelf={showSelf}
                    removable={canChoose && editable}
                    onAddPosition={editable && metric.container ? () => addPosition(metric.container!.criterionId) : undefined}
                    potential={percentLabel(potentialOf(metric.items), i18n.language)}
                    gives={gives === undefined ? '—' : formatPercent(gives, i18n.language)}
                    selfGives={own === undefined ? '—' : formatPercent(own, i18n.language)}
                    onToggle={() => toggleCollapsed(metric.id)}
                    onRemove={() => removeMetric(metric.id)}
                  >
                    {metric.items.map((item, index) => {
                      const position = draft.positions.find((p) => p.id === item.id);
                      const taken = new Set(metric.items.flatMap((other) => (other.projectId && other.id !== item.id ? [other.projectId] : [])));
                      return (
                      <ItemRow
                        key={item.id}
                        item={item}
                        divided={index < metric.items.length - 1}
                        position={editable ? position : undefined}
                        source={metric.container?.source ?? 'free'}
                        projects={projects.data ?? []}
                        takenProjectIds={taken}
                        onPosition={(patch) => changePosition(item.id, patch)}
                        onRemovePosition={() => removePosition(item.id)}
                        text={draft.scores[item.id] ?? ''}
                        editable={editable}
                        showSelf={showSelf}
                        language={i18n.language}
                        onChange={(value) => setDraft((d) => ({ ...d, scores: { ...d.scores, [item.id]: value } }))}
                        onKeyDown={onScoreKey}
                      />
                      );
                    })}
                  </MetricSection>
                );
              })}
            </div>
          </div>

          {showSelf && review.selfComment ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-base font-semibold">{t('comment.self')}</h2>
              <p className="rounded-lg bg-surface-hover p-3 text-sm break-words whitespace-pre-wrap">{review.selfComment}</p>
            </section>
          ) : null}

          {/* The label and its hint share one line; the field starts two lines tall and grows with the text. */}
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <Label htmlFor="manager-comment" className="text-base font-semibold">
                {t('comment.manager')}
              </Label>
              {editable ? (
                <p id="manager-comment-hint" className="text-xs text-muted-foreground">
                  {t('comment.manager_hint')}
                </p>
              ) : null}
            </div>
            <Textarea
              id="manager-comment"
              maxLength={MAX_COMMENT}
              rows={2}
              className="min-h-16"
              aria-describedby={editable ? 'manager-comment-hint' : undefined}
              value={draft.comment}
              disabled={!editable}
              onChange={(event) => setDraft((d) => ({ ...d, comment: event.target.value }))}
            />
            {draft.comment.length >= COMMENT_COUNTER_FROM ? (
              <p className="text-right text-xs text-muted-foreground tabular-nums">
                {t('comment.counter', { used: draft.comment.length, max: MAX_COMMENT })}
              </p>
            ) : null}
          </section>

          {/* Sending back wipes the manager's scores, so it lives apart from save / finish, not next to them. */}
          {editable && review.status !== 'draft' ? (
            <Can action="review.score">
              <ReturnReviewButton
                className="self-start"
                reviewId={review.id}
                version={review.version}
                onReturned={(updated) => {
                  setConflict(false);
                  setDraft(draftOf(updated));
                }}
                onConflict={onConflict}
              />
            </Can>
          ) : null}
        </div>

        {showPool ? <MetricPool review={review} assigned={assigned} canChoose={canChoose && editable} busy={busy} onAdd={addMetric} /> : null}
      </div>

      {/* Pinned to the bottom edge of the content column: the figure and the actions stay in reach however long the page is. */}
      <BottomBar>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border bg-background px-4 py-3 max-sm:px-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm text-muted-foreground">{t('summary.bonus')}</span>
              <span className="text-xl font-semibold tabular-nums" data-testid="bonus-percent">
                {preview === undefined ? (
                  <>
                    <span aria-hidden className="text-muted-foreground">
                      —
                    </span>
                    <span className="sr-only">{t('summary.none')}</span>
                  </>
                ) : (
                  formatPercent(preview, i18n.language)
                )}
              </span>
              {preliminary ? <span className="text-xs text-muted-foreground">{t('summary.preliminary')}</span> : null}
            </p>
            <p id="finish-reason" className={cn('text-xs tabular-nums', reasonText ? 'font-medium text-destructive' : 'text-muted-foreground')}>
              {reasonText ??
                // «Scored 0 of 0» says nothing: with no metrics the line says why there is nothing to score.
                (items.length === 0 ? (
                  t('summary.no_metrics')
                ) : (
                  <>
                    <span>{t('summary.progress', { done: filled, total: items.length })}</span>
                    {editable && missing > 0 ? <span> · {t('summary.remaining', { missing })}</span> : null}
                    {editable && dirty ? <span> · {t('summary.unsaved')}</span> : null}
                  </>
                ))}
            </p>
          </div>

          {editable ? (
            <Can action="review.score">
              <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:shrink-0 sm:justify-end">
                <Button className="max-sm:flex-1 max-sm:px-2.5" variant="outline" disabled={!dirty || invalid || incomplete || busy} onClick={() => void onSave()}>
                  {review.status === 'reviewed' ? t('actions.save') : t('actions.save_draft')}
                </Button>
                {review.status !== 'reviewed' ? (
                  <Button
                    className="max-sm:flex-1 max-sm:px-2.5"
                    disabled={items.length === 0 || missing > 0 || invalid || incomplete || busy}
                    aria-describedby={items.length === 0 || missing > 0 || invalid || incomplete ? 'finish-reason' : undefined}
                    onClick={() => void onFinish()}
                  >
                    {t('actions.finish')}
                  </Button>
                ) : null}
              </div>
            </Can>
          ) : null}
        </div>
      </BottomBar>

      <ConfirmDialog
        open={pendingSet !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSet(null);
        }}
        title={t('metrics_confirm.title')}
        description={
          pendingSet && pendingSet.affected.items > 0
            ? t('metrics_confirm.description_items', { items: pendingSet.affected.items })
            : t('metrics_confirm.description_status')
        }
        confirm={t('metrics_confirm.confirm')}
        cancel={t('metrics_confirm.cancel')}
        busy={choosing}
        onConfirm={() => pendingSet && void applyMetrics(pendingSet.ids, true)}
      />
    </div>
  );
}

const percentLabel = (value: number, language: string) => `${formatNumber(value, language)}%`;

interface SectionProps {
  metric: ReviewMetric;
  open: boolean;
  showSelf: boolean;
  removable: boolean;
  /** The metric has a container for criteria (its type is set): the manager may add a position to it. */
  onAddPosition: (() => void) | undefined;
  potential: string;
  gives: string;
  selfGives: string;
  onToggle: () => void;
  onRemove: () => void;
  children: ReactNode;
}

/**
 * One metric of the assessment: its header (collapse, remove, potential, score) and the rows of its criteria. The
 * cells are direct children of the sheet's grid, so a criterion of the assessment and the employee's own score of it
 * stand in one row. A fragment: the grid belongs to the caller.
 */
function MetricSection({ metric, open, showSelf, removable, onAddPosition, potential, gives, selfGives, onToggle, onRemove, children }: SectionProps) {
  const { t } = useTranslation('employeeReview');
  return (
    <>
      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-surface-hover px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            aria-expanded={open}
            aria-label={t(open ? 'workspace.collapse' : 'workspace.expand', { title: metric.title })}
            onClick={onToggle}
          >
            {open ? <ChevronDown aria-hidden className="size-4" /> : <ChevronRight aria-hidden className="size-4" />}
          </Button>
          <h3 id={`metric-${metric.id}`} className="min-w-0 text-sm font-semibold break-words">
            {metric.title}
          </h3>
          {onAddPosition ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              aria-label={t('position.add', { title: metric.title })}
              onClick={onAddPosition}
            >
              <Plus aria-hidden className="size-4" />
            </Button>
          ) : null}
          {removable ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              aria-label={t('workspace.remove', { title: metric.title })}
              onClick={onRemove}
            >
              <X aria-hidden className="size-4" />
            </Button>
          ) : null}
        </div>
        <span className="flex gap-3 text-sm font-semibold">
          <span className={POTENTIAL}>{potential}</span>
          <span className={SCORE}>{gives}</span>
        </span>
      </div>
      {showSelf ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-surface-hover px-3 py-2 text-sm">
          <span className="text-muted-foreground">{t('workspace.self_total')}</span>
          <span className="font-semibold tabular-nums">{selfGives}</span>
        </div>
      ) : null}
      {open ? children : null}
    </>
  );
}

interface RowProps {
  item: ReviewItem;
  /** A hairline under the row, except under the last one of a metric: the metric's own header closes the group. */
  divided: boolean;
  text: string;
  editable: boolean;
  showSelf: boolean;
  language: string;
  /** Set for the manager's own position in the draft: its fields are editable in the row. */
  position: PositionDraft | undefined;
  source: 'free' | 'projects';
  projects: ReadonlyArray<{ id: string; name: string }>;
  takenProjectIds: ReadonlySet<string>;
  onPosition: (patch: Partial<Omit<PositionDraft, 'id' | 'criterionId'>>) => void;
  onRemovePosition: () => void;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/**
 * One criterion (or position of a manual one): its title, the potential (the weight) and the manager's score field;
 * with the self-assessment on, the employee's own score in a cell beside it. Item titles, project names and criteria
 * are the manager's own content, never run through t() (FE-INV-7).
 */
function ItemRow({ item, divided, text, editable, showSelf, language, position, source, projects, takenProjectIds, onPosition, onRemovePosition, onChange, onKeyDown }: RowProps) {
  const { t } = useTranslation('employeeReview');
  const parsed = parseScore(text);
  const invalid = parsed.kind === 'invalid';
  const label = t('score.label', { title: item.title });
  const errorId = `score-error-${item.id}`;
  // Both cells of a row (the assessment and the self-assessment beside it) carry the hairline, so it runs unbroken.
  const cell = cn('px-3 py-2', divided && 'border-b');
  return (
    <>
      <div className={cn(cell, 'flex items-center justify-between gap-3')}>
        {position ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {source === 'projects' ? (
              <NativeSelect
                aria-label={t('position.project')}
                value={position.projectId ?? ''}
                onChange={(event) => onPosition({ projectId: event.target.value || null })}
              >
                <option value="">{t('position.project_placeholder')}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id} disabled={takenProjectIds.has(project.id) && project.id !== position.projectId}>
                    {project.name}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <Input
                aria-label={t('position.title')}
                placeholder={t('position.title')}
                maxLength={200}
                value={position.title}
                onChange={(event) => onPosition({ title: event.target.value })}
              />
            )}
            <WeightSelect
              label={t('position.weight')}
              value={position.weightId ?? ''}
              onChange={(weightId, weight) => onPosition({ weightId: weightId || null, weight: weight ? weight.percent : null })}
            />
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium break-words">{item.title}</p>
            {item.kind === 'manual' ? (
              <p className="text-xs text-muted-foreground">
                {item.criterionTitle}
                {item.addedBy === 'employee' ? ` · ${t('position.by_employee')}` : ''}
              </p>
            ) : null}
          </div>
        )}
        <div className="flex items-center gap-3">
          {position && editable ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              aria-label={t('position.remove', { name: item.title || t('position.unnamed') })}
              onClick={onRemovePosition}
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          ) : null}
          <span className={cn(POTENTIAL, 'text-sm text-muted-foreground')}>
            <span className="sr-only">{t('score.weight_head')}: </span>
            {t('score.weight', { weight: formatNumber(item.weight, language) })}
          </span>
          <div className="flex w-20 shrink-0 flex-col gap-1">
            <Input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={label}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={invalid ? errorId : undefined}
              data-score-input
              className="text-right tabular-nums"
              value={text}
              disabled={!editable}
              placeholder="0–100"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={onKeyDown}
            />
            {invalid ? (
              <p id={errorId} role="alert" className="text-right text-xs text-destructive">
                {t('score.invalid')}
              </p>
            ) : null}
          </div>
        </div>
      </div>
      {showSelf ? (
        <div className={cn(cell, 'flex items-center justify-end text-sm tabular-nums')}>
          <span className="mr-auto text-xs text-muted-foreground">{t('score.self')}</span>
          {item.selfScore === null ? (
            <>
              <span aria-hidden>—</span>
              <span className="sr-only">{t('score.none')}</span>
            </>
          ) : (
            formatNumber(item.selfScore, language)
          )}
        </div>
      ) : null}
    </>
  );
}
