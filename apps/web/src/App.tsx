import { RouterProvider } from 'react-router-dom';
import { RootErrorBoundary } from '@/app/RootErrorBoundary';
import { getRouter } from '@/app/router/router';
import { OfflineGate } from '@/app/offline/OfflineGate';

const revalidate = () => getRouter().revalidate();

const App = () => (
  <RootErrorBoundary>
    <OfflineGate onReconnect={revalidate}>
      <RouterProvider router={getRouter()} />
    </OfflineGate>
  </RootErrorBoundary>
);

export default App;
