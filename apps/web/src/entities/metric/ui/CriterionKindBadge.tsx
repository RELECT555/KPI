import { useTranslation } from 'react-i18next';
import type { CriterionKind } from '../model/types';

/** What kind of criterion this is, in words (never colour alone). */
export function CriterionKindBadge({ kind }: { kind: CriterionKind }) {
  const { t } = useTranslation('metrics');
  return (
    <span className="inline-flex h-5 items-center rounded-sm bg-surface-hover px-1.5 text-xs font-medium text-muted-foreground">
      {t(`criterion.kind.${kind}`)}
    </span>
  );
}
