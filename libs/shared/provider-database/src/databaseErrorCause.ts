type DatabaseErrorCause = { code?: unknown; constraint_name?: unknown; constraint?: unknown };

const TRANSIENT_CODES = [
  '53300',
  '57P01',
  '57P02',
  '57P03',
  '57014',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'EAI_AGAIN',
  'CONNECT_TIMEOUT',
  'CONNECTION_CLOSED',
  'CONNECTION_ENDED',
  'CONNECTION_DESTROYED',
];

/** Drizzle wraps driver errors in `cause`, so the driver's own code is somewhere down the chain. */
export function* databaseErrorCauses(error: unknown, maxDepth = Infinity): Generator<DatabaseErrorCause> {
  const seen = new Set<object>();
  let current = error;
  for (let depth = 0; depth < maxDepth && typeof current === 'object' && current !== null; depth += 1) {
    if (seen.has(current)) return;
    seen.add(current);
    yield current;
    current = 'cause' in current ? current.cause : undefined;
  }
}

export function isTransientDatabaseCode(code: unknown): boolean {
  return typeof code === 'string' && (code.startsWith('08') || TRANSIENT_CODES.includes(code));
}

/** The same work can succeed later: the connection dropped, or a lock or statement ran out of time. */
export function isTransientDatabaseError(error: unknown): boolean {
  for (const { code } of databaseErrorCauses(error)) if (isTransientDatabaseCode(code)) return true;
  return false;
}

/** Matches one named constraint, not every unique violation in a transaction. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  // postgres-js reports `constraint_name`; node-postgres uses `constraint`.
  for (const cause of databaseErrorCauses(error, 8))
    if (cause.code === '23505' && (cause.constraint_name ?? cause.constraint) === constraint) return true;
  return false;
}
