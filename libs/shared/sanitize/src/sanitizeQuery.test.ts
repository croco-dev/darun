import { describe, expect, it } from 'vitest';
import { sanitizeQuery } from './sanitizeQuery';

describe('sanitizeQuery', () => {
  it('html 태그와 위험 문자를 제거한다', () => {
    const query = '  <b>Hello</b> <script>alert("x")</script>world  ';

    const sanitized = sanitizeQuery(query);

    expect(sanitized).toBe('Hello alert(x)world');
  });

  it('닫히지 않은 꺾쇠는 그 글자만 지운다', () => {
    expect(sanitizeQuery('3 < 5 <<b>굵게</b> <script')).toBe('3  5 굵게 script');
  });

  it.each(['AT&T', 'Q&A', "McDonald's"])('%s를 검색한 그대로 남긴다', query => {
    expect(sanitizeQuery(query)).toBe(query);
  });

  it('50자를 초과하면 47자까지 자르고 말줄임표를 붙인다', () => {
    const query = 'a'.repeat(80);

    const sanitized = sanitizeQuery(query);

    expect(sanitized).toBe('a'.repeat(47) + '...');
    expect(sanitized).toHaveLength(50);
  });

  it('자르는 자리에 걸린 이모지는 깨진 글자를 남기지 않고 통째로 뺀다', () => {
    const sanitized = sanitizeQuery('a'.repeat(46) + '😀' + 'b'.repeat(10));

    expect(sanitized).toBe('a'.repeat(46) + '...');
  });
});
