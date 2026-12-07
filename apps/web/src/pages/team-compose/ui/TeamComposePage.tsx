import { useState } from 'react';
import { UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { TeamBoard } from '@/widgets/team-board';

/** `/team/compose`: the manager builds the team on a board. Thin: the heading, the button for the Azure list, the board. */
export function TeamComposePage() {
  const { t } = useTranslation('teamBoard');
  const [panelOpen, setPanelOpen] = useState(true);
  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-2xl flex-col gap-1">
          <h1 className="text-[28px] leading-[34px] font-semibold">{t('page.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('page.description')}</p>
          <p className="text-sm text-muted-foreground">{t('page.quarter_note')}</p>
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
