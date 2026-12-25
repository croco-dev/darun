import { expect, it } from 'vitest';
import { adminListQuery } from '../pagination/AdminList';

it('자모가 나뉜 한글 검색어를 저장된 이름과 같은 표기로 바꾸고 바꾼 뒤의 길이를 센다', () => {
  expect(adminListQuery(` ${'피그마'.normalize('NFD')} `)).toBe('피그마');
  expect(adminListQuery('각'.repeat(100).normalize('NFD'))).toBe('각'.repeat(100));
  expect(() => adminListQuery('각'.repeat(101))).toThrow();
});
