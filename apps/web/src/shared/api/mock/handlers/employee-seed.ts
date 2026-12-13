import type { MockUser } from '../fixtures';
import { weights } from '../weights';

// Data of the employee screens of the dev mock (self-assessment, my result): one employee's metrics,
// the projects directory and the snapshot of a published quarter. Plain data; the state that mutations
// change lives in `self-assessment.ts`. Types are structural copies of the DTOs in `entities/review`
// and `entities/result`: a mock must not import slices (it imitates the server).

export interface SeedItem {
  id: string;
  title: string | null;
  projectId: string | null;
  weightId: string | null;
  weight: number | null;
  addedBy: 'employee' | 'manager';
  selfScore: number | null;
}

export interface SeedReview {
  id: string;
  periodId: string;
  status: 'draft' | 'submitted' | 'reviewed';
  periodStatus: 'active' | 'published';
  version: number;
  returnReason: string | null;
  selfComment: string;
  metrics: Array<{
    id: string;
    title: string;
    description: string;
    criteria: Array<
      | { id: string; kind: 'fixed'; title: string; description: string; weight: number; projectName: string | null; item: SeedItem }
      | {
          id: string;
          kind: 'manual';
          title: string;
          description: string;
          source: 'free' | 'projects';
          items: SeedItem[];
        }
    >;
  }>;
}

export const Q4_ID = '0b6f6e5a-3000-4000-8000-000000000001';
export const Q3_ID = '0b6f6e5a-3000-4000-8000-000000000002';

export const projects = [
  { id: '0b6f6e5a-4000-4000-8000-000000000001', name: 'Альфа', color: 'oklch(0.55 0.15 292)', externalId: 'az-alpha' },
  { id: '0b6f6e5a-4000-4000-8000-000000000002', name: 'Бета', color: 'oklch(0.55 0.15 150)', externalId: 'az-beta' },
  { id: '0b6f6e5a-4000-4000-8000-000000000003', name: 'Гамма', color: 'oklch(0.55 0.15 41)', externalId: 'az-gamma' },
];
const [alpha, beta] = projects as [(typeof projects)[0], (typeof projects)[0]];

const ID = (n: number) => `0b6f6e5a-6000-4000-8000-${String(n).padStart(12, '0')}`;
const empty = (n: number): SeedItem => ({ id: ID(n), title: null, projectId: null, weightId: null, weight: null, addedBy: 'employee', selfScore: null });
/** A position that took a weight of the dictionary by its name (S, M, L): the percent is copied. */
const taking = (item: Omit<SeedItem, 'weightId' | 'weight' | 'addedBy'>, name: string): SeedItem => {
  const found = weights.find((w) => w.name === name);
  return { ...item, weightId: found?.id ?? null, weight: found?.percent ?? null, addedBy: 'employee' };
};

/** The metrics assigned to the employee, with criteria of both kinds, and no answers yet. */
function blankReview(user: MockUser, periodId: string): SeedReview {
  return {
    id: `0b6f6e5a-5000-4000-8000-${periodId.slice(-4)}${user.id.slice(-8)}`,
    periodId,
    status: 'draft',
    periodStatus: 'active',
    version: 1,
    returnReason: null,
    selfComment: '',
    metrics: [
      {
        id: ID(100),
        title: 'Качество работы',
        description: 'Насколько надёжно и вовремя вы делаете задачи.',
        criteria: [
          { id: ID(101), kind: 'fixed', title: 'Отсутствие критичных дефектов', description: 'Дефекты, найденные после релиза.', weight: 20, projectName: 'Платформа', item: empty(1) },
          { id: ID(102), kind: 'fixed', title: 'Соблюдение сроков', description: '', weight: 20, projectName: null, item: empty(2) },
          { id: ID(103), kind: 'fixed', title: 'Качество кода и ревью', description: 'Замечания на ревью и покрытие тестами.', weight: 10, projectName: null, item: empty(3) },
        ],
      },
      {
        id: ID(200),
        title: 'Проектная работа',
        description: 'Добавьте проекты, в которых участвовали, и оцените вклад.',
        criteria: [{ id: ID(201), kind: 'manual', title: 'Вклад в проекты', description: '', source: 'projects', items: [] }],
      },
      {
        id: ID(300),
        title: 'Развитие',
        description: 'Обучение и инициативы вне проектов.',
        criteria: [{ id: ID(301), kind: 'manual', title: 'Обучение и инициативы', description: '', source: 'free', items: [] }],
      },
    ],
  };
}

export type Scenario = 'blank' | 'draft' | 'returned' | 'submitted' | 'published';

