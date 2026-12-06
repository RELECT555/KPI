import { RouterProvider } from 'react-router-dom';
import { RootErrorBoundary } from '@/app/RootErrorBoundary';
import { getRouter } from '@/app/router/router';

const App = () => (
  <RootErrorBoundary>
    <RouterProvider router={getRouter()} />
  </RootErrorBoundary>
);

export default App;
