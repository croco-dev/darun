import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { parseErrorInfo } from '@darun/ui-admin';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { show, hide } = vi.hoisted(() => ({ show: vi.fn(), hide: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show, hide } }));

import { createAdminIdTokenResolver } from '../features/auth/adminIdToken';

const mutation = { operationType: 'mutation' };
const query = { operationType: 'query' };

function resolver(getIdToken: () => Promise<string | null | undefined>) {
  return createAdminIdTokenResolver({ getIdToken });
}

beforeEach(() => {
  show.mockReset();
  hide.mockReset();
});

describe('관리자 요청에 쓸 토큰', () => {
  it('쿠키의 토큰이 만료돼도 갱신한 토큰으로 저장한다', async () => {
    await expect(resolver(async () => 'refreshed')('expired', mutation)).resolves.toBe('refreshed');
    expect(show).not.toHaveBeenCalled();
  });

  it('로그인 상태를 복원하기 전에는 쿠키의 토큰을 쓴다', async () => {
    await expect(resolver(async () => undefined)('cookie', query)).resolves.toBe('cookie');
  });

  it.each([
    ['토큰을 새로 받을 수 없을 때', null, 'expired'],
    ['이미 로그아웃된 뒤 다시 저장할 때', undefined, undefined],
  ])('%s 권한이 없다고 하지 않고 다시 로그인하라고 알린다', async (_case, idToken, cookieToken) => {
    const failure: unknown = await resolver(async () => idToken)(cookieToken, mutation).catch(
      (error: unknown) => error
    );
    expect(CombinedGraphQLErrors.is(failure)).toBe(true);
    expect(failure).toMatchObject({ message: '로그인이 끝났습니다. 다시 로그인해 주세요.' });
    expect(parseErrorInfo(failure).summary).toBe('로그인이 끝났습니다. 다시 로그인해 주세요.');
    expect(show).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: '로그인이 끝났습니다. 다시 로그인해 주세요.' })
    );
  });

  it('다시 로그인해 저장하면 로그인이 끝났다는 알림을 닫는다', async () => {
    let idToken: string | null = null;
    const resolve = resolver(async () => idToken);
    await expect(resolve('expired', mutation)).rejects.toThrow('로그인이 끝났습니다.');
    const [{ id }] = show.mock.calls[0];
    expect(hide).not.toHaveBeenCalled();

    idToken = 'signed-in-again';
    await expect(resolve('expired', mutation)).resolves.toBe('signed-in-again');
    await resolve('expired', mutation);
    expect(hide).toHaveBeenCalledExactlyOnceWith(id);
  });

  it('스스로 다시 조회하는 화면은 알림을 되풀이해 띄우지 않는다', async () => {
    await expect(resolver(async () => null)('expired', query)).rejects.toThrow('로그인이 끝났습니다.');
    expect(show).not.toHaveBeenCalled();
  });

  it('연결 실패로 확인하지 못하면 로그인이 끝났다고 하지 않는다', async () => {
    const failed = resolver(async () => {
      throw new Error('Firebase: Error (auth/network-request-failed).');
    })('expired', mutation);
    await expect(failed).rejects.toThrow(
      '로그인 상태를 확인하지 못했습니다. 네트워크 연결을 확인하고 다시 시도해 주세요.'
    );
    expect(show).not.toHaveBeenCalled();
  });
});
