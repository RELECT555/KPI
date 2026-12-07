import type { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
} from 'fastify-type-provider-zod';
import { config } from '../config/index.js';
import { databaseCheck, registerProbes, type ReadinessCheck } from './probes.js';
import { createServer } from './server.js';
// Side-effect import: registers the shared error envelope into the Zod global
// registry so it appears in the generated OpenAPI components.schemas.
import './error-response.schema.js';

export interface AppDeps {
  registerRoutes?: (app: FastifyInstance) => void;
  // Extra hard dependencies for the readiness probe, beyond the database.
  readiness?: readonly ReadinessCheck[];
}

// The REST app of role `http`. Routes are declared WITHOUT the `/api` prefix:
// the edge (dev: Rsbuild, prod: the ingress/gateway) strips it, the client calls with it.
export async function buildApp(deps: AppDeps = {}): Promise<FastifyInstance> {
  const app = createServer({ trustProxy: config.TRUST_PROXY });

  // Registered BEFORE routes/auth so a cross-origin preflight (OPTIONS, no
  // Authorization header) is answered without hitting per-route auth preHandlers.
  await app.register(cors, {
    origin: config.CORS_ORIGIN,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });

  // Swagger is a DEV-ONLY surface: it documents every route and is the source
  // `npm run codegen-api` reads (GET /docs/json). It must not be exposed in
  // production.
  if (config.NODE_ENV !== 'production') {
    await app.register(swagger, {
      openapi: {
        openapi: '3.1.0',
        info: { title: 'KPI API', version: '0.0.0' },
        security: [{ bearerAuth: [] }],
        components: {
          securitySchemes: {
            bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          },
        },
      },
      transform: jsonSchemaTransform,
      transformObject: jsonSchemaTransformObject,
    });

    await app.register(swaggerUi, {
      routePrefix: '/docs',
      uiConfig: { docExpansion: 'list', deepLinking: true },
    });
  }

  // The auth hook fills it per request (platform/auth/auth-hook.ts).
  app.decorateRequest('viewer', null);

  registerProbes(app, 'http', [databaseCheck, ...(deps.readiness ?? [])]);

  deps.registerRoutes?.(app);

  return app;
}
