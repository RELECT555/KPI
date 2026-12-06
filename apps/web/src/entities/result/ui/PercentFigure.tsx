import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { formatPercent } from '../lib/format';

/** Крупный процент премии: табличные цифры, формат локали. */
export function PercentFigure({ value, className }: { value: number; className?: string }) {
  const { i18n } = useTranslation();
  return <span className={cn('text-[2.5rem] leading-[3rem] font-semibold tabular-nums', className)}>{formatPercent(value, i18n.language)}</span>;
}
