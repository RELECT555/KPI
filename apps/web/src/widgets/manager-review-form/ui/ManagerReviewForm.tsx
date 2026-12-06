import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, Lock, TriangleAlert } from 'lucide-react';
import { useReviewsGetQuery, type ManagerReview, type ReviewItem } from '@/entities/manager-review';
import { Can } from '@/entities/permission';
import { useFinishReview } from '@/features/finish-review';
import { ReturnReviewButton } from '@/features/return-review';
import { useScoreEmployee } from '@/features/score-employee';
import { formatNumber, formatPercent } from '@/shared/lib/format';
import { isNotFoundError } from '@/shared/lib/not-found';
import { cn } from '@/shared/lib';
import { Button, Input, Skeleton, StateMessage, Textarea } from '@/shared/ui';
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
  const editable = !readOnly && !waiting;
  const dirty = isDirty(review, draft);
  const filled = filledCount(review, draft);
  const invalid = hasInvalid(review, draft);
  const missing = items.length - filled;
  const busy = saving || finishing;

  // Unsaved input → the preview of @kpi/scoring; saved → the server's own number (FE-INV-6).
  const preview = dirty ? previewPercent(review, draft) : (review.percent ?? undefined);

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

  // Enter in a score field goes to the next one (docs/frontend/01-overview.md §12).
  const onScoreKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const fields = [...(listRef.current?.querySelectorAll<HTMLInputElement>('input[data-score-input]') ?? [])];
    fields[fields.indexOf(event.currentTarget) + 1]?.focus();
  };

  const missingText = invalid ? t('summary.invalid') : missing > 0 ? t('summary.missing', { missing }) : null;

  return (
    <div className="flex flex-col gap-6">
      {readOnly ? (
        <Banner icon={<Lock aria-hidden />}>
          {t('banner.published')}
        </Banner>
      ) : null}
      {waiting ? (
        <Banner icon={<Info aria-hidden />}>
          {t('banner.waiting')}
        </Banner>
      ) : null}
      {review.status === 'draft' && review.returnComment ? (
        <Banner icon={<Info aria-hidden />}>
          <span className="font-medium">{t('banner.returned')}</span> {review.returnComment}
        </Banner>
      ) : null}
      {conflict ? (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
          <p className="flex items-start gap-2 font-medium text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t('conflict.title')}
          </p>
          <p>{t('conflict.description')}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={refreshing || busy} onClick={() => void keepMine()}>
              {t('conflict.keep_mine')}
            </Button>
            <Button size="sm" variant="outline" disabled={refreshing || busy} onClick={acceptTheirs}>
              {t('conflict.accept_theirs')}
            </Button>
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <StateMessage title={t('empty.title')} description={t('empty.description')} />
      ) : (
        <div ref={listRef} className="flex flex-col gap-8">
          {review.metrics.map((metric) => (
            <section key={metric.id} aria-labelledby={`metric-${metric.id}`} className="flex flex-col gap-2">
              <h2 id={`metric-${metric.id}`} className="text-base font-semibold">
                {metric.title}
              </h2>
              <div
                aria-hidden
                className="hidden gap-3 px-4 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[minmax(0,1fr)_7rem_8rem_5rem]"
              >
                <span />
                <span className="text-right">{t('score.self')}</span>
                <span className="text-right">{t('score.manager')}</span>
                <span className="text-right">{t('score.weight_head')}</span>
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
        <section className="flex flex-col gap-1">
          <h2 className="text-sm font-medium">{t('comment.self')}</h2>
          <p className="rounded-lg bg-surface-hover p-3 text-sm whitespace-pre-wrap">{review.selfComment}</p>
        </section>
      ) : null}

      <section className="flex flex-col gap-2">
        <label htmlFor="manager-comment" className="text-sm font-medium">
          {t('comment.manager')}
        </label>
        <Textarea
          id="manager-comment"
          rows={3}
          maxLength={MAX_COMMENT}
          value={draft.comment}
          disabled={!editable}
          onChange={(event) => setDraft((d) => ({ ...d, comment: event.target.value }))}
        />
      </section>

      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t bg-canvas/95 px-1 py-3 backdrop-blur">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p className="text-sm text-muted-foreground">
            {t('summary.progress', { done: filled, total: items.length })}
          </p>
          <p className="text-sm">
            <span className="text-muted-foreground">{t('summary.bonus')}</span>{' '}
            <span className="text-xl font-semibold tabular-nums" data-testid="bonus-percent">
              {preview === undefined ? '—' : formatPercent(preview, i18n.language)}
            </span>
            {dirty && preview !== undefined ? (
              <span className="ml-2 text-xs text-muted-foreground">{t('summary.preliminary')}</span>
            ) : null}
          </p>
          {editable && missingText ? (
            <p id="finish-reason" className={cn('text-sm', invalid ? 'text-destructive' : 'text-muted-foreground')}>
              {missingText}
            </p>
          ) : null}
        </div>

        {editable ? (
          <Can action="review.score">
            <div className="flex flex-wrap items-center gap-2">
              {review.status !== 'draft' ? (
                <ReturnReviewButton
                  reviewId={review.id}
                  version={review.version}
                  onReturned={(updated) => {
                    setConflict(false);
                    setDraft(draftOf(updated));
                  }}
                  onConflict={onConflict}
                />
              ) : null}
              <Button variant="outline" disabled={!dirty || invalid || busy} onClick={() => void onSave()}>
                {review.status === 'reviewed' ? t('actions.save') : t('actions.save_draft')}
              </Button>
              {review.status !== 'reviewed' ? (
                <Button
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

function Banner({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg bg-surface-hover p-3 text-sm [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0"
    >
      {icon}
      <p>{children}</p>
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

function ItemRow({ item, text, editable, language, onChange, onKeyDown }: RowProps) {
  const { t } = useTranslation('employeeReview');
  const parsed = parseScore(text);
  const invalid = parsed.kind === 'invalid';
  const label = t('score.label', { title: item.title });
  // Item titles, project names and criteria are the manager's own content, never run through t() (FE-INV-7).
  return (
    <li className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_7rem_8rem_5rem] md:items-center">
      <div className="min-w-0">
        <p className="text-sm font-medium break-words">{item.title}</p>
        {item.kind === 'manual' ? (
          <p className="text-xs text-muted-foreground">
            {item.criterionTitle}
            {item.size ? ` · ${t('score.size', { size: item.size })}` : ''}
          </p>
        ) : null}
      </div>
      <p className="text-sm tabular-nums md:text-right">
        <span className="text-muted-foreground md:hidden">{t('score.self')}: </span>
        <span aria-label={`${t('score.self')}: ${item.selfScore ?? t('score.none')}`}>
          {item.selfScore === null ? '—' : formatNumber(item.selfScore, language)}
        </span>
      </p>
      <div className="flex flex-col gap-1">
        <span aria-hidden className="text-xs text-muted-foreground md:hidden">
          {t('score.manager')}
        </span>
        <Input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={label}
          aria-invalid={invalid ? true : undefined}
          data-score-input
          className="tabular-nums md:text-right"
          value={text}
          disabled={!editable}
          placeholder="0–100"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums md:text-right">
        {t('score.weight', { weight: formatNumber(item.weight, language) })}
      </p>
    </li>
  );
}
