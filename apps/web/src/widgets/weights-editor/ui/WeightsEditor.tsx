import { useTranslation } from 'react-i18next';
import { Button, StateMessage } from '@/shared/ui';
import { DirectoryColumns, DirectoryPanel, DirectoryRowsSkeleton, useWeightsListQuery } from '@/entities/directory';
import { AddWeightForm, WeightRow } from '@/features/manage-weights';

/**
 * The weights of the department: list, add, edit in place, delete with confirmation. As many as the admin wants.
 * One panel: the rows, and at its foot the form that adds one, so an empty list points at the very place to start.
 */
export function WeightsEditor() {
  const { t } = useTranslation('directories');
  const query = useWeightsListQuery({});

  return (
    <DirectoryPanel>
      {query.isLoading ? (
        <DirectoryRowsSkeleton />
      ) : !query.data ? (
        <StateMessage
          layout="row"
          role="alert"
          className="px-4 py-3"
          title={t('weights.load_failed')}
          action={
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('retry')}
            </Button>
          }
        />
      ) : query.data.length === 0 ? (
        <StateMessage className="py-10" title={t('weights.empty_title')} description={t('weights.empty_description')} />
      ) : (
        <>
          <DirectoryColumns>
            <span className="flex-1">{t('weights.col_name')}</span>
            <span className="hidden w-48 shrink-0 sm:block">{t('weights.col_share')}</span>
            <span className="w-16 shrink-0 text-right">{t('weights.col_percent')}</span>
            {/* The room of the two icon buttons of a row. */}
            <span className="w-[5.5rem] shrink-0" />
          </DirectoryColumns>
          <ul className="flex flex-col divide-y" aria-label={t('weights.list_label')}>
            {query.data.map((weight) => (
              <WeightRow key={weight.id} weight={weight} />
            ))}
          </ul>
        </>
      )}
      <AddWeightForm />
    </DirectoryPanel>
  );
}
