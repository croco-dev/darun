import { withoutSpaces } from '@darun/provider-database';
import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';

export { withoutSpaces };

const TRAILING_PARENTHESES = String.raw`\s*\(([^()]*)\)\s*$`;

/** Names are registered as "네이버 (Naver)"; the whole name, "네이버" and "Naver" all name the same service. */
export function isRegisteredName(
  name: SQLWrapper,
  value: string | null,
  normalize: (text: SQLWrapper) => SQL = text => sql`btrim(${text})`
) {
  return sql<boolean>`coalesce(lower(${value}::text) in (
    lower(${normalize(name)}),
    lower(${normalize(sql`regexp_replace(${name}, ${TRAILING_PARENTHESES}, '')`)}),
    lower(${normalize(sql`substring(${name} from ${TRAILING_PARENTHESES})`)})
  ), false)`;
}

/** Reads a stored name the way `matchRegisteredName` compares names apart from spacing. */
export function comparableName(text: SQLWrapper) {
  return withoutSpaces(sql`normalize(${text}, NFC)`);
}
