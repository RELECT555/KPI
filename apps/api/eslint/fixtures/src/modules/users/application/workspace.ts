// apps/* never import each other (01-monorepo.md §2).
import { webThing } from '../../../../../../../web/src/thing.js'; // expect: no-restricted-imports, boundaries/no-unknown

export const workspace = webThing;
