import { useRef, useState } from 'react';
import { LockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Banner, Button, Input, Label, Skeleton, StateMessage, VersionConflictBanner } from '@/shared/ui';
import { arriveMotion, isVersionConflict, useErrorToast } from '@/shared/lib';
import { Can, useCan } from '@/entities/permission';
import { useSettingsLocked } from '@/entities/metric';
import {
  invalidSizes,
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
  const group = useRef<HTMLFieldSetElement>(null);

  const values = { s: toNumber(draft.s), m: toNumber(draft.m), l: toNumber(draft.l) };
  const error = validateScale(values);
  const faults = invalidSizes(values);
  const changed = SIZES.some((size) => draft[size] !== String(scale[size]));
  const readOnly = locked || !canManage;

  async function save() {
    if (error) return;
    setConflict(false);
    try {
      const saved = await set({ weightScaleSetBodyInput: { ...values, version: scale.version } }).unwrap();
      setDraft(draftOf(saved));
      // The save button leaves with the change it saved: move focus to the group it belongs to, so it is
      // not dropped onto the page. Not into a field: on a phone that would raise the keyboard again.
      group.current?.focus();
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

      {/* The legend says what the three numbers are (the weight of a position of each size), so the bare
          letters under it read as sizes. Three equal columns share the row at any width (a fixed w-24 each
          wrapped L on a phone). The numbers are the data of this screen: 16 px, 40 px high, under their label. */}
      <fieldset ref={group} tabIndex={-1} className="min-w-0 outline-none">
        <legend className="mb-3 text-sm font-medium">{t('scale.sizes_label')}</legend>
        <div className="grid grid-cols-3 gap-3">
          {SIZES.map((size) => {
            // Only the sizes that break the rule are marked; the rule itself stays on screen below.
            const wrong = changed && faults.includes(size);
            return (
              <div key={size} className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={`scale-${size}`}>{t(`scale.size.${size}`)}</Label>
                <Input
                  id={`scale-${size}`}
                  inputMode="numeric"
                  autoComplete="off"
                  readOnly={readOnly}
                  className="h-10 text-base tabular-nums md:text-base"
                  aria-invalid={wrong ? true : undefined}
                  aria-describedby={wrong ? 'scale-hint scale-error' : 'scale-hint'}
                  value={draft[size]}
                  onChange={(event) => setDraft({ ...draft, [size]: event.target.value })}
                />
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        {error && changed ? (
          <p id="scale-error" role="alert" className="text-sm text-destructive">
            {t(`scale.error.${error}`)}
          </p>
        ) : null}
        <p id="scale-hint" className="text-sm text-muted-foreground">
          {t('scale.hint')}
        </p>
      </div>

      {/* Nothing to save is not a disabled button: the action is absent until a value changes (FE-INV-5).
          With a change that breaks the rule it is present but off, and the reason is the message above it. */}
      {readOnly || !changed ? null : (
        <Can action="directory.manage">
          <div className={arriveMotion}>
            <Button type="submit" size="lg" disabled={isLoading || error !== undefined}>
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
