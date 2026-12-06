import { RouterProvider } from 'react-router-dom';
import { RootErrorBoundary } from '@/app/RootErrorBoundary';
import { router } from '@/app/router/router';

const App = () => (
  <RootErrorBoundary>
    <RouterProvider router={router} />
  </RootErrorBoundary>
);

export default App;
