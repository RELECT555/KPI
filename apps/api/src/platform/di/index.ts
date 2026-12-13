import type { FastifyInstance } from 'fastify';
import { buildAccessModule, registerAccessRoutes } from '../../modules/access/access-module.js';
import { buildActivityModule } from '../../modules/activity/activity-module.js';
import {
  buildDepartmentsModule,
  DrizzleDepartmentRepository,
  registerDepartmentRoutes,
} from '../../modules/departments/departments-module.js';
import {
  buildDirectoriesModule,
  DrizzleAzureProjectsRepository,
  DrizzleJobTitleRepository,
  DrizzleProjectRepository,
  DrizzleWeightScaleRepository,
  makeAzureProjectsSource,
  registerAzureProjectRoutes,
  registerDirectoryRoutes,
} from '../../modules/directories/directories-module.js';
import {
  buildAssignedMetricsReader,
  buildMetricsModule,
  DrizzleCriterionRepository,
  DrizzleMetricRepository,
  registerMetricRoutes,
} from '../../modules/metrics/metrics-module.js';
import {
  buildCurrentPeriodReader,
  buildPeriodsModule,
  DrizzlePeriodRepository,
  registerPeriodRoutes,
} from '../../modules/periods/periods-module.js';
import {
  buildPublicationsModule,
  DrizzleSnapshotRepository,
  registerPublicationRoutes,
} from '../../modules/publications/publications-module.js';
import {
  buildJobTitleChangeListener,
  buildMetricChangeListener,
  buildPeriodPlanChangeListener,
  buildPeriodParticipantListener,
  buildReviewsModule,
  DrizzleReviewRepository,
  registerReviewRoutes,
} from '../../modules/reviews/reviews-module.js';
import {
  buildAuthIdentity,
  buildReadUserJobTitle,
  buildTeamModule,
  buildUserAccountsModule,
  buildUsersModule,
  DrizzleAccountRepository,
  DrizzleAzurePeopleRepository,
  DrizzleDepartmentEmployees,
  DrizzleEmployeeProfiles,
  DrizzleUserRepository,
  makeAzurePeopleSource,
  registerAccountRoutes,
  registerAzureRoutes,
  registerTeamRoutes,
  registerUserRoutes,
  scryptPasswordIssuer,
} from '../../modules/users/users-module.js';
import { brand, type UserId } from '../../shared/ids/index.js';
import { createAzureClient, createPatClient, type AzureClient } from '../azure/index.js';
import {
  buildProviderRegistry,
  createSessionTokens,
  makeAuthenticate,
  requireViewer,
  type SessionTokens,
} from '../auth/index.js';
import { makeResolveViewer } from '../auth/viewer.js';
import { randomIds, systemClock, type Clock, type IdGenerator } from '../clock/index.js';
import { config } from '../config/index.js';
import { assertActionDeclarations } from '../extensions/index.js';
import { DrizzleIdempotencyStore, type IdempotencyStore } from '../idempotency/index.js';
import { PostgresRateLimiter, type RateLimiter } from '../rate-limit/index.js';
import { rateLimit } from '../rate-limit/pre-handler.js';
import { withUnitOfWork, type TxRunner } from '../unit-of-work/index.js';
import { actionDeclarations } from './actions.js';

// THE composition root (docs/architecture/03-modularity.md): the only place that
// knows every concrete class. Manual, no container: order is "infrastructure →
// repositories → modules → routes", and a module is wired by a few lines here.
// Modules are added with their phases (docs/implementation-plan.md).

export interface Infra {
  clock: Clock;
  ids: IdGenerator;
  runInTx: TxRunner;
  tokens: SessionTokens;
  rateLimiter: RateLimiter;
  idempotency: IdempotencyStore;
}

export function buildInfra(): Infra {
  const clock = systemClock;
  return {
    clock,
    ids: randomIds,
    runInTx: withUnitOfWork,
    tokens: createSessionTokens({
      secret: config.AUTH_JWT_SECRET,
      ttlSeconds: config.AUTH_SESSION_TTL_SECONDS,
      clock,
    }),
    rateLimiter: new PostgresRateLimiter(clock),
    idempotency: new DrizzleIdempotencyStore(clock),
  };
}

export interface Container {
  registerRoutes: (app: FastifyInstance) => void;
  close: () => Promise<void>;
}

