import { ClipboardXIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAccessMe, useCan, can } from '@/entities/permission';
import { useProjectsListQuery } from '@/entities/directory';
import {
  ReviewStatusBadge,
  useReviewsMineQuery,
  useSaveSelfAssessment,
  type OwnReview,
} from '@/entities/review';
import { SaveSelfAssessmentButton } from '@/features/save-self-assessment';
import { SubmitSelfAssessmentButton } from '@/features/submit-self-assessment';
import { errorMessage } from '@/shared/lib';
import { isNotFoundError } from '@/shared/lib/not-found';
import { Button, Label, StateMessage, Textarea, VersionConflictBanner } from '@/shared/ui';
import { countMissing, hasInvalidScore, inputFromDraft, previewSelfScore } from '../lib/draft';
import { useDraft } from '../model/useDraft';
import { FormSkeleton } from './FormSkeleton';
import { MetricSection } from './MetricSection';
import { SelfAssessmentFooter } from './SelfAssessmentFooter';
import { StatusBanner } from './StatusBanner';

/**
 * Форма самооценки сотрудника за квартал: загрузка, пусто, ошибка, «ещё не открыта», только чтение и
 * конфликт версий — все состояния экрана (docs/frontend/01-overview.md §11). Серверные данные живут в
 * кэше RTKQ; здесь только несохранённый ввод.
 */
export function SelfAssessmentForm({ periodId }: { periodId: string }) {
  const { t } = useTranslation('selfAssessment');
  const { t: tErrors } = useTranslation();
  const query = useReviewsMineQuery({ periodId });
  const access = useAccessMe();

  if (access.isSuccess && !can(access.data.actions, 'review.self.write')) {
    return <StateMessage icon={<ClipboardXIcon />} title={t('states.no_access_title')} description={t('states.no_access_text')} />;
  }
  if (query.isLoading) return <FormSkeleton />;
  if (isNotFoundError(query.error)) {
    return <StateMessage icon={<ClipboardXIcon />} title={t('states.not_open_title')} description={t('states.not_open_text')} />;
  }
  if (query.error || !query.data) {
    return (
      <StateMessage
        role="alert"
        icon={<ClipboardXIcon />}
        title={t('states.load_failed_title')}
        description={errorMessage(query.error, tErrors)}
        action={
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t('states.retry')}
          </Button>
        }
      />
    );
  }
  return <FormBody review={query.data} busy={query.isFetching} refetch={() => void query.refetch()} />;
}

interface BodyProps {
  review: OwnReview;
  /** Чтение в процессе: версия в форме может быть устаревшей, писать рано. */
  busy: boolean;
  refetch: () => void;
}

function FormBody({ review, busy, refetch }: BodyProps) {
  const { t } = useTranslation('selfAssessment');
  const canWrite = useCan('review.self.write');
  const projects = useProjectsListQuery();
  const form = useDraft(review);
  const [conflict, setConflict] = useState(false);

  const handlers = {
    onConflict: () => {
      setConflict(true);
      refetch();
    },
    onStale: refetch,
  };
  const { save: saveMine, isSaving } = useSaveSelfAssessment(review.id, review.periodId, handlers);

  const published = review.periodStatus === 'published';
  // Блокировка — по статусу и флагу квартала из ответа (FE-INV-8), а не по догадке.
  const editable = canWrite && review.status === 'draft' && !published;
  const input = inputFromDraft(form.draft);
  const invalid = hasInvalidScore(form.draft);
  const missing = countMissing(review, form.draft);
  const preview = previewSelfScore(review, form.draft);

  const keepMine = async () => {
    if (await saveMine(review.version, input)) setConflict(false);
  };
  const takeTheirs = () => {
    form.reset();
    setConflict(false);
  };

  const saveReason = conflict ? t('reason.conflict') : invalid ? t('reason.invalid_score') : null;
  const submitReason = saveReason ?? (missing > 0 ? t('reason.missing', { n: missing }) : null);

  if (review.metrics.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <StatusBanner review={review} />
        <StateMessage icon={<ClipboardXIcon />} title={t('states.empty_title')} description={t('states.empty_text')} />
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()} noValidate>
      <div className="flex flex-wrap items-center gap-3">
        <ReviewStatusBadge status={review.status} returned={review.returnReason !== null} />
        {form.dirty && editable ? <span className="text-xs text-muted-foreground">{t('unsaved')}</span> : null}
      </div>

      <StatusBanner review={review} />
      {conflict ? <VersionConflictBanner busy={busy || isSaving} onKeepMine={() => void keepMine()} onTakeTheirs={takeTheirs} /> : null}

      {review.metrics.map((metric) => (
        <MetricSection
          key={metric.id}
          metric={metric}
          draft={form.draft}
          readOnly={!editable}
          managerLocked={!published}
          projects={projects.data ?? []}
          onPatch={form.patchItem}
          onAdd={form.addItem}
          onRemove={form.removeItem}
        />
      ))}

      <section className="flex flex-col gap-2 rounded-xl border bg-background p-4 sm:p-6">
        <Label htmlFor="self-comment" className="text-base font-semibold">
          {t('fields.comment')}
        </Label>
        {editable ? (
          <Textarea
            id="self-comment"
            rows={3}
            maxLength={2000}
            placeholder={t('fields.comment_placeholder')}
            value={form.draft.comment}
            onChange={(event) => form.setComment(event.target.value)}
          />
        ) : (
          <p id="self-comment" className="text-sm whitespace-pre-wrap">
            {form.draft.comment || <span className="text-muted-foreground">{t('fields.empty')}</span>}
          </p>
        )}
      </section>

      <SelfAssessmentFooter
        preview={preview}
        managerLocked={!published}
        reason={editable ? submitReason : null}
        actions={
          editable ? (
            <>
              <SaveSelfAssessmentButton
                reviewId={review.id}
                periodId={review.periodId}
                version={review.version}
                input={input}
                disabled={!form.dirty || saveReason !== null || busy}
                {...handlers}
              />
              <SubmitSelfAssessmentButton
                reviewId={review.id}
                periodId={review.periodId}
                version={review.version}
                dirtyInput={form.dirty ? input : null}
                disabled={submitReason !== null || busy}
                {...handlers}
              />
            </>
          ) : null
        }
      />
    </form>
  );
}
