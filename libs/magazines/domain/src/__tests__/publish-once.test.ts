import { afterEach, describe, expect, it, vi } from 'vitest';
import { Magazine } from '../entities/Magazine';

afterEach(() => vi.useRealTimers());
describe('Magazine 최초 발행 시각', () => {
  it('최초 발행 시각을 설정하고 이후 발행에서도 보존한다', () => {
    vi.useFakeTimers();
    const first = new Date('2026-10-20T01:02:03Z');
    vi.setSystemTime(first);
    const entity = new Magazine({
      title: '소식',
      content: '<p>본문</p>',
      authorId: 'author',
      backgroundImageUrl: 'https://example.com/bg.png',
    });
    entity.publish();
    expect(entity.publishedAt).toEqual(first);
    vi.setSystemTime(new Date('2026-10-25T04:05:06Z'));
    entity.publish();
    expect(entity.publishedAt).toEqual(first);
  });

  it('저장된 발행일이 있으면 복원 후 발행해도 보존한다', () => {
    const first = new Date('2024-01-02T03:04:05Z');
    const entity = new Magazine({
      title: '소식',
      authorId: 'author',
      backgroundImageUrl: 'https://example.com/bg.png',
      publishedAt: first,
    });
    entity.publish();
    expect(entity.publishedAt).toEqual(first);
  });
});

describe('본문이 없는 글의 발행', () => {
  const magazine = (content?: string) =>
    new Magazine({ title: '소식', content, authorId: 'author', backgroundImageUrl: '' });

  it.each([
    undefined,
    '',
    '  ',
    '<p></p>',
    '<p><br></p><p>&nbsp;</p>',
    '<h2>\u00a0</h2><!-- 메모 --><p>&#160;\u200b</p>',
    '<!-- <img src="https://example.com/a.png"> --><p></p>',
    '<p></p><!-- 닫지 않은 메모',
  ])('글·이미지·표가 없는 본문(%j)은 발행하지 않는다', content => {
    const entity = magazine(content);
    expect(() => entity.publish()).toThrow(expect.objectContaining({ code: 'magazine/invalid-args' }));
    expect(entity.publishedAt).toBeUndefined();
  });

  it.each(['<!--', '<a '])('닫히지 않은 %s가 많은 본문도 멈추지 않고 거절한다', unclosed => {
    expect(() => magazine(unclosed.repeat(30_000)).publish()).toThrow('본문이 없는 글은 발행할 수 없습니다.');
  });

  it.each([
    '직접 쓴 글',
    '<p>글</p>',
    '<!--><p>글</p>',
    '<!-- 메모 --!><p>글</p>',
    '<p></p><img src="https://example.com/a.png">',
    '<table><tbody><tr><td></td></tr></tbody></table>',
  ])('글·이미지·표가 하나라도 있으면(%s) 발행한다', content => {
    const entity = magazine(content);
    entity.publish();
    expect(entity.publishedAt).toBeInstanceOf(Date);
  });
});