export async function buildContainer(overrides: { azureClient?: AzureClient } = {}): Promise<Container> {
  assertActionDeclarations(actionDeclarations);

  // --- 1. infrastructure ---------------------------------------------------
  const { clock, ids, runInTx, tokens, rateLimiter, idempotency } = buildInfra();

  // --- 2. repositories -------------------------------------------------------
  const userRepo = new DrizzleUserRepository();
  const accountRepo = new DrizzleAccountRepository();
  const departmentRepo = new DrizzleDepartmentRepository();
  const jobTitleRepo = new DrizzleJobTitleRepository();
  const projectRepo = new DrizzleProjectRepository();
  const weightScaleRepo = new DrizzleWeightScaleRepository();
  const periodRepo = new DrizzlePeriodRepository();
  const metricRepo = new DrizzleMetricRepository();
  const criterionRepo = new DrizzleCriterionRepository();
  const employeeReader = new DrizzleDepartmentEmployees();
  const employeeProfiles = new DrizzleEmployeeProfiles();
  const reviewRepo = new DrizzleReviewRepository();
  const snapshotRepo = new DrizzleSnapshotRepository();

  // --- 3. sign-in -------------------------------------------------------------
  // Nothing here holds state that is the only copy (INV-9): the session secret is
  // config, the limiter's counters live in Postgres.
  const identity = buildAuthIdentity(userRepo);
  const providers = buildProviderRegistry(config.AUTH_PROVIDERS, identity);
  const authenticate = makeAuthenticate({ tokens, identity });
  const window = config.AUTH_LOGIN_WINDOW_SECONDS;
  const limitLogin = rateLimit(rateLimiter, 'auth.rate_limited', [
    {
      key: (req) => {
        const email = (req.body as { email?: unknown } | undefined)?.email;
        return typeof email === 'string' ? `login:email:${email.trim().toLowerCase()}` : null;
      },
      rule: { max: config.AUTH_LOGIN_MAX_PER_EMAIL, windowSeconds: window },
    },
    { key: (req) => `login:ip:${req.ip}`, rule: { max: config.AUTH_LOGIN_MAX_PER_IP, windowSeconds: window } },
  ]);

  // Every sync reads the whole directory from Azure: a few per minute per person is plenty.
  const limitSync = rateLimit(rateLimiter, 'azure.rate_limited', [
    { key: (req) => `azure-sync:user:${requireViewer(req).id}`, rule: { max: 10, windowSeconds: 60 } },
  ]);

  // --- 4. modules, along the graph ----------------------------------------------
  const activity = buildActivityModule();
  const users = buildUsersModule({
    users: userRepo,
    departments: departmentRepo,
    jobTitles: jobTitleRepo,
    providers,
    sessions: tokens,
    // Built from the repository alone: `users` comes before `access`, and `periods` needs the checker.
    currentPeriod: buildCurrentPeriodReader(periodRepo),
  });
  const access = buildAccessModule({ accounts: users.readViewerAccount, declarations: actionDeclarations });
  const checker = access.checker;
  const assignedMetrics = buildAssignedMetricsReader(metricRepo);
  const periods = buildPeriodsModule({
    periods: periodRepo,
    employees: employeeReader,
    // `reviews`: an empty review per participant, in the transaction of the quarter.
    listeners: [buildPeriodParticipantListener({ reviews: reviewRepo, ids, clock })],
    checker,
    recorder: activity.recorder,
    idempotency,
    runInTx,
    clock,
    ids,
    plan: {
      catalog: (departmentId, tx) => assignedMetrics.listForDepartment(departmentId, undefined, tx),
      publishedMetrics: async (departmentId, periodId) => (await snapshotRepo.findQuarter(departmentId, periodId))?.payload.metrics ?? null,
      resetListener: () => buildPeriodPlanChangeListener({ reviews: reviewRepo, periods: periods.reader, metrics: assignedMetrics, clock }),
    },
  });
  // The readers `reviews` needs for its listeners exist before the modules that call them (`metrics`, `users`).
  // The organization's own credentials from the environment: the projects sync reads Azure with them.
  const azureClient = overrides.azureClient ?? createAzureClient(config.AZURE);
  const directories = buildDirectoriesModule({
    jobTitles: jobTitleRepo,
    projects: projectRepo,
    azureProjects: new DrizzleAzureProjectsRepository(),
    azureProjectsSource: makeAzureProjectsSource(azureClient),
    weightScales: weightScaleRepo,
    departments: departmentRepo,
    checker,
    recorder: activity.recorder,
    // INV-2: a published quarter closes the weight scale.
    guards: [periods.gate],
    idempotency,
    runInTx,
    clock,
    ids,
  });
  const metrics = buildMetricsModule({
    metrics: metricRepo,
    plans: { metricPlan: (departmentId, periodId, tx) => (tx ? periodRepo.withTx(tx) : periodRepo).metricPlan(departmentId, periodId) },
    criteria: criterionRepo,
    jobTitles: jobTitleRepo,
    projects: projectRepo,
    weightScales: weightScaleRepo,
    periodGate: periods.gate,
    // `metricsAssigned` reads the title of the viewer; `metrics` has no edge to `users`.
    viewerJobTitles: buildReadUserJobTitle(accountRepo),
    // INV-8: the answers a change invalidates are previewed and dropped by `reviews`, in the same transaction.
    listeners: [buildMetricChangeListener({
      reviews: reviewRepo, periods: periods.reader, metrics: assignedMetrics, clock,
      isSelectedInTx: async (tx, departmentId, periodId, metricId) => {
        const selected = await periodRepo.withTx(tx).metricPlan(departmentId, periodId);
        return selected === null || selected.some((id) => id === metricId);
      },
    })],
    checker,
    recorder: activity.recorder,
    idempotency,
    runInTx,
    clock,
    ids,
  });
  const reviews = buildReviewsModule({
    reviews: reviewRepo,
    periods: periods.reader,
    periodWrites: periods.writes,
    metrics: metrics.reader,
    projects: projectRepo,
    employees: employeeProfiles,
    jobTitles: jobTitleRepo,
    checker,
    recorder: activity.recorder,
    runInTx,
    clock,
  });
  const publications = buildPublicationsModule({
    snapshots: snapshotRepo,
    periods: periods.reader,
    periodWrites: periods.writes,
    // The ports of `reviews` for this module: the sheets with the manager's scores (never for an employee) and the status of one's own review.
    reviews: reviews.publicationReader,
    ownStatus: reviews.ownStatusReader,
    metrics: metrics.reader,
    employees: employeeProfiles,
    checker,
    recorder: activity.recorder,
    idempotency,
    runInTx,
    clock,
  });
  const userAccounts = buildUserAccountsModule({
    accounts: accountRepo,
    departments: departmentRepo,
    jobTitles: jobTitleRepo,
    passwords: scryptPasswordIssuer,
    // In order: `periods` takes the lock of the quarter first; then `reviews` sends the employee's scores back to `draft` (INV-8).
    listeners: [periods.jobTitleListener, buildJobTitleChangeListener({ reviews: reviewRepo, periods: periods.reader, clock })],
    checker,
    recorder: activity.recorder,
    idempotency,
    runInTx,
    clock,
    ids,
  });
  // The directory is read over the network, outside every transaction (see `buildTeamModule`).
  const team = buildTeamModule({
    onEmployeeAddedInTx: async (tx, employee) => {
      const repo = periodRepo.withTx(tx);
      const active = await repo.lockActive(employee.departmentId);
      if (!active) return;
      const participant = { employeeId: employee.id, jobTitleId: employee.jobTitleId };
      await repo.insertParticipants(active.id, [participant], clock.now());
      await buildPeriodParticipantListener({ reviews: reviewRepo, ids, clock })
        .onParticipantsAddedInTx(tx, { id: active.id, departmentId: employee.departmentId }, [participant]);
    },
    accounts: accountRepo,
    people: new DrizzleAzurePeopleRepository(),
    // Organization and PAT are the administrator's own, typed per sync: nothing of this comes from the environment.
    source: makeAzurePeopleSource(({ organization, pat }) => createPatClient(organization, pat)),
    departments: departmentRepo,
    jobTitles: jobTitleRepo,
    checker,
    recorder: activity.recorder,
    idempotency,
    runInTx,
    clock,
    ids,
  });
  const departments = buildDepartmentsModule({
    departments: departmentRepo,
    checker,
    recorder: activity.recorder,
    listeners: [directories.departmentDefaults],
    idempotency,
    runInTx,
    clock,
    ids,
  });

  // The `Viewer` of a use-case, read fresh on every request.
  const resolveViewer = makeResolveViewer({ find: (id) => users.readViewerAccount.find(brand<UserId>(id)) });

  // --- 5. inbound -----------------------------------------------------------------
  return {
    registerRoutes: (app) => {
      registerUserRoutes(app, { authenticate, limitLogin, providers, ...users });
      registerAccountRoutes(app, { authenticate, resolveViewer, ...userAccounts });
      registerTeamRoutes(app, { authenticate, resolveViewer, ...team });
      registerAzureRoutes(app, { authenticate, limitSync, resolveViewer, ...team });
      registerAccessRoutes(app, { authenticate, ...access });
      registerDepartmentRoutes(app, { authenticate, resolveViewer, ...departments });
      registerDirectoryRoutes(app, { authenticate, resolveViewer, ...directories });
      registerAzureProjectRoutes(app, { authenticate, resolveViewer, ...directories });
      registerPeriodRoutes(app, { authenticate, resolveViewer, ...periods });
      registerMetricRoutes(app, { authenticate, resolveViewer, ...metrics });
      registerReviewRoutes(app, { authenticate, resolveViewer, ...reviews });
      registerPublicationRoutes(app, { authenticate, resolveViewer, ...publications });
    },
    close: async () => {},
  };
}
