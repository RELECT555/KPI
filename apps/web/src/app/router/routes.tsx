import type { RouteObject } from 'react-router-dom';
import { HomePage } from '@/pages/home';

/**
 * Route tree (data router API). Overlays — drawers, dialogs scoped to the
 * current screen — are search params, not nested segments. URLs carry ids,
 * never renameable keys. Screens, guards and loaders arrive with their phases.
 */
export const appRoutes: RouteObject[] = [{ path: '/', element: <HomePage /> }];
