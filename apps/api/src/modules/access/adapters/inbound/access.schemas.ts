import { z } from 'zod';

export const myAccessSchema = z
  .object({ actions: z.array(z.string()) })
  .strict()
  .register(z.globalRegistry, { id: 'MyAccess' });
