import { useState } from 'react';
import { CloudDownloadIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { errorMessage, parseApiError } from '@/shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
} from '@/shared/ui';
import { Can } from '@/entities/permission';
import { useAzurePeopleSyncMutation } from '@/entities/azure-person';
import { organizationNameOf } from '../lib/organization';

const MAX_PAT = 512;

/**
 * "Load from Azure": a small window with the organization NAME and the person's own PAT. Both go into
 * the one request. The token is dropped: it is cleared when the window closes, on success and on a refusal
 * alike, and is never kept in the store, in storage or in the URL.
 */
export function SyncAzurePeopleDialog() {
  const { t } = useTranslation('users');
  const { t: tErrors } = useTranslation('errors');
  const [sync, { isLoading, reset }] = useAzurePeopleSyncMutation();
  const [open, setOpen] = useState(false);
  const [organization, setOrganization] = useState('');
  const [pat, setPat] = useState('');
  const [error, setError] = useState<{ message: string; field: 'organization' | 'pat' | null } | null>(null);

  function close() {
    setOpen(false);
    setOrganization('');
    setPat('');
    setError(null);
    // The mutation result holds the request's `originalArgs`: forget them with the token.
    reset();
  }

  async function submit() {
    // The name, or an address pasted from the browser: the server gets the name either way.
    const name = organizationNameOf(organization);
    const token = pat.trim();
    if (name === null) {
      setError({ message: t('sync.organization_invalid'), field: 'organization' });
      return;
    }
    if (token === '' || token.length > MAX_PAT) {
      setError({ message: t('sync.pat_invalid', { max: MAX_PAT }), field: 'pat' });
      return;
    }
    setError(null);
    try {
      const { synced, avatars } = await sync({ azurePeopleSyncBodyInput: { organization: name, pat: token } }).unwrap();
      close();
      toast.success(t('sync.done', { count: synced }), { description: t('sync.avatars', { count: avatars }) });
    } catch (failure) {
      setPat('');
      reset();
      const { code } = parseApiError(failure);
      setError({
        message: errorMessage(failure, tErrors),
        field: code === 'azure.token_rejected' ? 'pat' : code === 'azure.organization_not_found' ? 'organization' : null,
      });
    }
  }

  return (
    <Can action="team.member.add">
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogTrigger asChild>
          <Button size="lg">
            <CloudDownloadIcon />
            {t('sync.action')}
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <DialogHeader>
              <DialogTitle>{t('sync.title')}</DialogTitle>
              <DialogDescription>{t('sync.description')}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="azure-organization">{t('sync.organization_label')}</Label>
              <Input
                id="azure-organization"
                name="azure-organization"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={organization}
                aria-invalid={error?.field === 'organization' ? true : undefined}
                aria-describedby={error?.field === 'organization' ? 'azure-error' : 'azure-organization-hint'}
                onChange={(event) => {
                  setOrganization(event.target.value);
                  setError(null);
                }}
              />
              <p id="azure-organization-hint" className="text-sm text-muted-foreground">
                {t('sync.organization_hint')}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="azure-pat">{t('sync.pat_label')}</Label>
              <Input
                id="azure-pat"
                name="azure-pat"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={pat}
                aria-invalid={error?.field === 'pat' ? true : undefined}
                aria-describedby={error?.field === 'pat' ? 'azure-error' : 'azure-pat-hint'}
                onChange={(event) => {
                  setPat(event.target.value);
                  setError(null);
                }}
              />
              <p id="azure-pat-hint" className="text-sm text-muted-foreground">
                {t('sync.pat_hint')}
              </p>
            </div>
            {error ? (
              <p id="azure-error" role="alert" className="text-sm text-destructive">
                {error.message}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>
                {t('sync.cancel')}
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? t('sync.loading') : t('sync.submit')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Can>
  );
}
