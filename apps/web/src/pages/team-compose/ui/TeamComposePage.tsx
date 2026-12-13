import { useState } from 'react';
import { InfoIcon, UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/ui';
import { TeamBoard } from '@/widgets/team-board';

/** `/team/compose`: the manager builds the team on a board. Thin: the heading, the button for the Azure list, the board. */
export function TeamComposePage() {
  const { t } = useTranslation('teamBoard');
  const [panelOpen, setPanelOpen] = useState(true);
  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('page.title')}</h1>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" aria-label={t('page.help')} className="rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
                <InfoIcon className="size-4" aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-w-[calc(100vw-2rem)] space-y-2 text-sm">
              <p>{t('page.description')}</p>
              <p>{t('page.quarter_note')}</p>
            </PopoverContent>
          </Popover>
        </div>
        {panelOpen ? null : (
          <Button onClick={() => setPanelOpen(true)}>
            <UsersRoundIcon aria-hidden />
            {t('page.open_panel')}
          </Button>
        )}
      </header>
      <TeamBoard panelOpen={panelOpen} onClosePanel={() => setPanelOpen(false)} />
    </div>
  );
}
