import { Hourglass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StateMessage } from '@/shared/ui';

/** Stands in for a screen whose page is not wired into the page registry yet. */
export function ComingSoonPage() {
  const { t } = useTranslation();
  return (
    <StateMessage
      className="py-24"
      icon={<Hourglass aria-hidden />}
      title={t('coming_soon.title')}
      description={t('coming_soon.description')}
    />
  );
}
