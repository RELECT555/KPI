import { format, parseISO } from 'date-fns';
import { enUS, ru } from 'date-fns/locale';

/** A calendar date (`2026-12-20`) in the interface language: "20 декабря 2026" / "December 20, 2026". */
export function formatDate(isoDate: string, language: string): string {
  return language.startsWith('ru')
    ? format(parseISO(isoDate), 'd MMMM yyyy', { locale: ru })
    : format(parseISO(isoDate), 'MMMM d, yyyy', { locale: enUS });
}