/** A review in one of the states a screen has to show; `blank` is a quarter just opened. */
export function seedReview(user: MockUser, periodId: string, scenario: Scenario): SeedReview {
  const review = blankReview(user, periodId);
  if (scenario === 'blank') return review;
  const [quality, work, growth] = review.metrics as [SeedReview['metrics'][0], SeedReview['metrics'][0], SeedReview['metrics'][0]];
  const fixed = quality.criteria.flatMap((c) => (c.kind === 'fixed' ? [c] : []));
  const manual = (m: SeedReview['metrics'][0]) => m.criteria.flatMap((c) => (c.kind === 'manual' ? [c] : []))[0]!;

  if (scenario === 'draft') {
    // Half done: one score, one project: enough to see the preview move and the submit reason.
    fixed[0]!.item.selfScore = 80;
    manual(work).items.push(taking({ id: ID(11), title: null, projectId: alpha.id, selfScore: 90 }, 'M'));
    review.selfComment = '';
    return review;
  }

  // Everything filled; a zero stays a filled score.
  fixed[0]!.item.selfScore = 80;
  fixed[1]!.item.selfScore = 85;
  fixed[2]!.item.selfScore = scenario === 'returned' ? 0 : 75;
  manual(work).items.push(
    taking({ id: ID(11), title: null, projectId: alpha.id, selfScore: 90 }, 'L'),
    taking({ id: ID(12), title: null, projectId: beta.id, selfScore: 85 }, 'M'),
  );
  manual(growth).items.push(taking({ id: ID(13), title: 'Курс по архитектуре сервисов', projectId: null, selfScore: 100 }, 'M'));
  review.selfComment = 'Закрыл релиз по Альфе, начал миграцию Беты.';

  if (scenario === 'returned') {
    review.returnReason = 'Уточните оценку по срокам: релиз Беты сдвинулся, а балл не изменился. Остальное оставьте.';
  } else {
    review.status = scenario === 'published' ? 'reviewed' : 'submitted';
  }
  if (scenario === 'published') review.periodStatus = 'published';
  return review;
}

// A published quarter, as the snapshot stores it: precomputed, never recalculated by the client.
// Weights 20/20/10 + 20/15 + 15 = 100, so contributions add up to the total exactly.
export function publishedResult(periodId: string) {
  return {
    published: true as const,
    periodId,
    total: 88,
    formulaVersion: 'weighted-v2',
    perMetric: [
      { metricId: ID(100), title: 'Качество работы', score: 84, weightPercent: 50, contribution: 42 },
      { metricId: ID(200), title: 'Проектная работа', score: 88.6, weightPercent: 35, contribution: 31 },
      { metricId: ID(300), title: 'Развитие', score: 100, weightPercent: 15, contribution: 15 },
    ],
    items: [
      { criterionId: ID(101), metricId: ID(100), criterionTitle: 'Отсутствие критичных дефектов', kind: 'fixed' as const, title: null, projectName: null, size: null, weight: 20, selfScore: 80, managerScore: 85 },
      { criterionId: ID(102), metricId: ID(100), criterionTitle: 'Соблюдение сроков', kind: 'fixed' as const, title: null, projectName: null, size: null, weight: 20, selfScore: 85, managerScore: 90 },
      { criterionId: ID(103), metricId: ID(100), criterionTitle: 'Качество кода и ревью', kind: 'fixed' as const, title: null, projectName: null, size: null, weight: 10, selfScore: 75, managerScore: 70 },
      { criterionId: ID(201), metricId: ID(200), criterionTitle: 'Вклад в проекты', kind: 'manual' as const, title: null, projectName: 'Альфа', size: 'L', weight: 20, selfScore: 90, managerScore: 95 },
      { criterionId: ID(201), metricId: ID(200), criterionTitle: 'Вклад в проекты', kind: 'manual' as const, title: null, projectName: 'Бета', size: 'M', weight: 15, selfScore: 85, managerScore: 80 },
      { criterionId: ID(301), metricId: ID(300), criterionTitle: 'Обучение и инициативы', kind: 'manual' as const, title: 'Курс по архитектуре сервисов', projectName: null, size: 'M', weight: 15, selfScore: 100, managerScore: 100 },
    ],
    selfComment: 'Закрыл релиз по Альфе, начал миграцию Беты.',
    managerComment: 'Сильный квартал: релиз Альфы без откатов. В следующем — больше внимания срокам по Бете.',
    publishedAt: '2026-10-02T09:30:00.000Z',
  };
}
