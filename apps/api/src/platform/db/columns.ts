import { customType } from 'drizzle-orm/pg-core';

/**
 * A fractional ordering key (`shared/ordering`). Its alphabet orders by byte
 * value, so the column is `COLLATE "C"`: a locale collation would mix the cases
 * and silently reorder the list.
 */
export const orderingKey = customType<{ data: string }>({ dataType: () => 'text COLLATE "C"' });

/** `bytea` as bytes: journal rows and states of a document. */
export const bytes = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (value) => Buffer.from(value),
});
