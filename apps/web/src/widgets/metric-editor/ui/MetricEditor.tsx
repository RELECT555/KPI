import { useEffect, useState } from 'react';
import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, ConfirmDialog, Sheet, SheetContent } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { useMetricsGetQuery, useSettingsLocked } from '@/entities/metric';
import { DeleteMetricButton } from '@/features/delete-metric';
import { CreateMetricForm } from '@/features/create-metric';
import { NEW_METRIC, SaveMetricForm } from '@/features/save-metric';
import { CriteriaSection } from './CriteriaSection';

interface Props {
  /** `'new'` or a metric id opens the panel; `undefined` closes it. The URL owns this (`?metric=`). */
  metricId: string | undefined;
  /** A new metric was created but one of its criteria did not save: open the metric to finish it. */
  onCreated: (metricId: string) => void;
  onClose: () => void;
}

function Heading({ metricId }: { metricId: string }) {
  const { t } = useTranslation('metrics');
  const query = useMetricsGetQuery(
    { id: metricId },
    { skip: metricId === NEW_METRIC },
  );
  return (
    <h2 className="truncate text-xl font-semibold">
      {metricId === NEW_METRIC
        ? t('editor.new_title')
        : (query.data?.title ?? t('editor.title'))}
    </h2>
  );
}

/**
 * The editor of one metric: its fields, its criteria, delete. An overlay over the list, driven
 * by a search param (FE-INV-3), not a route: the list under it stays mounted.
 *
 * Three bands: a header that stays put (which metric this is), a body that scrolls, and a footer that
 * stays put too. The forms put their Save / Create buttons into the footer, so the action never scrolls
 * away from a long form and never makes the fields jump when it appears.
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
  // Typed but not saved: closing asks first instead of throwing it away.
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  // The footer's slot for the forms' buttons: an element once mounted, `null` before that.
  const [actions, setActions] = useState<HTMLElement | null>(null);

  const requestClose = () => {
    if (saving) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  return (
    <Sheet
      open={metricId !== undefined}
      onOpenChange={(open) => !open && requestClose()}
    >
      <SheetContent
        side="right"
        title={t('editor.title')}
        className={
          // Making one is a short form, a narrow panel. Working on one has the fields and the criteria side by side: wide.
          id === undefined || id === NEW_METRIC
            ? 'w-full max-w-full sm:w-[40rem] sm:max-w-[40rem]'
            : 'w-full max-w-full sm:w-[48rem] sm:max-w-[calc(100vw-3rem)]'
        }
      >
        {id === undefined ? null : (
          <>
            <header className="shrink-0 border-b px-6 py-4 pr-16">
              <Heading metricId={id} />
            </header>

            {/* A container: the two columns below follow the panel's own width, not the window's. */}
            <div className="@container min-h-0 flex-1 overflow-y-auto">
              <div className="flex flex-col gap-8 px-6 py-6">
                {locked ? (
                  <Banner icon={<LockIcon />} title={t('board.locked_title')}>
                    {t('board.locked_description')}
                  </Banner>
                ) : null}
                {id === NEW_METRIC ? (
                  <CreateMetricForm
                    onDone={onClose}
                    onPartial={onCreated}
                    onCancel={requestClose}
                    onSavingChange={setSaving}
                    onDirtyChange={setDirty}
                    actionsTarget={actions}
                  />
                ) : (
                  <div className="flex flex-col gap-8">
                    <section
                      aria-labelledby="metric-general-heading"
                      className="flex flex-col gap-4"
                    >
                      <h3
                        id="metric-general-heading"
                        className="text-base font-semibold"
                      >
                        {t('editor.general')}
                      </h3>
                      <SaveMetricForm
                        metricId={id}
                        onDirtyChange={setDirty}
                        actionsTarget={actions}
                      />
                    </section>
                    <CriteriaSection metricId={id} />
                  </div>
                )}
              </div>
            </div>

            {/* Hidden while it holds no button (a published quarter, a read-only viewer): no empty bar. */}
            {/* On a narrow screen the buttons do not fit in one line: the main ones drop to their own line, none leaves the panel. */}
            <footer className="hidden shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t px-6 py-3 has-[button]:flex">
              {id !== NEW_METRIC && !locked ? (
                <Can action="metric.manage">
                  <DeleteMetricButton metricId={id} onDeleted={onClose} />
                </Can>
              ) : null}
              <div
                ref={setActions}
                className="flex min-w-0 flex-1 basis-48 flex-wrap items-center justify-end gap-2"
              />
            </footer>

            <ConfirmDialog
              open={asking}
              onOpenChange={setAsking}
              title={t('discard.title')}
              description={t('discard.description')}
              confirm={t('discard.confirm')}
              cancel={t('discard.cancel')}
              onConfirm={() => {
                setAsking(false);
                setDirty(false);
                onClose();
              }}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
