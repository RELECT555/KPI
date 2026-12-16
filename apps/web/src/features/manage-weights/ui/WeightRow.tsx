import { useState } from 'react';
import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, ConfirmDialog, Input, VersionConflictBanner } from '@/shared/ui';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can, useCan } from '@/entities/permission';
import {
  DirectoryRow,
  PercentScale,
  parsePercent,
  useWeightsDeleteMutation,
  useWeightsListQuery,
  useWeightsUpdateMutation,
  type Weight,
} from '@/entities/directory';
import { MAX_WEIGHT_NAME } from './AddWeightForm';

/**
 * One weight of the dictionary: «name — percent», edited in place, deleted after a confirmation.
 * An edit changes only what is taken from now on: a position that already took the weight keeps its percent.
 * A weight some position uses cannot be deleted: the server answers `weight.in_use` and the person is told so.
 */
export function WeightRow({ weight }: { weight: Weight }) {
  const { t } = useTranslation('directories');
  const notifyError = useErrorToast();
  const canManage = useCan('directory.manage');
  const list = useWeightsListQuery({});
  const [update, updating] = useWeightsUpdateMutation();
  const [remove, removing] = useWeightsDeleteMutation();
  const [draft, setDraft] = useState<{ name: string; percent: string } | undefined>();
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);

  async function save() {
    if (!draft) return;
    const name = draft.name.trim();
    const parsed = parsePercent(draft.percent);
    if (name === '' || name.length > MAX_WEIGHT_NAME) return setError(t('weights.name_invalid', { max: MAX_WEIGHT_NAME }));
    if ('error' in parsed) return setError(t(`weights.error.${parsed.error}`));
    if (name === weight.name && parsed.value === weight.percent) return setDraft(undefined);
    setError(undefined);
    setConflict(false);
    try {
      await update({ id: weight.id, weightUpdateBodyInput: { name, percent: parsed.value, version: weight.version } }).unwrap();
      setDraft(undefined);
      toast.success(t('weights.saved'));
    } catch (e) {
      if (isVersionConflict(e)) {
        setConflict(true);
        void list.refetch();
      } else notifyError(e);
    }
  }

  async function confirmDelete() {
    try {
      await remove({ id: weight.id, version: weight.version }).unwrap();
      setConfirming(false);
      toast.success(t('weights.deleted'));
    } catch (e) {
      setConfirming(false);
      notifyError(e);
      void list.refetch();
    }
  }

  if (draft === undefined) {
    return (
      <DirectoryRow>
        <span className="min-w-0 flex-1 truncate font-medium">{weight.name}</span>
        <PercentScale percent={weight.percent} />
        <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{weight.percent}%</span>
        {canManage ? (
          <Button
            variant="ghost"
            size="icon"
            className="ml-2 size-10 text-muted-foreground"
            aria-label={t('weights.edit_label', { name: weight.name })}
            onClick={() => {
              setError(undefined);
              setConflict(false);
              setDraft({ name: weight.name, percent: String(weight.percent) });
            }}
          >
            <PencilIcon />
          </Button>
        ) : null}
        <Can action="directory.manage">
          <Button
            variant="ghost"
            size="icon"
            className="size-10 text-muted-foreground hover:text-destructive"
            aria-label={t('weights.delete_label', { name: weight.name })}
            onClick={() => setConfirming(true)}
          >
            <Trash2Icon />
          </Button>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={t('weights.delete_title', { name: weight.name })}
            description={t('weights.delete_description')}
            confirm={t('weights.delete_confirm')}
            cancel={t('weights.delete_cancel')}
            busy={removing.isLoading}
            onConfirm={() => void confirmDelete()}
          />
        </Can>
      </DirectoryRow>
    );
  }

  return (
    <DirectoryRow className="flex-col items-stretch gap-2 py-2">
      {conflict ? (
        <VersionConflictBanner
          busy={list.isFetching || updating.isLoading}
          onKeepMine={() => void save()}
          onTakeTheirs={() => {
            setDraft(undefined);
            setConflict(false);
          }}
        />
      ) : null}
      <form
        noValidate
        className="flex items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Input
          autoFocus
          autoComplete="off"
          className="h-10 flex-1"
          aria-label={t('weights.name_field', { name: weight.name })}
          aria-invalid={error ? true : undefined}
          value={draft.name}
          onChange={(event) => {
            setDraft({ ...draft, name: event.target.value });
            setError(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(undefined);
          }}
        />
        <Input
          inputMode="decimal"
          autoComplete="off"
          className="h-10 w-28 shrink-0 tabular-nums"
          aria-label={t('weights.percent_field', { name: weight.name })}
          aria-invalid={error ? true : undefined}
          value={draft.percent}
          onChange={(event) => {
            setDraft({ ...draft, percent: event.target.value });
            setError(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(undefined);
          }}
        />
        <Button type="submit" variant="ghost" size="icon" disabled={updating.isLoading} aria-label={t('weights.save')}>
          <CheckIcon />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t('weights.cancel')} onClick={() => setDraft(undefined)}>
          <XIcon />
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </DirectoryRow>
  );
}
