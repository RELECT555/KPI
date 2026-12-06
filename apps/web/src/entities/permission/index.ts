// Own access model (docs/backend/05-access.md): the only source is `GET /access/me`.
export { permissionApi, useAccessMeQuery, type AccessMe } from './api';
export { can, canInLoader } from './lib/can';
export { useAccessMe, useCan } from './model/hooks';
export { Can } from './ui/Can';
