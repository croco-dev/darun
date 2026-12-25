import { AuthSessionMissingError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { getPasswordUpdateErrorMessage } from './password-errors';

describe('getPasswordUpdateErrorMessage', () => {
  it.each([
    ['weak_password', '보안 기준'],
    ['same_password', '다른 비밀번호'],
    ['session_not_found', '다시 로그인'],
  ])('explains %s in Korean', (code, expected) => {
    expect(getPasswordUpdateErrorMessage({ code })).toContain(expected);
  });

  it('asks to sign in again when the client library reports a missing session', () => {
    expect(getPasswordUpdateErrorMessage(new AuthSessionMissingError())).toContain('다시 로그인');
  });

  it('falls back to a generic message without exposing provider text', () => {
    expect(getPasswordUpdateErrorMessage({ code: 'unexpected_failure' })).toBe(
      '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.'
    );
    expect(getPasswordUpdateErrorMessage({ code: undefined })).toBe(
      '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.'
    );
  });
});
