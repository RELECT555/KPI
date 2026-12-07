import { useTranslation } from 'react-i18next';
import { Checkbox, Label } from '@/shared/ui';
import { cn } from '@/shared/lib';

interface Props {
  /** The employee adds the criteria himself. */
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
  /** Only while `checked`: the employee picks a project of the directory instead of typing a title. */
  projects: boolean;
  onProjectsChange: (on: boolean) => void;
  disabled?: boolean;
}

/**
 * «The employee adds the criteria himself» in the create form (an existing metric has a mode switch instead,
 * `features/employee-fills`). The whole card is the click target (the label stretches over it), the nested
 * source box sits above that layer so it stays clickable, and a chosen option takes the selection tint.
 */
export function EmployeeFillsOption({ checked, onCheckedChange, projects, onProjectsChange, disabled }: Props) {
  const { t } = useTranslation('metrics');
  return (
    <div
      className={cn(
        'relative flex flex-col gap-3 rounded-lg border p-4 transition-colors',
        checked ? 'border-primary bg-primary-subtle' : 'hover:border-muted-foreground/40',
      )}
    >
      <div className="flex items-start gap-3">
        <Checkbox
          id="employee-fills"
          className="mt-0.5"
          checked={checked}
          disabled={disabled}
          onCheckedChange={(on) => onCheckedChange(on === true)}
        />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor="employee-fills" className="cursor-pointer after:absolute after:inset-0 after:rounded-lg">
            {t('create.employee_fills')}
          </Label>
          <p className="text-sm text-muted-foreground">{t('create.employee_fills_hint')}</p>
        </div>
      </div>
      {checked ? (
        <div className="relative z-10 flex items-center gap-3 pl-7">
          <Checkbox
            id="employee-source-projects"
            checked={projects}
            disabled={disabled}
            onCheckedChange={(on) => onProjectsChange(on === true)}
          />
          <Label htmlFor="employee-source-projects" className="cursor-pointer text-sm font-normal">
            {t('create.source_projects')}
          </Label>
        </div>
      ) : null}
    </div>
  );
}
