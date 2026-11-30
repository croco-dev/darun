import { describe, expect, it } from 'vitest';
import { container } from '../app/container';

describe('service-web smoke', () => {
  it('Apollo Client가 초기화된다', () => {
    expect(typeof container.createApolloClient().query).toBe('function');
  });

  it('Apollo Client는 화면별로 다른 인스턴스를 생성한다', () => {
    expect(container.createApolloClient()).not.toBe(container.createApolloClient());
  });

  it('authService에 필수 메서드가 존재한다', () => {
    expect(typeof container.authService.getUser).toBe('function');
    expect(typeof container.authService.signOut).toBe('function');
  });
});
