import type { Clock, IdGenerator } from '../../../platform/clock/index.js';
import {
  ActionForbiddenError,
  scopeDepartment,
  type PermissionChecker,
  type Viewer,
} from '../../../platform/extensions/index.js';
import type { IdempotencyStore } from '../../../platform/idempotency/index.js';
import { runIdempotent, type IdempotencyInput } from '../../../platform/idempotency/run-idempotent.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import { brand, type DepartmentId, type ProjectId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import type { ReadDepartment } from '../../departments/ports/index.js';
import { DepartmentRequiredError, ProjectNotFoundError, UnknownDepartmentError } from '../domain/errors.js';
import type { Project } from '../domain/project.js';
import { projectColorFor } from '../domain/project-color.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { AzureProjectsRepository, ProjectRepository } from './ports.js';

export interface AttachProjectsDeps {
  projects: ProjectRepository;
  azureProjects: AzureProjectsRepository;
  departments: ReadDepartment;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  idempotency: IdempotencyStore;
  runInTx: TxRunner;
  clock: Clock;
  ids: IdGenerator;
}

const OPERATION = 'projectsAttach';

// `projectsAttach` — `directory.manage`, idempotent. A choice among the cached ACTIVE
// Azure projects; `departmentId` counts only for an administrator. Attaching what the
// department already has is not an error and creates nothing (by `external_id`).
export function makeAttachProjects(deps: AttachProjectsDeps) {
  return async (
    viewer: Viewer,
    input: { azureProjectIds: readonly string[]; departmentId?: DepartmentId },
    idem: IdempotencyInput,
  ): Promise<Result<Project[], DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));
    const departmentId = scopeDepartment(viewer, input.departmentId);
    if (departmentId === null) return err(new DepartmentRequiredError());
    const wanted = [...new Set(input.azureProjectIds)];

    return asResult(() =>
      deps.runInTx((tx) => {
        const projects = deps.projects.withTx(tx);
        return runIdempotent(
          deps.idempotency.withTx(tx),
          { userId: viewer.id, operation: OPERATION, ...idem },
          {
            replay: async (reference) => {
              const ids = (reference as { externalIds?: unknown } | null)?.externalIds;
              if (!Array.isArray(ids)) throw new ProjectNotFoundError();
              return projects.listByExternalIds(departmentId, ids.map(String));
            },
            effect: async () => {
              if (!(await deps.departments.find(departmentId))) throw new UnknownDepartmentError();
              const cached = await deps.azureProjects.withTx(tx).findActive(wanted);
              const byId = new Map(cached.map((c) => [c.id, c]));
              const chosen = wanted.map((id) => byId.get(id));
              if (chosen.some((c) => c === undefined)) throw new ProjectNotFoundError();
              const now = deps.clock.now();
              const created = await projects.insertMissing(
                cached.map((c) => ({
                  id: brand<ProjectId>(deps.ids.uuid()),
                  departmentId,
                  name: c.name,
                  color: projectColorFor(c.externalId),
                  externalId: c.externalId,
                  now,
                })),
              );
              for (const p of created) {
                await deps.recorder.recordInTx(tx, {
                  departmentId,
                  recordType: 'project',
                  recordId: p.id,
                  recordVersion: 1,
                  actorId: viewer.id,
                  origin: 'user',
                  kind: 'created',
                  delta: { name: [null, p.name], externalId: [null, p.externalId] },
                });
              }
              const externalIds = cached.map((c) => c.externalId);
              return { value: await projects.listByExternalIds(departmentId, externalIds), reference: { externalIds } };
            },
          },
        );
      }),
    );
  };
}
