import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, FullScreenState } from '@/shared/ui';

/**
 * One screen for "no such page" and "not yours": the two are indistinguishable
 * on purpose (INV-1), and a guard never explains which it was.
 */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <FullScreenState
      kind="not-found"
      title={t('not_found.title')}
      description={t('not_found.description')}
      action={
        <Button asChild>
          <Link to="/">{t('not_found.action')}</Link>
        </Button>
      }
    />
  );
}
