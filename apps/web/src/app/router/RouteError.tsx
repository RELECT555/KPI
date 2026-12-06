import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { NotFoundPage } from '@/pages/not-found';
import { Button, StateMessage } from '@/shared/ui';

/**
 * The page-level error boundary: a failed screen replaces ONLY its own area.
 * Mounted as an `errorElement` below the shell's layout route, so the menu
 * keeps working. A 404 from the router is the "not found" screen, not an error.
 *
 * `fullScreen` is for the top-level boundary: the shell is gone, so the screen
 * brings its own background and does not claim the rest still works.
 */
export function RouteError({ fullScreen = false }: { fullScreen?: boolean }) {
  const error = useRouteError();
  const { t } = useTranslation();

  const screen =
    isRouteErrorResponse(error) && error.status === 404 ? (
      <NotFoundPage />
    ) : (
      <StateMessage
        role="alert"
        className="py-24"
        icon={<TriangleAlert aria-hidden />}
        title={t('route_error.title')}
        description={t(fullScreen ? 'route_error.app_description' : 'route_error.description')}
        action={<Button onClick={() => window.location.reload()}>{t('route_error.reload')}</Button>}
      />
    );

  if (!fullScreen) return <div className="flex min-h-full items-center justify-center">{screen}</div>;
  return <div className="flex min-h-dvh items-center justify-center bg-canvas text-foreground">{screen}</div>;
}
