import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { errorMessage, parseApiError } from '@/shared/lib';
import { Button, Label, NativeSelect, Skeleton } from '@/shared/ui';
import { useMe } from '@/entities/account';
import { useDepartmentsListQuery } from '@/entities/department';
import { useJobTitlesListQuery } from '@/entities/directory';
import { useTeamMemberAddMutation } from '@/entities/team-member';

interface Props {
  azurePersonId: string;
  onAdded: () => void;
  onCancel: () => void;
}

type Role = 'employee' | 'manager';

/**
 * A person of the Azure list becomes a member of the team: a job title, and — for an administrator who
 * belongs to no department — a role and a department. A manager's department is implied by the server.
 */
export function AddTeamMemberForm({ azurePersonId, onAdded, onCancel }: Props) {
  const { t } = useTranslation('teamAdmin');
  const { t: tErrors } = useTranslation('errors');
  const me = useMe();
  const chooses = me.data?.isAdmin === true && me.data.departmentId === null;
  const [role, setRole] = useState<Role>('employee');
  const [departmentId, setDepartmentId] = useState('');
  const [jobTitleId, setJobTitleId] = useState('');
  const [error, setError] = useState<{ message: string; field: 'role' | 'department' | null } | null>(null);
  const [add, { isLoading }] = useTeamMemberAddMutation();
  const departments = useDepartmentsListQuery(undefined, { skip: !chooses });
  // The titles are the department's: an administrator reads those of the chosen department.
  const titles = useJobTitlesListQuery(chooses ? { departmentId } : {}, { skip: me.data === undefined || (chooses && departmentId === '') });

  if (me.isLoading) return <Skeleton className="h-24 w-full" aria-busy="true" />;

  async function submit() {
    if (chooses && departmentId === '') {
      setError({ message: t('add.department_required'), field: 'department' });
      return;
    }
    setError(null);
    try {
      await add({
        'idempotency-key': newIdempotencyKey(),
        teamMemberAddBodyInput: {
          azurePersonId,
          role: chooses ? role : 'employee',
          ...(jobTitleId === '' ? {} : { jobTitleId }),
          ...(chooses ? { departmentId } : {}),
        },
      }).unwrap();
      toast.success(t('add.done'));
      onAdded();
    } catch (failure) {
      const { code } = parseApiError(failure);
      setError({ message: errorMessage(failure, tErrors), field: code === 'user.manager_exists' ? 'role' : null });
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {chooses ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-member-role">{t('add.role')}</Label>
            <NativeSelect
              id="add-member-role"
              value={role}
              aria-invalid={error?.field === 'role' ? true : undefined}
              aria-describedby={error?.field === 'role' ? 'add-member-error' : undefined}
              onChange={(event) => {
                setRole(event.target.value as Role);
                setError(null);
              }}
            >
              <option value="employee">{t('add.role_employee')}</option>
              <option value="manager">{t('add.role_manager')}</option>
            </NativeSelect>
            {error?.field === 'role' ? (
              <p id="add-member-error" role="alert" className="text-sm text-destructive">
                {error.message}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-member-department">{t('add.department')}</Label>
            <NativeSelect
              id="add-member-department"
              value={departmentId}
              aria-invalid={error?.field === 'department' ? true : undefined}
              onChange={(event) => {
                setDepartmentId(event.target.value);
                setJobTitleId('');
                setError(null);
              }}
            >
              <option value="">{t('add.department_placeholder')}</option>
              {(departments.data ?? []).map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </NativeSelect>
            {error?.field === 'department' ? (
              <p role="alert" className="text-sm text-destructive">
                {error.message}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="add-member-title">{t('add.job_title')}</Label>
        <NativeSelect id="add-member-title" value={jobTitleId} onChange={(event) => setJobTitleId(event.target.value)}>
          <option value="">{t('add.job_title_none')}</option>
          {(titles.data ?? []).map((title) => (
            <option key={title.id} value={title.id}>
              {title.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      {error && error.field === null ? (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('add.back')}
        </Button>
        <Button type="submit" disabled={isLoading}>
          {t('add.submit')}
        </Button>
      </div>
    </form>
  );
}
