import { ForbiddenError } from '../../shared/errors/index.js';

/**
 * `403 access.forbidden`: the resource is visible to the viewer but the action
 * is not. One class for every module, so the code and `meta.action` never drift.
 */
export class ActionForbiddenError extends ForbiddenError {
  constructor(action: string) {
    super('Action is not allowed', { action }, 'access.forbidden');
  }
}
