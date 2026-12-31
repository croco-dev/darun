import { expect, it } from 'vitest';
import { markUpPlainProductDescription } from '../info/ProductInfo';

it.each([
  ['첫 문단\n\n\n둘째 문단', '<p>첫 문단</p><p>둘째 문단</p>'],
  ['\n[자산]\r\n+ 하나\r\n+ 둘\n', '<p>[자산]<br>+ 하나<br>+ 둘</p>'],
  ['<a href="/a"\ntitle="1 < 2">글</a>\n끝', '<p><a href="/a" title="1 < 2">글</a><br>끝</p>'],
  ['1 < 2 &amp; 3\n<b>강조</b>', '<p>1 < 2 &amp; 3<br><b>강조</b></p>'],
])('marks up plain text lines (%j)', (text, html) => {
  expect(markUpPlainProductDescription(text)).toBe(html);
});

it.each([
  '',
  '한 줄 소개',
  '한 줄 소개\n',
  '<h2>제목</h2>\n<p>내용</p>',
  '머리말\n<p>내용</p>',
  '첫 줄<br/>\n둘째 줄',
  '첫 줄\n<img src="/a.png">',
])('returns other descriptions unchanged (%j)', description => {
  expect(markUpPlainProductDescription(description)).toBe(description);
});

it('marks up a description with many unclosed tags without stalling the page', () => {
  const unclosed = '<a '.repeat(30_000).trim();
  expect(markUpPlainProductDescription(`첫 줄\n${unclosed}`)).toBe(`<p>첫 줄<br>${unclosed}</p>`);
});
