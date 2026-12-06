import { TriangleAlertIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner } from './banner';
import { Button } from './button';

interface Props {
  /** Apply what I typed on top of the newer version. */
  onKeepMine: () => void;
  /** Drop what I typed and show the newer version. */
  onTakeTheirs: () => void;
  busy?: boolean;
}

/**
 * Embedded, not a toast (docs/frontend/01-overview.md §5): the person's input stays
 * in the form, the data is already re-read, and they choose. No automatic retry.
 */
export function VersionConflictBanner({ onKeepMine, onTakeTheirs, busy }: Props) {
  const { t } = useTranslation('common');
  return (
    <Banner
      role="alert"
      tone="warning"
      icon={<TriangleAlertIcon />}
      title={t('conflict.title')}
      actions={
        <>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onTakeTheirs}>
            {t('conflict.take_theirs')}
          </Button>
          <Button type="button" size="sm" disabled={busy} onClick={onKeepMine}>
            {t('conflict.keep_mine')}
          </Button>
        </>
      }
    >
      {t('conflict.description')}
    </Banner>
  );
}
