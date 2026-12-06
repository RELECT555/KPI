import type { Period, PeriodCreateBodyInput, PeriodList } from '@/shared/api/generated/periods';

export type { Period, PeriodList };
export type PeriodStatus = Period['status'];

/** `periodsCreate`: the server derives title, dates and deadline itself (business logic §6). */
export type CreatePeriodInput = PeriodCreateBodyInput;
