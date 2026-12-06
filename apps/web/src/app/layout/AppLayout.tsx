import { Outlet } from 'react-router-dom';
import { AppShell } from '@/widgets/app-shell';

/** The route element of every signed-in screen: the shell around the page. */
export function AppLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
