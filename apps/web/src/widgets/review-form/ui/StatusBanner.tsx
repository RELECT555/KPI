import { CircleCheckIcon, ClockIcon, LockIcon, RotateCcwIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { OwnReview } from '@/entities/review';
import { Banner, buttonVariants } from '@/shared/ui';

/**
 * Одно сообщение о том, почему форма такая, какая есть: возвращено (с причиной), отправлено, проверено,
 * квартал опубликован. Причина возврата — текст руководителя, выводится как текст (FE-INV-9).
 */
export function StatusBanner({ review }: { review: OwnReview }) {
  const { t } = useTranslation('selfAssessment');

  if (review.periodStatus === 'published') {
    return (
      <Banner
        icon={<LockIcon />}
        title={t('banner.published_title')}
        actions={
          <Link to={`/result?period=${review.periodId}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('banner.published_link')}
          </Link>
        }
      >
        {t('banner.published_text')}
      </Banner>
    );
  }
  if (review.status === 'draft' && review.returnReason) {
    return (
      <Banner role="alert" tone="warning" icon={<RotateCcwIcon />} title={t('banner.returned_title')}>
        {t('banner.returned_reason', { reason: review.returnReason })}
      </Banner>
    );
  }
  if (review.status === 'submitted') {
    return (
      <Banner icon={<ClockIcon />} title={t('banner.submitted_title')}>
        {t('banner.submitted_text')}
      </Banner>
    );
  }
  if (review.status === 'reviewed') {
    return (
      <Banner icon={<CircleCheckIcon />} title={t('banner.reviewed_title')}>
        {t('banner.reviewed_text')}
      </Banner>
    );
  }
  return null;
}
