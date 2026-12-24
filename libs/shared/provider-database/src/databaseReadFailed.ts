import { createDomainError, type DomainError } from '@darun/utils-error';
import { databaseErrorCauses, isTransientDatabaseCode } from './databaseErrorCause';

/** Inspect driver codes through query wrappers without retaining SQL, parameters or causes. */
export function databaseReadFailed(error: unknown): DomainError {
  for (const { code } of databaseErrorCauses(error)) {
    if (isTransientDatabaseCode(code)) {
      return createDomainError('database/read-unavailable', '작업을 조회하지 못했습니다. 잠시 후 다시 조회해 주세요.');
    }
    if (typeof code === 'string' && ['42P01', '42703', '42883', '3F000'].includes(code)) {
      return createDomainError(
        'database/read-schema-invalid',
        '작업 저장소의 구성을 확인해야 합니다. 관리자에게 문의해 주세요.'
      );
    }
  }
  return createDomainError(
    'database/read-failed',
    '작업을 조회하지 못했습니다. 문제가 계속되면 관리자에게 문의해 주세요.'
  );
}
