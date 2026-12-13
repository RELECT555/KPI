import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Toggle } from '@/shared/ui';

const LANGUAGES = ['ru', 'en'] as const;

/**
 * Both languages side by side, the current one pressed: the old single button named the OTHER language, so
 * nobody could tell which one they were reading. Each name is written in its own language and carries `lang`.
 * Pressing the pressed one does nothing; the choice applies at once and is remembered by the detector.
 */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation('profile');
  const labelId = useId();
  const current = i18n.resolvedLanguage === 'en' ? 'en' : 'ru';

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted/50 p-2 sm:pl-4">
      <span id={labelId} className="text-sm text-muted-foreground">
        {t('language')}
      </span>
      <div role="group" aria-labelledby={labelId} className="flex gap-1">
        {LANGUAGES.map((language) => (
          <Toggle
            key={language}
            lang={language}
            variant="outline"
            size="sm"
            className="px-3 data-[state=on]:bg-background data-[state=on]:shadow-sm"
            pressed={current === language}
            onPressedChange={(pressed) => {
              if (pressed) void i18n.changeLanguage(language);
            }}
          >
            {t(`languages.${language}`)}
          </Toggle>
        ))}
      </div>
    </div>
  );
}
