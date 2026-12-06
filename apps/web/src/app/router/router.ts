import { createBrowserRouter } from 'react-router-dom';
import { appRoutes } from './routes';

// Apart from the route table so that a test can import the table without
// starting a router that reads the real address bar and runs the loaders.
//
// Created on first use, not at import: `createBrowserRouter` starts the loaders
// at once, and in the dev mock they must not run before `installApiMock()` has
// replaced `fetch` (src/index.tsx).
let instance: ReturnType<typeof createBrowserRouter> | undefined;

export function getRouter() {
  instance ??= createBrowserRouter(appRoutes);
  return instance;
}
