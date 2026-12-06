import { useEffect, useState } from 'react';
import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Sheet, SheetContent } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { useMetricsGetQuery, useSettingsLocked } from '@/entities/metric';
import { DeleteMetricButton } from '@/features/delete-metric';
import { CreateMetricForm } from '@/features/create-metric';
import { NEW_METRIC, SaveMetricForm } from '@/features/save-metric';
import { CriteriaList } from './CriteriaList';

interface Props {
  /** `'new'` or a metric id opens the panel; `undefined` closes it. The URL owns this (`?metric=`). */
  metricId: string | undefined;
  /** A new metric was created but one of its criteria did not save: open the metric to finish it. */
  onCreated: (metricId: string) => void;
  onClose: () => void;
}

function Heading({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery({ id: metricId }, { skip: metricId === NEW_METRIC });
  return (
    <h2 className="pr-10 text-xl font-semibold">
      {metricId === NEW_METRIC ? t('editor.new_title') : (query.data?.title ?? t('editor.title'))}
    </h2>
  );
}

/**
 * The editor of one metric: its fields, its criteria, delete. An overlay over the list, driven
 * by a search param (FE-INV-3), not a route: the list under it stays mounted.
 */
export function MetricEditor({ metricId, onCreated, onClose }: Props) {
  const { t } = useTranslation('metrics');
  const locked = useSettingsLocked();
  // Keep the last id while the panel slides out, so it does not go blank mid-animation.
  const [shown, setShown] = useState(metricId);
  useEffect(() => {
    if (metricId !== undefined) setShown(metricId);
  }, [metricId]);
  const id = metricId ?? shown;
  // A new metric is being written to the server: closing now would leave it half made, unseen.
  const [saving, setSaving] = useState(false);

  return (
    <Sheet open={metricId !== undefined} onOpenChange={(open) => !open && !saving && onClose()}>
      <SheetContent side="right" title={t('editor.title')} className="w-full max-w-full overflow-y-auto sm:w-[40rem] sm:max-w-[40rem]">
        {id === undefined ? null : (
          <div className="flex flex-col gap-6 p-6">
            <Heading metricId={id} />
            {locked ? (
              <Banner icon={<LockIcon />} title={t('board.locked_title')}>
                {t('board.locked_description')}
              </Banner>
            ) : null}
            {id === NEW_METRIC ? (
              <CreateMetricForm onDone={onClose} onPartial={onCreated} onCancel={onClose} onSavingChange={setSaving} />
            ) : (
              <>
                <SaveMetricForm metricId={id} />
                <CriteriaList metricId={id} />
                {locked ? null : (
                  <Can action="metric.manage">
                    <div className="flex justify-end border-t pt-4">
                      <DeleteMetricButton metricId={id} onDeleted={onClose} />
                    </div>
                  </Can>
                )}
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
