import { describe, expect, it } from 'vitest';
import { compareDescriptionBlocks } from '../compareDescriptionBlocks';

describe('상품 소개 비교', () => {
  it('사라진 조건을 보이고 글자 서식과 링크·목록의 변경을 구분한다', () => {
    const saved =
      '<h2>지원 조건</h2><p>기업 계정만 지원합니다.</p><p><strong>기능 설명</strong></p>' +
      '<ul><li>웹</li><li>iOS</li></ul><p>설명 <a href="https://example.test/old">가이드</a></p>';
    const candidate =
      '<h2>지원 조건</h2><p><em>기능 설명</em></p>' +
      '<ol><li>웹</li><li>iOS</li></ol><p>설명 <a href="https://example.test/new">가이드</a></p>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([
      { type: 'same', before: { kind: '제목 2', content: [{ text: '지원 조건' }] } },
      { type: 'removed', before: { kind: '문단', content: [{ text: '기업 계정만 지원합니다.' }] } },
      { type: 'format', before: { content: [{ text: '기능 설명' }] }, after: { content: [{ text: '기능 설명' }] } },
      { type: 'removed', before: { kind: '목록', list: { ordered: false } } },
      {
        type: 'removed',
        before: { content: [{ text: '설명 ' }, { text: '가이드', url: 'https://example.test/old' }] },
      },
      { type: 'added', after: { kind: '목록', list: { ordered: true } } },
      { type: 'added', after: { content: [{ text: '설명 ' }, { text: '가이드', url: 'https://example.test/new' }] } },
    ]);
  });

  it('이름이 같은 항목도 하위 목록 위치와 순서가 다르면 변경으로 본다', () => {
    const saved = '<ul><li>결제<ul><li>카드</li></ul></li><li>환불</li></ul>';
    const candidate = '<ul><li>결제</li><li>카드</li><li>환불</li></ul>';
    expect(compareDescriptionBlocks(saved, candidate).map(change => change.type)).toEqual(['removed', 'added']);
  });

  it.each([
    ['<p><a href="/guide">가이드</a> 및 iOS 가이드</p>', '<p>가이드 및 iOS <a href="/guide">가이드</a></p>'],
    [
      '<ul><li>웹 <a href="/guide">가이드</a></li><li>iOS 가이드</li></ul>',
      '<ul><li>웹 가이드</li><li>iOS <a href="/guide">가이드</a></li></ul>',
    ],
  ])('같은 이름과 주소를 가진 링크도 연결된 문구가 달라지면 실질 변경으로 본다', (saved, candidate) => {
    expect(compareDescriptionBlocks(saved, candidate).map(change => change.type)).toEqual(['removed', 'added']);
  });

  it('인용 서식과 인용문 안 문단의 삭제를 개별적으로 비교한다', () => {
    const saved =
      '<blockquote><p>기업 계정만 지원합니다.</p><p>선결제가 필요합니다.</p><ul><li>웹</li></ul></blockquote>';
    const candidate = '<blockquote><p>기업 계정만 지원합니다.</p></blockquote><ul><li>웹</li></ul>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([
      { type: 'format', before: { content: [{ text: '기업 계정만 지원합니다.' }] } },
      { type: 'removed', before: { content: [{ text: '선결제가 필요합니다.' }] } },
      { type: 'format', before: { kind: '목록' }, after: { kind: '목록' } },
    ]);
  });

  it('목록 항목의 본문 사이에 있는 하위 목록의 위치를 유지한다', () => {
    const saved = '<ul><li><p>계약 조건</p><ul><li>월 결제</li></ul><p>연 결제는 별도 문의</p></li></ul>';
    const candidate = '<ul><li>계약 조건 연 결제는 별도 문의<ul><li>월 결제</li></ul></li></ul>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([
      {
        type: 'removed',
        before: {
          list: {
            items: [
              { content: [{ text: '계약 조건' }, { list: { ordered: false } }, { text: '연 결제는 별도 문의' }] },
            ],
          },
        },
      },
      {
        type: 'added',
        after: {
          list: { items: [{ content: [{ text: '계약 조건 연 결제는 별도 문의' }, { list: { ordered: false } }] }] },
        },
      },
    ]);
  });

  it('하나로 묶인 인용문이 둘로 나뉘면 인용 경계 변경으로 본다', () => {
    const saved = '<blockquote><p>공유 링크</p><p>웹 전용</p></blockquote>';
    const candidate = '<blockquote><p>공유 링크</p></blockquote><blockquote><p>웹 전용</p></blockquote>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([
      { type: 'format', before: { quoteBoundaries: ['start'] }, after: { quoteBoundaries: ['single'] } },
      { type: 'format', before: { quoteBoundaries: ['end'] }, after: { quoteBoundaries: ['single'] } },
    ]);
  });

  it('같은 문장이 반복되면 서식까지 일치하는 문단을 유지한다', () => {
    const saved = '<p>웹에서 지원합니다.</p><blockquote><p>웹에서 지원합니다.</p></blockquote>';
    const candidate = '<blockquote><p>웹에서 지원합니다.</p></blockquote>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([
      { type: 'removed', before: { quoteBoundaries: [] } },
      { type: 'same', before: { quoteBoundaries: ['single'] } },
    ]);
  });

  it('같은 링크의 경계에서 공백만 옮겨지면 서식 변경으로 본다', () => {
    const saved = '<p>빠른<a href="/guide"> 안내 </a>후 돌아갑니다.</p>';
    const candidate = '<p>빠른 <a href="/guide">안내</a> 후 돌아갑니다.</p>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([{ type: 'format' }]);
  });

  it('링크 문구 안에서 줄바꿈이 나누던 단어를 합치면 실질 변경으로 본다', () => {
    const saved = '<p>지원 기기 <a href="/guide">웹<br>앱</a></p>';
    const candidate = '<p>지원 기기 <a href="/guide">웹앱</a></p>';
    expect(compareDescriptionBlocks(saved, candidate)).toMatchObject([
      { type: 'removed', before: { content: [{ text: '지원 기기 ' }, { text: '웹\n앱', url: '/guide' }] } },
      { type: 'added', after: { content: [{ text: '지원 기기 ' }, { text: '웹앱', url: '/guide' }] } },
    ]);
  });
});
