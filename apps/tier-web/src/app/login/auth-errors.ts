import type { AuthError } from '@supabase/supabase-js';

/** True when the provider could not answer, so what the visitor typed was never checked. */
export function isAuthUnavailable({ status }: Pick<AuthError, 'status'>) {
  return !status || status === 429 || status >= 500;
}
