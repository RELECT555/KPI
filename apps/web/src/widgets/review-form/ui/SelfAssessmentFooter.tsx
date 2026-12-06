import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatPercent } from '@/entities/result';

interface Props {
  /** Предпросмотр по самооценке; `undefined` — не по чему считать. */
  preview: number | undefined;
  /** Показывать ли замок «после публикации» (в опубликованном квартале итог — на другой странице). */
  managerLocked: boolean;
  /** Причина, по которой действие временно недоступно, словами рядом с кнопками. */
  reason: string | null;
  actions: React.ReactNode;
}

/**
 * Плавающая панель внизу: что допустимо показать сотруднику (итог по ЕГО самооценке, помечен
 * «предварительно»; премию из баллов руководителя считать нельзя, их у него нет) и действия.
 */
export function SelfAssessmentFooter({ preview, managerLocked, reason, actions }: Props) {
  const { t, i18n } = useTranslation('selfAssessment');
  return (
    <div className="sticky bottom-2 z-10 flex flex-col gap-2 rounded-2xl border bg-background p-3 sm:bottom-4 sm:gap-3 sm:p-4 shadow-float sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm">
          <span className="text-muted-foreground">{t('preview.title')}: </span>
          <span className="font-semibold tabular-nums">{preview === undefined ? t('preview.empty') : formatPercent(preview, i18n.language)}</span>
          <span className="text-muted-foreground"> · {t('preview.draft_mark')}</span>
        </p>
        {managerLocked ? (
          <p className="hidden items-start gap-1.5 text-xs text-muted-foreground sm:flex">
            <LockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {t('premium_locked')}
          </p>
        ) : (
          <p className="hidden text-xs text-muted-foreground sm:block">{t('preview.not_counted')}</p>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:items-end">
        {reason ? (
          <p role="status" className="text-xs text-muted-foreground sm:text-right">
            {reason}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </div>
  );
}
