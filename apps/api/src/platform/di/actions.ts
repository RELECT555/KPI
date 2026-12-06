// Every module's `ActionDeclaration`s, collected in one place: the registry in
// `access`, `access-manifest.json` and its freeze test all read this list. A
// module with actions adds one line here (docs/backend/05-access.md §3). Imported
// from the declaration files directly, not the module barrels, so the manifest
// script and its test need no database configuration.
import { departmentsActions } from '../../modules/departments/application/extensions/actions.js';
import { directoriesActions } from '../../modules/directories/application/extensions/actions.js';
import { invitesActions } from '../../modules/invites/application/extensions/actions.js';
import { metricsActions } from '../../modules/metrics/application/extensions/actions.js';
import { periodsActions } from '../../modules/periods/application/extensions/actions.js';
import { publicationsActions } from '../../modules/publications/application/extensions/actions.js';
import { reviewsActions } from '../../modules/reviews/application/extensions/actions.js';
import { usersActions } from '../../modules/users/application/extensions/actions.js';
import type { ActionDeclaration } from '../extensions/index.js';

export const actionDeclarations: readonly ActionDeclaration[] = [...departmentsActions, ...directoriesActions, ...periodsActions, ...metricsActions, ...reviewsActions, ...publicationsActions, ...usersActions, ...invitesActions];
