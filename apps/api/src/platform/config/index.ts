import { z } from 'zod';

// ONE Zod object for the entire environment, parsed once at import time.
//
// Three properties make this worth copying verbatim:
//  1. Fail-fast — an invalid value throws during module evaluation, so a
//     misconfigured process dies at boot with a readable list of problems
//     instead of 500ing at first request.
//  2. Single source — nothing anywhere else reads process.env. Every setting is
//     discoverable by reading this file, and `Config` is a real type.
//  3. Conditional requirements via superRefine — "required only when this
//     feature is enabled" is expressed once, here, instead of as scattered
//     non-null assertions at the use site.
//
// The only role is `http` (docs/decisions.md D-K2); auth providers return with
// their phase (docs/implementation-plan.md).

// Azure DevOps access (docs/superpowers/specs/2026-12-06-admin-invites-azure-design.md
// §5.4). The credentials live in the environment only. An empty value counts
// as unset, so a blank line in .env does not enable the integration.
const optionalString = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().min(1).optional(),
);

export type AzureConfig = {
  orgUrl: string;
  pat?: string;
  entra?: { tenantId: string; clientId: string; clientSecret: string };
};

const configSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    PORT: z.coerce.number().int().positive().default(8000),
    // All interfaces by default; scripts/dev.mjs sets loopback so a
    // developer's api is not reachable from their network.
    HOST: z.string().min(1).default('0.0.0.0'),
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),

    // Comma-separated list of allowed CORS origins. Empty/unset = no
    // cross-origin requests allowed. Behind the edge proxy the browser is
    // same-origin, so development needs none.
    CORS_ORIGIN: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      ),

    // Hard deadline for graceful shutdown: the process exits on its own terms,
    // having closed the pool, instead of being killed mid-drain.
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(25_000),

    // --- Sign-in (docs/backend/05-access.md, Q-K7) -------------
    // Comma-separated identity providers to construct. A provider not listed
    // here is never built and its secret is never read. Local only until Q-K7.
    AUTH_PROVIDERS: z
      .string()
      .default('local')
      .transform((v) =>
        v
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.enum(['local'])).min(1)),
    // Signs the app's own session JWT. Every replica must share it. Required
    // in production; development and tests fall back to a fixed local value.
    AUTH_JWT_SECRET: z.string().min(32).optional(),
    // Short on purpose: the token lives in localStorage (Q-K13).
    AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(8 * 3600),
    // Login attempts per window, per email and per client address.
    AUTH_LOGIN_MAX_PER_EMAIL: z.coerce.number().int().positive().default(10),
    AUTH_LOGIN_MAX_PER_IP: z.coerce.number().int().positive().default(50),
    AUTH_LOGIN_WINDOW_SECONDS: z.coerce.number().int().positive().default(15 * 60),
    // Public invitation routes (check, accept) per address, in the same window.
    AUTH_INVITE_MAX_PER_IP: z.coerce.number().int().positive().default(30),

    // --- Azure DevOps (optional) -------------------------------
    // Unset = the integration is off. With ORG_URL set, either PAT or the full
    // Entra app triple is required; the Entra app wins when both are present.
    AZURE_DEVOPS_ORG_URL: optionalString.pipe(z.url().optional()),
    AZURE_DEVOPS_PAT: optionalString,
    AZURE_DEVOPS_TENANT_ID: optionalString,
    AZURE_DEVOPS_CLIENT_ID: optionalString,
    AZURE_DEVOPS_CLIENT_SECRET: optionalString,
  })
  .superRefine((cfg, ctx) => {
    if (
      cfg.AZURE_DEVOPS_ORG_URL &&
      !cfg.AZURE_DEVOPS_PAT &&
      !(
        cfg.AZURE_DEVOPS_TENANT_ID &&
        cfg.AZURE_DEVOPS_CLIENT_ID &&
        cfg.AZURE_DEVOPS_CLIENT_SECRET
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['AZURE_DEVOPS_PAT'],
        message:
          'required with AZURE_DEVOPS_ORG_URL unless AZURE_DEVOPS_TENANT_ID, AZURE_DEVOPS_CLIENT_ID and AZURE_DEVOPS_CLIENT_SECRET are all set',
      });
    }
    if (cfg.NODE_ENV === 'production' && !cfg.AUTH_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_JWT_SECRET'],
        message: 'required when NODE_ENV is production',
      });
    }
  })
  .transform((cfg) => {
    const {
      AZURE_DEVOPS_ORG_URL: orgUrl,
      AZURE_DEVOPS_PAT: pat,
      AZURE_DEVOPS_TENANT_ID: tenantId,
      AZURE_DEVOPS_CLIENT_ID: clientId,
      AZURE_DEVOPS_CLIENT_SECRET: clientSecret,
      ...rest
    } = cfg;
    const azure: AzureConfig | null = orgUrl
      ? {
          orgUrl,
          ...(pat ? { pat } : {}),
          ...(tenantId && clientId && clientSecret
            ? { entra: { tenantId, clientId, clientSecret } }
            : {}),
        }
      : null;
    return {
      ...rest,
      // Never reached in production (superRefine above). Shared by every local
      // replica because it is a constant, so tokens verify across them.
      AUTH_JWT_SECRET:
        rest.AUTH_JWT_SECRET ??
        'kpi-development-only-session-secret-not-for-prod',
      AZURE: azure,
    };
  });

export type Config = z.infer<typeof configSchema>;

export function parseConfig(env: NodeJS.ProcessEnv): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid configuration:\n${issues}`);
  }
  return result.data;
}

export const config: Config = parseConfig(process.env);
