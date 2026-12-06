import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { formatPercent } from '../lib/format';

/** Крупный процент премии: Display 28/34 из визуальной системы, табличные цифры, формат локали. */
export function PercentFigure({ value, className }: { value: number; className?: string }) {
  const { i18n } = useTranslation();
  return <span className={cn('text-[28px] leading-[34px] font-semibold tabular-nums', className)}>{formatPercent(value, i18n.language)}</span>;
}
