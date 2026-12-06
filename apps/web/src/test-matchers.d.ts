import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';

// jest-dom's matchers (`toBeInTheDocument`, `toHaveTextContent`, …) are
// registered at runtime in tests/rstest.setup.ts; this teaches the type checker
// about them for rstest's `expect`, the same way `@testing-library/jest-dom/vitest`
// does for vitest. Type-only: nothing here reaches the bundle.
declare module '@rstest/core' {
  interface Assertion<T> extends TestingLibraryMatchers<unknown, T> {}
}
