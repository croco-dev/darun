import { describe, expect, it } from 'vitest';
import { compareDescriptionBlocks, compareDescriptionBlocksWithinBudget } from '../compareDescriptionBlocks';

describe('상품 소개 비교', () => {
  it('문구를 유지한 추천 상황을 유의점으로 바꾸거나 블록의 범위를 줄인 사실을 표시한다', () => {
    const before =
      '<section data-description-section="recommend"><h2>공유</h2><p>팀용</p></section><p>그 밖의 내용</p>';
    const after = '<section data-description-section="caution"><h2>공유</h2></section><p>팀용</p><p>그 밖의 내용</p>';
    const changes = compareDescriptionBlocksWithinBudget(before, after);
    expect(changes).toMatchObject([
      {
        type: 'format',
        before: { section: { label: '추천 상황', boundary: 'start' } },
        after: { section: { label: '유의점', boundary: 'single' } },
      },
      {
        type: 'format',
        before: { section: { label: '추천 상황', boundary: 'end' } },
      },
      { type: 'same' },
    ]);
    expect(changes?.[1].after?.section).toBeUndefined();
  });

  it.each([false, true])('긴 본문의 첫 문단을 끝으로 옮긴 부분만 표시한다 (반복 문단: %s)', repeated => {
    const moved = '<p>옮긴 문단</p>';
    const other = Array.from({ length: 1000 }, (_, index) => `<p>유지된 문단 ${repeated ? '' : index}</p>`).join('');
    const changes = compareDescriptionBlocksWithinBudget(moved + other, other + moved);
    expect(changes?.filter(change => change.type !== 'same')).toMatchObject([
      { type: 'removed', before: { content: [{ text: '옮긴 문단' }] } },
      { type: 'added', after: { content: [{ text: '옮긴 문단' }] } },
    ]);
  });

  it('반복 문단을 앞에 한 번 더 쓰면 그 문단의 추가만 표시한다', () => {
    const repeated = '<p>반복 설명</p>';
    const before = '<p>시작 안내</p>' + repeated.repeat(1000);
    expect(compareDescriptionBlocksWithinBudget(before, repeated + before)).toMatchObject([
      { type: 'added', after: { content: [{ text: '반복 설명' }] } },
    ]);
  });

  it('반복 문단 앞의 굵은 문장만 지우면 그 문장의 삭제만 표시한다', () => {
    const before = '<p><strong>반복 설명</strong></p>';
    const after = '<p>반복 설명</p>'.repeat(1000);
    expect(compareDescriptionBlocksWithinBudget(before + after, after)).toMatchObject([
      { type: 'removed', before: { markup: before } },
    ]);
  });

  it('문단 비교 범위를 넘으면 전체 원문 표시를 요청한다', () => {
    expect(compareDescriptionBlocksWithinBudget('<p>이전 본문</p>'.repeat(1000), '<p>다음 본문</p>'.repeat(1000))).toBe(
      null
    );
  });

  it('텍스트가 없어도 복원할 구분선과 빈 표를 표시한다', () => {
    expect(compareDescriptionBlocks('', '<hr><table><tr><td></td></tr></table>')).toMatchObject([
      { type: 'added', after: { kind: '구분선' } },
      { type: 'added', after: { kind: '표' } },
    ]);
  });

  it('긴 소개에서도 삭제한 문단과 바뀐 링크를 표시한다', () => {
    const context = Array.from({ length: 1001 }, (_, index) => `<p>설명 ${index}</p>`);
    const oldLink = '<ol><li><a href="https://example.test/old">안내</a></li></ol>';
    const newLink = '<ol><li><a href="https://example.test/new">안내</a></li></ol>';
    const before = [oldLink, ...context.slice(0, 500), '<p>삭제된 본문</p>', ...context.slice(500)].join('');
    const after = [newLink, ...context].join('');
    expect(compareDescriptionBlocksWithinBudget(before, after)?.filter(change => change.type !== 'same')).toMatchObject(
      [
        {
          type: 'removed',
          before: { list: { items: [{ content: [{ text: '안내', url: 'https://example.test/old' }] }] } },
        },
        {
          type: 'added',
          after: { list: { items: [{ content: [{ text: '안내', url: 'https://example.test/new' }] }] } },
        },
        { type: 'removed', before: { content: [{ text: '삭제된 본문' }] } },
      ]
    );
  });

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

  describe('AI 후보를 편집기에서 다시 저장했을 때', () => {
    const candidate = (ending: string) =>
      '<p>안내 <a href="https://example.test/guide" target="_blank" rel="noopener noreferrer">공식</a></p>\n' +
      '<ul><li>칸반 보드</li><li>문서 <a href="https://example.test/doc" target="_blank" rel="noopener noreferrer">보기</a>' +
      `<ul><li>하위 항목</li></ul></li></ul>\n<p>작은 팀에 ${ending}</p>`;
    const edited = (ending: string) =>
      '<p>안내 <a target="_blank" rel="noopener noreferrer" href="https://example.test/guide">공식</a></p>' +
      '<ul><li><p>칸반 보드</p></li><li><p>문서 <a target="_blank" rel="noopener noreferrer" href="https://example.test/doc">보기</a></p>' +
      `<ul><li><p>하위 항목</p></li></ul></li></ul><p>작은 팀에 ${ending}</p>`;

    it('고친 문장만 변경으로 표시한다', () => {
      expect(
        compareDescriptionBlocks(candidate('알맞습니다.'), edited('잘 맞습니다.')).filter(({ type }) => type !== 'same')
      ).toMatchObject([
        { type: 'removed', before: { content: [{ text: '작은 팀에 알맞습니다.' }] } },
        { type: 'added', after: { content: [{ text: '작은 팀에 잘 맞습니다.' }] } },
      ]);
    });

    it.each([
      ['목록 안의 글자 굵기', '칸반 보드', '<strong>칸반 보드</strong>'],
      [
        '링크를 여는 방식',
        'target="_blank" rel="noopener noreferrer" href="https://example.test/guide"',
        'href="https://example.test/guide"',
      ],
    ])('%s만 바꾸면 서식 변경으로 표시한다', (_name, from, to) => {
      const changes = compareDescriptionBlocks(candidate('좋습니다.'), edited('좋습니다.').replace(from, to));
      expect(changes.map(({ type }) => type).sort()).toEqual(['format', 'same', 'same']);
    });

    it('줄을 나눠 쓴 추천 상황 목록을 그대로 두면 유지로 표시한다', () => {
      const rendered =
        '<section data-description-section="recommend"><h2>이런 경우에 추천합니다</h2>\n<ul>\n' +
        '<li>송금이 잦은 사람 <a href="https://example.test/guide" target="_blank" rel="noopener noreferrer">안내</a></li>\n' +
        '<li>작은 팀<ul><li>다섯 명까지</li></ul></li>\n</ul></section>';
      const saved =
        '<section data-description-section="recommend"><h2>이런 경우에 추천합니다</h2><ul>' +
        '<li><p>송금이 잦은 사람 <a target="_blank" rel="noopener noreferrer" href="https://example.test/guide">안내</a></p></li>' +
        '<li><p>작은 팀</p><ul><li><p>다섯 명까지</p></li></ul></li></ul></section>';
      expect(compareDescriptionBlocks(rendered, saved).map(({ type }) => type)).toEqual(['same', 'same']);
    });

    it('링크 주소가 달라지면 내용 변경으로 표시한다', () => {
      const changes = compareDescriptionBlocks(
        candidate('좋습니다.'),
        edited('좋습니다.').replace('https://example.test/guide', 'https://example.test/new')
      );
      expect(changes.map(({ type }) => type)).toEqual(['removed', 'added', 'same', 'same']);
    });

    it('한 항목을 두 문단으로 나누면 변경으로 표시한다', () => {
      const split = '<ul><li><p>칸반</p><p>보드</p></li></ul>';
      expect(compareDescriptionBlocks('<ul><li>칸반 보드</li></ul>', split)).toMatchObject([{ type: 'format' }]);
    });
  });
});
