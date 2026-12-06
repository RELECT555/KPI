// Client-side constants and PUBLIC_* env access. This is the ONLY place that
// reads `import.meta.env` — everywhere else imports from here, so the set of
// build-time inputs is greppable in one file.
export const API_BASE_URL = import.meta.env.PUBLIC_API_BASE_URL ?? '/api';

/**
 * The dev mock answers `/api/*` from fixtures instead of the api. Only in a dev
 * build and only on request (`npm run dev:mock`): `import.meta.env.DEV` is
 * `false` in a production build, so the mock never ships.
 */
export const API_MOCK = import.meta.env.DEV && import.meta.env.PUBLIC_API_MOCK === '1';
