import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Lock, RotateCcw } from 'lucide-react';
import { useReviewsGetQuery, type ManagerReview, type ReviewItem } from '@/entities/manager-review';
import { Can } from '@/entities/permission';
import { useFinishReview } from '@/features/finish-review';
import { ReturnReviewButton } from '@/features/return-review';
import { useScoreEmployee } from '@/features/score-employee';
import { formatNumber, formatPercent } from '@/shared/lib/format';
import { isNotFoundError } from '@/shared/lib/not-found';
import { cn } from '@/shared/lib';
import { Banner, Button, Input, Label, Skeleton, StateMessage, Textarea, VersionConflictBanner } from '@/shared/ui';
import {
  draftOf,
  filledCount,
  hasInvalid,
  isDirty,
  itemsOf,
  parseScore,
  previewPercent,
  toPatch,
  type Draft,
} from '../lib/draft';

const MAX_COMMENT = 2000;
/** The counter of the comment appears only when the limit is near: `maxLength` otherwise cuts a paste silently. */
const COMMENT_COUNTER_FROM = 1800;

/** One grid for the column captions and every row: a caption stands exactly over its values. */
const COLUMNS = 'md:grid-cols-[minmax(0,1fr)_6rem_7rem_4rem]';

/**
 * The manager's side of one review: the employee's self-assessment next to the manager's scores (0–100, zero is a
 * filled score), a live «Расчёт премии» from `@kpi/scoring` marked as preliminary (FE-INV-6), save / finish / return.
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
  const listRef = useRef<HTMLDivElement>(null);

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

  const items = itemsOf(review);
  const readOnly = review.periodStatus === 'published';
  const waiting = !readOnly && review.scoringLocked === 'self_not_submitted';
  const returned = review.status === 'draft' && Boolean(review.returnComment);
  const editable = !readOnly && !waiting;
  const dirty = isDirty(review, draft);
  const filled = filledCount(review, draft);
  const invalid = hasInvalid(review, draft);
  const missing = items.length - filled;
  const busy = saving || finishing;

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
  const reasonText = invalid ? t('summary.invalid') : null;

  return (
    <div className="flex flex-col gap-6">
      {readOnly ? (
        <Banner icon={<Lock />} title={t('banner.published_title')}>
          {t('banner.published_text')}
        </Banner>
      ) : null}
      {waiting && !returned ? (
        <Banner icon={<Clock />} title={t('banner.waiting_title')}>
          {t('banner.waiting_text')}
        </Banner>
      ) : null}
      {returned ? (
        <Banner icon={<RotateCcw />} title={t('banner.returned_title')}>
          <p>
            {t('banner.returned_reason')}{' '}
            <span className="break-words whitespace-pre-wrap text-foreground">{review.returnComment}</span>
          </p>
          {waiting ? <p className="mt-1">{t('banner.returned_waiting')}</p> : null}
        </Banner>
      ) : null}
      {conflict ? <VersionConflictBanner busy={refreshing || busy} onKeepMine={() => void keepMine()} onTakeTheirs={acceptTheirs} /> : null}

      {items.length === 0 ? (
        <StateMessage title={t('empty.title')} description={t('empty.description')} />
      ) : (
        <div ref={listRef} className="flex flex-col gap-8">
          {review.metrics.map((metric) => (
            <section key={metric.id} aria-labelledby={`metric-${metric.id}`} className="flex flex-col gap-2">
              <div className={cn('grid items-end gap-3 md:pr-[calc(1rem+1px)]', COLUMNS)}>
                <h2 id={`metric-${metric.id}`} className="text-base font-semibold break-words">
                  {metric.title}
                </h2>
                <span aria-hidden className="hidden text-right text-xs font-medium text-muted-foreground md:block">
                  {t('score.self')}
                </span>
                <span aria-hidden className="hidden text-right text-xs font-medium text-muted-foreground md:block">
                  {t('score.manager')}
                </span>
                <span aria-hidden className="hidden text-right text-xs font-medium text-muted-foreground md:block">
                  {t('score.weight_head')}
                </span>
              </div>
              <ul className="divide-y rounded-xl border bg-background">
                {metric.items.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    text={draft.scores[item.id] ?? ''}
                    editable={editable}
                    language={i18n.language}
                    onChange={(value) => setDraft((d) => ({ ...d, scores: { ...d.scores, [item.id]: value } }))}
                    onKeyDown={onScoreKey}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {review.selfComment ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{t('comment.self')}</h2>
          <p className="rounded-lg bg-surface-hover p-3 text-sm break-words whitespace-pre-wrap">{review.selfComment}</p>
        </section>
      ) : null}

      <section className="flex flex-col gap-2">
        <Label htmlFor="manager-comment" className="text-base font-semibold">
          {t('comment.manager')}
        </Label>
        {editable ? (
          <p id="manager-comment-hint" className="text-sm text-muted-foreground">
            {t('comment.manager_hint')}
          </p>
        ) : null}
        <Textarea
          id="manager-comment"
          maxLength={MAX_COMMENT}
          className="min-h-24"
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

      <div className="sticky bottom-2 z-10 flex flex-col gap-3 rounded-2xl border bg-background p-3 shadow-float sm:bottom-4 sm:flex-row sm:items-center sm:justify-between sm:p-4">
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
            {reasonText ?? (
              <>
                <span>{t('summary.progress', { done: filled, total: items.length })}</span>
                {editable && missing > 0 ? <span> · {t('summary.remaining', { missing })}</span> : null}
                {editable && dirty ? <span> · {t('summary.unsaved')}</span> : null}
              </>
            )}
          </p>
        </div>

        {editable ? (
          <Can action="review.score">
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
              <Button className="max-sm:flex-1 max-sm:px-3" variant="outline" disabled={!dirty || invalid || busy} onClick={() => void onSave()}>
                {review.status === 'reviewed' ? t('actions.save') : t('actions.save_draft')}
              </Button>
              {review.status !== 'reviewed' ? (
                <Button
                  className="max-sm:flex-1 max-sm:px-3"
                  disabled={missing > 0 || invalid || busy}
                  aria-describedby={missing > 0 || invalid ? 'finish-reason' : undefined}
                  onClick={() => void onFinish()}
                >
                  {t('actions.finish')}
                </Button>
              ) : null}
            </div>
          </Can>
        ) : null}
      </div>
    </div>
  );
}

interface RowProps {
  item: ReviewItem;
  text: string;
  editable: boolean;
  language: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/**
 * One position. Wide screens: title | self-score | manager's score | weight, in the columns of the section's caption.
 * Phones: the title on top, then the self-score and the weight on the left and the field on the right, so a row stays
 * about 100px tall instead of a column of five lines.
 */
