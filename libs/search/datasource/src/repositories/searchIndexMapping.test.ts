import { describe, expect, it } from 'vitest';
import { searchIndexSupportsPreviousNames } from './searchIndexMapping';

const staticFields = { name: { type: 'string' } };

describe('이전 이름 검색 인덱스 지원 판정', () => {
  it('재빌드 중이거나 상태가 없으면 새 매핑을 신뢰하지 않는다', () => {
    expect(
      searchIndexSupportsPreviousNames({
        status: 'BUILDING',
        latestDefinition: { mappings: { dynamic: true } },
      })
    ).toBe(false);
    expect(
      searchIndexSupportsPreviousNames({
        status: 'PENDING',
        latestDefinition: { mappings: { dynamic: true } },
      })
    ).toBe(false);
    expect(
      searchIndexSupportsPreviousNames({
        latestDefinition: { mappings: { dynamic: true } },
      })
    ).toBe(false);
    expect(searchIndexSupportsPreviousNames(undefined)).toBe(false);
  });

  it('READY 상태의 동적 매핑은 이전 이름 경로를 지원한다', () => {
    expect(
      searchIndexSupportsPreviousNames({
        status: 'READY',
        latestDefinition: { mappings: { dynamic: true } },
      })
    ).toBe(true);
  });

  it('READY 상태의 정적 매핑은 previousNames 필드가 있을 때만 지원한다', () => {
    expect(
      searchIndexSupportsPreviousNames({
        status: 'READY',
        latestDefinition: {
          mappings: { dynamic: false, fields: { ...staticFields, previousNames: { type: 'string' } } },
        },
      })
    ).toBe(true);
    expect(
      searchIndexSupportsPreviousNames({
        status: 'READY',
        latestDefinition: { mappings: { dynamic: false, fields: staticFields } },
      })
    ).toBe(false);
  });
});
