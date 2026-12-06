// Client-side constants and PUBLIC_* env access. This is the ONLY place that
// reads `import.meta.env` — everywhere else imports from here, so the set of
// build-time inputs is greppable in one file.
export const API_BASE_URL = import.meta.env.PUBLIC_API_BASE_URL ?? '/api';
