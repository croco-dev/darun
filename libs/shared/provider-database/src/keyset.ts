import { type SQLWrapper, sql } from 'drizzle-orm';

export type TimestampPosition = { readonly at: string; readonly id: string };

/** Case-insensitive substring pattern that treats `%`, `_` and `\` in the query literally. */
export function containsPattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

/** The characters `\s` stands for in JavaScript; PostgreSQL leaves some of them, such as the no-break space, out. */
const SPACES = String.raw`[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+`;

/** Removes the same characters as `replace(/\s+/g, '')`, because people space one name differently ("네이버지도", "네이버 지도"). */
export function withoutSpaces(text: SQLWrapper) {
  return sql`regexp_replace(${text}, ${SPACES}, '', 'g')`;
}

/** Keeps PostgreSQL microseconds at page boundaries; a JavaScript Date only keeps milliseconds. */
export function timestampPosition(column: SQLWrapper) {
  return sql<string>`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`;
}

/** Rows after `position` in `(timestamp DESC, id DESC)` order. */
export function afterTimestampPosition(column: SQLWrapper, id: SQLWrapper, position: TimestampPosition) {
  return sql`(${column}, ${id}) < (${position.at}::timestamp, ${position.id})`;
}
