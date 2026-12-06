import type { MyResult } from '@/shared/api/generated/results';
import type { PublishedResult } from '../model/types';

/**
 * Tells the two answers of `resultsMe` apart. The generated client types the pending answer's `published` as a plain
 * `boolean` (the generator drops the spec's `const`), so a bare `if (data.published)` does not narrow the union.
 */
export const isPublishedResult = (result: MyResult): result is PublishedResult => result.published === true;
