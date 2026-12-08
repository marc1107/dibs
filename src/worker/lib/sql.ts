import { sql, type Column, type SQL } from "drizzle-orm";

/**
 * `column IN (ids)` with the whole list bound as a single JSON parameter.
 * D1 allows at most 100 bound parameters per query, and Drizzle's `inArray` binds one per id,
 * so use this instead of `inArray` whenever the list can grow with the data (ids of a series,
 * of requests, of users). Fixed value lists such as statuses can stay `inArray`.
 */
export function inIds(column: Column, ids: readonly string[]): SQL {
  return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;
}