function ItemRow({ item, text, editable, language, onChange, onKeyDown }: RowProps) {
  const { t } = useTranslation('employeeReview');
  const parsed = parseScore(text);
  const invalid = parsed.kind === 'invalid';
  const label = t('score.label', { title: item.title });
  const errorId = `score-error-${item.id}`;
  // Item titles, project names and criteria are the manager's own content, never run through t() (FE-INV-7).
  return (
    <li className={cn('grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 p-4 md:items-center md:gap-y-0', COLUMNS)}>
      <div className="col-span-2 min-w-0 md:col-span-1">
        <p className="text-sm font-medium break-words">{item.title}</p>
        {item.kind === 'manual' ? (
          <p className="text-xs text-muted-foreground">
            {item.criterionTitle}
            {item.size ? ` · ${t('score.size', { size: item.size })}` : ''}
          </p>
        ) : null}
      </div>
      <p className="mt-1 text-sm tabular-nums md:mt-0 md:text-right">
        <span className="text-muted-foreground md:sr-only">{t('score.self')}: </span>
        {item.selfScore === null ? (
          <>
            <span aria-hidden>—</span>
            <span className="sr-only">{t('score.none')}</span>
          </>
        ) : (
          formatNumber(item.selfScore, language)
        )}
      </p>
      <div className="col-start-2 row-start-2 row-end-4 flex flex-col gap-1 self-center md:col-start-auto md:row-start-auto md:row-end-auto md:self-auto">
        <span aria-hidden className="text-xs text-muted-foreground md:hidden">
          {t('score.manager')}
        </span>
        <Input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={label}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid ? errorId : undefined}
          data-score-input
          className="w-28 text-right tabular-nums"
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
      <p className="text-sm text-muted-foreground tabular-nums md:text-right">
        <span className="md:sr-only">{t('score.weight_head')}: </span>
        {t('score.weight', { weight: formatNumber(item.weight, language) })}
      </p>
    </li>
  );
}
