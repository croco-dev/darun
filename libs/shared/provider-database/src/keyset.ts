import { type SQLWrapper, sql } from 'drizzle-orm';

export type TimestampPosition = { readonly at: string; readonly id: string };

/** Case-insensitive substring pattern that treats `%`, `_` and `\` in the query literally. */
export function containsPattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

/** Keeps PostgreSQL microseconds at page boundaries; a JavaScript Date only keeps milliseconds. */
export function timestampPosition(column: SQLWrapper) {
  return sql<string>`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`;
}

/** Rows after `position` in `(timestamp DESC, id DESC)` order. */
export function afterTimestampPosition(column: SQLWrapper, id: SQLWrapper, position: TimestampPosition) {
  return sql`(${column}, ${id}) < (${position.at}::timestamp, ${position.id})`;
}
