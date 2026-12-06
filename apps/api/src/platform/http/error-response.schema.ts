import { z } from 'zod';

// Shared HTTP error envelope. EVERY non-2xx response — domain errors, Zod
// request-validation failures, and unexpected 500s — is shaped like this, so the
// client has exactly one error parser rather than one per endpoint.
//
// `code`    the client's i18n key (dot-namespaced, e.g. "order.not_found")
// `message` an English dev/fallback string, never the localized user copy
// `meta`    interpolation values (e.g. { referenceCount: 5 }), `{}` when none
//
// Registering it in the Zod global registry puts it in the generated OpenAPI
// components.schemas, so a generated client gets the envelope as a named type.
export const errorResponseSchema = z
  .object({
    error: z
      .string()
      .describe(
        'DomainError kind, or "InternalError" / "Validation" for framework errors',
      ),
    code: z
      .string()
      .describe(
        'Stable machine code — client i18n key, e.g. "order.not_found"',
      ),
    message: z
      .string()
      .describe(
        'English dev/fallback message — do not render directly to end users',
      ),
    meta: z
      .record(z.string(), z.unknown())
      .describe('Interpolation values for the localized message'),
  })
  .register(z.globalRegistry, { id: 'ErrorResponse' });
