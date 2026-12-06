import { Component, type ErrorInfo, type ReactNode } from 'react';
import { i18n } from '@/shared/i18n';
import { Button } from '@/shared/ui';

interface State {
  failed: boolean;
}

/**
 * The root boundary: whatever fails outside the router (a provider, the router
 * itself) ends here with a sentence and a reload, never a white screen. It sits
 * above every provider, so it uses only what needs none: `i18n` directly and
 * plain primitives.
 */
export class RootErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // DEFERRED: report to the client error sink with the build id (phase 9).
    void error;
    void info;
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas text-foreground">
        <h1 className="text-lg font-semibold">{i18n.t('route_error.title')}</h1>
        <p className="text-sm text-muted-foreground">{i18n.t('route_error.app_description')}</p>
        <Button onClick={() => window.location.reload()}>{i18n.t('route_error.reload')}</Button>
      </div>
    );
  }
}
