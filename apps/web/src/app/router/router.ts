import { createBrowserRouter } from 'react-router-dom';
import { appRoutes } from './routes';

// Apart from the route table so that a test can import the table without
// starting a router that reads the real address bar and runs the loaders.
export const router = createBrowserRouter(appRoutes);
