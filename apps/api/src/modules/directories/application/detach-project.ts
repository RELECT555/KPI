import { ActionForbiddenError, type PermissionChecker, type Viewer } from '../../../platform/extensions/index.js';
import type { TxRunner } from '../../../platform/unit-of-work/index.js';
import type { DomainError } from '../../../shared/errors/index.js';
import type { ProjectId } from '../../../shared/ids/index.js';
import { asResult, err, type Result } from '../../../shared/result/index.js';
import type { ChangeRecorder } from '../../activity/ports/index.js';
import { ProjectInUseError, ProjectNotFoundError } from '../domain/errors.js';
import type { Project } from '../domain/project.js';
import { DIRECTORY_MANAGE } from './extensions/actions.js';
import type { ProjectRepository } from './ports.js';

export interface DetachProjectDeps {
  projects: ProjectRepository;
  checker: PermissionChecker;
  recorder: ChangeRecorder;
  runInTx: TxRunner;
}

// `projectsDetach` — `directory.manage`. A project a criterion still refers to stays:
// the foreign key says so (`project.in_use`), which also holds against a concurrent
// attach to a criterion. An administrator addresses the row by id alone; anyone
// else finds it only inside their own department (INV-1).
export function makeDetachProject(deps: DetachProjectDeps) {
  return async (viewer: Viewer, id: ProjectId): Promise<Result<void, DomainError>> => {
    if (!(await deps.checker.can(viewer, DIRECTORY_MANAGE))) return err(new ActionForbiddenError(DIRECTORY_MANAGE));

    return asResult(() =>
      deps.runInTx(async (tx) => {
        const projects = deps.projects.withTx(tx);
        const before = await locate(projects, viewer, id);
        if (!before) throw new ProjectNotFoundError();
        const outcome = await projects.delete(id);
        if (outcome.kind === 'missing') throw new ProjectNotFoundError();
        if (outcome.kind === 'in_use') throw new ProjectInUseError();
        await deps.recorder.recordInTx(tx, {
          departmentId: before.departmentId,
          recordType: 'project',
          recordId: id,
          recordVersion: null,
          actorId: viewer.id,
          origin: 'user',
          kind: 'deleted',
          delta: { name: [before.name, null] },
        });
      }),
    );
  };
}

async function locate(projects: ProjectRepository, viewer: Viewer, id: ProjectId): Promise<Project | null> {
  if (viewer.isAdmin) return projects.findAnyDepartment(id);
  return viewer.departmentId === null ? null : projects.findInDepartment(viewer.departmentId, id);
}
