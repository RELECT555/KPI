import type { ActionDeclaration } from '../../../../platform/extensions/index.js';

// Actions the use-cases of this module CHECK (extension point `ActionDeclaration`).
// Create (a re-issue replaces the pending link), revoke, see the link again.
export const INVITE_MANAGE = 'invite.manage';

export const invitesActions: readonly ActionDeclaration[] = [
  {
    key: INVITE_MANAGE,
    name: { ru: 'Выпускать и отзывать ссылки-приглашения', en: 'Issue and revoke invitation links' },
  },
];
