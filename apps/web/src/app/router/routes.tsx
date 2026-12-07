import type { RouteObject } from 'react-router-dom';
import { AppLayout } from '@/app/layout/AppLayout';
import { InvitePage } from '@/pages/invite';
import { LoginPage } from '@/pages/login';
import { ComingSoonPage, NotFoundPage } from '@/pages/not-found';
import { OverviewPage } from '@/pages/overview';
import { ProfilePage } from '@/pages/profile';
import { authLoader, loginLoader, overviewLoader, redirectTo, requireAction } from './loaders';
import { pageRegistry, type PageKey } from './page-registry';
import { HydrateFallback } from './HydrateFallback';
import { RouteError } from './RouteError';

/** A guarded route whose page may not be wired in yet: the registry decides. */
function guarded(path: string, page: PageKey, action: string, children?: RouteObject[]): RouteObject {
  return {
    path,
    loader: requireAction(action),
    lazy: pageRegistry[page] ?? (async () => ({ Component: ComingSoonPage })),
    children,
  };
}

/**
 * Route tree (data router API; docs/frontend/02-structure.md §1). Overlays are
 * search params, not nested segments. URLs carry ids. Guards redirect to `/`
 * and never draw a denial page: "not yours" and "not found" look the same.
 */
export const appRoutes: RouteObject[] = [
  {
    path: '/login',
    loader: loginLoader,
    element: <LoginPage />,
    HydrateFallback,
    errorElement: <RouteError fullScreen />,
  },
  {
    // Public: the invited person has no session yet. A signed-in visitor has no use for it either.
    path: '/invite',
    loader: loginLoader,
    element: <InvitePage />,
    HydrateFallback,
    errorElement: <RouteError fullScreen />,
  },
  {
    path: '/',
    loader: authLoader,
    element: <AppLayout />,
    HydrateFallback,
    errorElement: <RouteError fullScreen />,
    children: [
          guarded('team/compose', 'teamCompose', 'team.member.add'),
      {
        // Errors of a page replace the page only: the shell stays.
        errorElement: <RouteError />,
        children: [
          { index: true, loader: overviewLoader, element: <OverviewPage /> },
          // Setting things up lives under /admin, next to the directories. The old address still works.
          { path: 'metrics', loader: redirectTo('/admin/metrics') },
          guarded('admin/metrics', 'metrics', 'metric.manage'),
          guarded('team', 'team', 'results.read.department'),
          guarded('team/:employeeId', 'employeeReview', 'review.score'),
          guarded('self-assessment', 'selfAssessment', 'review.self.write'),
          guarded('result', 'myResult', 'results.read.own'),
          // One directory per sub-page; the bare address opens the first.
          guarded('admin/directories', 'directories', 'directory.manage', [
            { index: true, loader: redirectTo('/admin/directories/scale') },
            { path: 'scale', lazy: pageRegistry.directoriesScale },
            { path: 'job-titles', lazy: pageRegistry.directoriesJobTitles },
            { path: 'projects', lazy: pageRegistry.directoriesProjects },
          ]),
          guarded('admin/users', 'users', 'team.member.add'),
          { path: 'profile', element: <ProfilePage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
