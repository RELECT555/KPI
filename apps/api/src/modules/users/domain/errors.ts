import { NotFoundError } from '../../../shared/errors/index.js';

export class UserNotFoundError extends NotFoundError {
  constructor() {
    super('User not found', {}, 'user.not_found');
  }
}
