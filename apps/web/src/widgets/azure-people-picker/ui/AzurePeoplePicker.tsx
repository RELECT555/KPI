import { useEffect, useState } from 'react';
import { UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { errorMessage, parseApiError } from '@/shared/lib';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Skeleton,
  StateMessage,
} from '@/shared/ui';
import { useAzurePeopleListQuery } from '@/entities/azure-person';
import { initialsOf } from '@/entities/team-member';
import { AddTeamMemberForm } from '@/features/add-team-member';
import { SyncAzurePeopleDialog } from '@/features/sync-azure-people';

const SEARCH_DELAY_MS = 300;
const PAGE_SIZE = 50;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Pick a person from the Azure DevOps list, then say who they are in the team. The search waits for
 * a pause in typing; an Azure that is not set up is a state of the window, not a toast.
 */
export function AzurePeoplePicker({ open, onOpenChange }: Props) {
  const { t } = useTranslation('teamAdmin');
  const { t: tErrors } = useTranslation('errors');
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [input]);

  function close(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setInput('');
      setQ('');
      setChosen(null);
    }
  }

  const query = useAzurePeopleListQuery({ q: q === '' ? undefined : q, limit: PAGE_SIZE }, { skip: !open });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{chosen ? t('picker.add_title', { name: chosen.name }) : t('picker.title')}</DialogTitle>
          <DialogDescription>{chosen ? t('picker.add_description') : t('picker.description')}</DialogDescription>
        </DialogHeader>
        {chosen ? (
          <AddTeamMemberForm azurePersonId={chosen.id} onAdded={() => close(false)} onCancel={() => setChosen(null)} />
        ) : (
          <div className="flex flex-col gap-3">
            <Command shouldFilter={false} className="rounded-lg border">
              <CommandInput value={input} onValueChange={setInput} placeholder={t('picker.search')} />
              <CommandList>
                {query.isLoading ? (
                  <div className="flex flex-col gap-2 p-3" aria-busy="true">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                  </div>
                ) : query.error ? (
                  parseApiError(query.error).code === 'azure.not_configured' ? (
                    <StateMessage
                      layout="row"
                      icon={<UsersRoundIcon aria-hidden />}
                      title={t('picker.not_configured_title')}
                      description={errorMessage(query.error, tErrors)}
                    />
                  ) : (
                    <StateMessage
                      layout="row"
                      role="alert"
                      title={t('picker.load_failed')}
                      description={errorMessage(query.error, tErrors)}
                      action={
                        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
                          {t('picker.retry')}
                        </Button>
                      }
                    />
                  )
                ) : (query.data?.items.length ?? 0) === 0 ? (
                  <StateMessage
                    layout="row"
                    icon={<UsersRoundIcon aria-hidden />}
                    title={q === '' ? t('picker.empty_title') : t('picker.nothing_found')}
                    description={q === '' ? t('picker.empty_description') : undefined}
                  />
                ) : (
                  <CommandGroup>
                    {query.data?.items.map((person) => (
                      <CommandItem
                        key={person.id}
                        value={person.id}
                        onSelect={() => setChosen({ id: person.id, name: person.name })}
                        className="gap-3"
                      >
                        <Avatar>
                          {person.avatar ? <AvatarImage src={person.avatar} alt="" /> : null}
                          <AvatarFallback>{initialsOf(person.name)}</AvatarFallback>
                        </Avatar>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-medium">{person.name}</span>
                          <span className="truncate text-xs text-muted-foreground">{person.email}</span>
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
            <div className="flex justify-end">
              <SyncAzurePeopleDialog />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
