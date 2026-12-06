import type { ReactNode } from 'react';
import '@/shared/i18n/i18n';

export function I18nProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
