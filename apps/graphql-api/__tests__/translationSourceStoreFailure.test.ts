import 'reflect-metadata';
import type { Drizzle } from '@darun/provider-database';
import { isRetryableError } from '@darun/utils-llm';
import { DrizzleQueryError } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { PostgresqlTranslationSourceStore } from '../src/adapters/PostgresqlTranslationSourceStore';

const snapshot = {
  entityType: 'Magazine' as const,
  entityId: 'm1',
  fields: ['title'],
  sourceHash: 'hash',
  values: [],
};
const queryError = (code: string, message: string) =>
  new DrizzleQueryError(
    'update "translations" private SQL',
    ['timeout 429'],
    Object.assign(new Error(message), { code })
  );

describe.each(['read', 'commit'] as const)('번역 원문 저장소의 %s 실패', method => {
  const failure = (error: unknown) => {
    const store = new PostgresqlTranslationSourceStore({
      transaction: vi.fn().mockRejectedValue(error),
    } as unknown as Drizzle);
    const run =
      method === 'read' ? store.read(snapshot) : store.commit({ jobId: 'job-1', leaseToken: 'lease', snapshot });
    return run.catch((caught: unknown) => caught);
  };

  it.each([
    ['57014', 'canceling statement due to statement timeout'],
    ['CONNECTION_CLOSED', 'write CONNECTION_CLOSED'],
  ])('일시적인 DB 오류 %s는 SQL 없이 재시도할 오류로 바꾼다', async (code, message) => {
    const error = await failure(queryError(code, message));
    expect(isRetryableError(error)).toBe(true);
    expect(String(error)).not.toContain('private SQL');
  });

  it('쿼리 값에 timeout이나 429가 있어도 영구 오류를 재시도하지 않는다', async () => {
    const error = await failure(queryError('23514', 'violates check constraint'));
    expect(isRetryableError(error)).toBe(false);
    expect(String(error)).not.toContain('private SQL');
  });

  it('원문 상태를 알리는 오류는 그대로 전한다', async () => {
    const error = new Error('Translation job and source snapshot disagree');
    expect(await failure(error)).toBe(error);
  });
});
