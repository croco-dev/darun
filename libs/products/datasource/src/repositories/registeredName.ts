import { type SQL, type SQLWrapper, sql } from 'drizzle-orm';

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

/** The characters `\s` stands for in JavaScript; PostgreSQL leaves some of them, such as the no-break space, out. */
const SPACES = String.raw`[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+`;

/** Reads a stored name the way `matchRegisteredName` compares names apart from spacing. */
export function comparableName(text: SQLWrapper) {
  return sql`regexp_replace(normalize(${text}, NFC), ${SPACES}, '', 'g')`;
}

/** People space the same name differently ("네이버지도", "네이버 지도"). */
export function withoutSpaces(text: SQLWrapper) {
  return sql`regexp_replace(${text}, '\\s+', '', 'g')`;
}
