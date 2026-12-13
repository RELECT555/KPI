import type { ComponentType } from 'react';

/**
 * Which real page stands behind each guarded route. Until a page is wired in,
 * its route shows "coming soon". A page is wired by uncommenting ONE line: the
 * slice `src/pages/<slice>/index.ts` must export the component named below.
 * Lazy: each page is its own chunk, loaded on first visit.
 */
export type PageKey =
  | 'metrics'
  | 'quarters'
  | 'team'
  | 'employeeReview'
  | 'selfAssessment'
  | 'myResult'
  | 'directories'
  | 'directoriesWeights'
  | 'directoriesJobTitles'
  | 'directoriesProjects'
  | 'users'
  | 'teamCompose';

export type PageLoader = () => Promise<{ Component: ComponentType }>;

export const pageRegistry: Partial<Record<PageKey, PageLoader>> = {
  metrics: () => import('@/pages/metrics').then((m) => ({ Component: m.MetricsPage })),
  quarters: () => import('@/pages/quarters').then((m) => ({ Component: m.QuartersPage })),
  team: () => import('@/pages/team').then((m) => ({ Component: m.TeamPage })),
  employeeReview: () => import('@/pages/employee-review').then((m) => ({ Component: m.EmployeeReviewPage })),
  selfAssessment: () => import('@/pages/self-assessment').then((m) => ({ Component: m.SelfAssessmentPage })),
  myResult: () => import('@/pages/my-result').then((m) => ({ Component: m.MyResultPage })),
  directories: () => import('@/pages/directories').then((m) => ({ Component: m.DirectoriesPage })),
  users: () => import('@/pages/users').then((m) => ({ Component: m.UsersPage })),
  teamCompose: () => import('@/pages/team-compose').then((m) => ({ Component: m.TeamComposePage })),
  directoriesWeights: () => import('@/pages/directories').then((m) => ({ Component: m.WeightsTab })),
  directoriesJobTitles: () => import('@/pages/directories').then((m) => ({ Component: m.JobTitlesTab })),
  directoriesProjects: () => import('@/pages/directories').then((m) => ({ Component: m.ProjectsTab })),
};
