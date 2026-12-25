import { type AuthError, isAuthSessionMissingError } from '@supabase/supabase-js';

const PASSWORD_UPDATE_ERROR_MESSAGES: Partial<Record<string, string>> = {
  weak_password: '비밀번호가 보안 기준에 맞지 않습니다. 더 길고 추측하기 어려운 비밀번호를 입력해 주세요.',
  same_password: '지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요.',
  session_not_found: '로그인이 만료되었습니다. 다시 로그인한 뒤 비밀번호를 변경해 주세요.',
  reauthentication_needed: '보안을 위해 다시 로그인한 뒤 비밀번호를 변경해 주세요.',
  over_request_rate_limit: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
};

export function getPasswordUpdateErrorMessage(error: Pick<AuthError, 'code'>): string {
  // The client library replaces the server's `session_not_found` with an error that carries no code.
  const code = isAuthSessionMissingError(error) ? 'session_not_found' : error.code;
  const message = code ? PASSWORD_UPDATE_ERROR_MESSAGES[code] : undefined;
  return message ?? '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}
