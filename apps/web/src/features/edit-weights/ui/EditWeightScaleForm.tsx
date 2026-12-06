import { useState } from 'react';
import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Banner, Button, Input, Label, Skeleton, StateMessage, VersionConflictBanner } from '@/shared/ui';
import { isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can, useCan } from '@/entities/permission';
import { useSettingsLocked } from '@/entities/metric';
import {
  useWeightScaleGetQuery,
  useWeightScaleSetMutation,
  validateScale,
  type WeightScale,
} from '@/entities/directory';

type Draft = { s: string; m: string; l: string };
const SIZES = ['s', 'm', 'l'] as const;

const draftOf = (scale: WeightScale): Draft => ({ s: String(scale.s), m: String(scale.m), l: String(scale.l) });
// '' is Number('') === 0, which would pass as a number: an empty field is not a value.
const toNumber = (raw: string): number => (raw.trim() === '' ? Number.NaN : Number(raw));

function ScaleForm({ scale, reload, reloading }: { scale: WeightScale; reload: () => void; reloading: boolean }) {
  const { t } = useTranslation('directories');
  const notifyError = useErrorToast();
  const locked = useSettingsLocked();
  const canManage = useCan('directory.manage');
  const [set, { isLoading }] = useWeightScaleSetMutation();
  const [draft, setDraft] = useState<Draft>(() => draftOf(scale));
  const [conflict, setConflict] = useState(false);

  const values = { s: toNumber(draft.s), m: toNumber(draft.m), l: toNumber(draft.l) };
  const error = validateScale(values);
  const changed = SIZES.some((size) => draft[size] !== String(scale[size]));
  const readOnly = locked || !canManage;

  async function save() {
    if (error) return;
    setConflict(false);
    try {
      const saved = await set({ weightScaleSetBodyInput: { ...values, version: scale.version } }).unwrap();
      setDraft(draftOf(saved));
      toast.success(t('scale.saved'));
    } catch (e) {
      if (isVersionConflict(e)) {
        setConflict(true);
        reload();
      } else notifyError(e);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {locked ? (
        <Banner icon={<LockIcon />} title={t('scale.locked_title')}>
          {t('scale.locked_description')}
        </Banner>
      ) : null}
      {conflict ? (
        <VersionConflictBanner
          busy={reloading || isLoading}
          onKeepMine={() => void save()}
          onTakeTheirs={() => {
            setDraft(draftOf(scale));
            setConflict(false);
          }}
        />
      ) : null}

      <div className="flex flex-wrap gap-4">
        {SIZES.map((size) => (
          <div key={size} className="flex flex-col gap-1.5">
            <Label htmlFor={`scale-${size}`}>{t(`scale.size.${size}`)}</Label>
            <Input
              id={`scale-${size}`}
              inputMode="numeric"
              autoComplete="off"
              readOnly={readOnly}
              className="w-24 text-right tabular-nums"
              aria-invalid={error && changed ? true : undefined}
              aria-describedby="scale-error"
              value={draft[size]}
              onChange={(event) => setDraft({ ...draft, [size]: event.target.value })}
            />
          </div>
        ))}
      </div>

      <p id="scale-error" role={error && changed ? 'alert' : 'status'} className="text-sm text-muted-foreground">
        {error && changed ? <span className="text-destructive">{t(`scale.error.${error}`)}</span> : t('scale.hint')}
      </p>

      {readOnly ? null : (
        <Can action="directory.manage">
          <div>
            <Button type="submit" disabled={isLoading || !changed || error !== undefined}>
              {t('scale.save')}
            </Button>
          </div>
        </Can>
      )}
    </form>
  );
}

/** The S/M/L weight scale of the department: 1 <= S < M < L <= 100. Edits apply to NEW criteria only. */
export function EditWeightScaleForm() {
  const { t } = useTranslation('directories');
  const query = useWeightScaleGetQuery({});
  if (query.isLoading) return <Skeleton className="h-24 w-full max-w-md" />;
  if (!query.data) {
    return (
      <StateMessage
        layout="row"
        role="alert"
        title={t('scale.load_failed')}
        action={
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        }
      />
    );
  }
  return <ScaleForm scale={query.data} reload={() => void query.refetch()} reloading={query.isFetching} />;
}
