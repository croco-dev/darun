// @vitest-environment node

import { markUpPlainProductDescription } from '@darun/products-feature/description-text';
import { expect, it } from 'vitest';
import { readDescriptionFit } from './descriptionSections';

it('reads the points under the recommended and drawback headings as plain text', () => {
  const description =
    '<h2>Recommended if</h2><ul><li><p>You plan <strong>together</strong></p></li><li>Second</li></ul><p>Between</p>' +
    '<section data-description-section="caution"><h2>Limits</h2><p>Only on the web</p></section>';

  expect(readDescriptionFit(description)).toEqual({
    recommend: ['You plan together', 'Second'],
    regret: ['Only on the web'],
  });
});

it('has no points when the introduction is missing or has no such headings', () => {
  const empty = { recommend: [], regret: [] };
  expect(readDescriptionFit(null)).toEqual(empty);
  expect(readDescriptionFit('<h2>About</h2><ul><li>General</li></ul>')).toEqual(empty);
});

it.each([
  'Consistent design',
  'Console access',
  'Considerations',
  'Prospects',
  'Pros and cons',
  'Cons and pros',
  '장점과 단점',
  '추천 대상과 유의할 점',
  '이런 분께 추천하지 않습니다',
  '추천 대상이 아닌 경우',
  'Who should use something else',
  '단점을 보완하는 기능',
  '장점 - 단점',
  'Pros – Cons',
  'Pros-and-cons',
  '추천 대상 - 이런 분께는 추천하지 않습니다',
  'Recommended if you work alone',
  '아쉬운 점은',
])('leaves the points under "%s" out of both sides', heading => {
  expect(readDescriptionFit(`<h2>${heading}</h2><ul><li>Point</li></ul>`)).toEqual({ recommend: [], regret: [] });
});

it.each([
  ['Pros', 'recommend'],
  ['추천한다면 -', 'recommend'],
  ['추천한다면 - 환승하면서, 맛집 저장', 'recommend'],
  ['아쉽다면 – 요약은 요약이니까', 'regret'],
  ['Recommended if…', 'recommend'],
  ['이런 분께 추천합니다', 'recommend'],
  ['Cons:', 'regret'],
  ['Not recommended if', 'regret'],
  ['아쉬운 점', 'regret'],
] as const)('reads the points under "%s" as %s', (heading, side) => {
  expect(readDescriptionFit(`<h2>${heading}</h2><ul><li>Point</li></ul>`)[side]).toEqual(['Point']);
});

const toss = `누구나 쉽게 주고 받는 서비스, "토스"를 소개합니다.

[자산] - 소비와 금융 자산을 "한 눈에"

토스의 첫 화면은 홈입니다.

[이런 분께 추천해요]
+ 간편한 송금 서비스가 필요하다면
+ 자산관리도 함께 필요하다면

[고려가 필요해요]
- 체계적인 자산 관리가 필요하다면 다른 선택지가 있어요.
- 기존의 금융 앱을 완전히 대체할 수 있는 것은 아니예요.

일상적인 금융을 조금 더 간편하게 이용하고 싶다면, "토스"를 추천합니다.

2024년 8월 - Editor. 해람`;

it('reads the points under bracketed titles of an introduction written without HTML', () => {
  expect(readDescriptionFit(toss)).toEqual({
    recommend: ['간편한 송금 서비스가 필요하다면', '자산관리도 함께 필요하다면'],
    regret: [
      '체계적인 자산 관리가 필요하다면 다른 선택지가 있어요.',
      '기존의 금융 앱을 완전히 대체할 수 있는 것은 아니예요.',
    ],
  });
  expect(readDescriptionFit(toss.replace('추천해요]', '추천해요] - 편견 없는 내비게이션'))).toEqual(
    readDescriptionFit(toss)
  );
  expect(readDescriptionFit(toss.replaceAll('\n', '\r\n'))).toEqual(readDescriptionFit(toss));
});

it('reads bracketed pros and cons whose lines have no marker', () => {
  const gitlab = `GitLab은 DevOps 플랫폼입니다.

[장점]
올인원 플랫폼: 여러 도구를 사용할 필요가 없습니다.
오픈소스: 자유롭게 커스터마이징이 가능합니다.

[단점]
복잡한 초기 설정: 학습 곡선이 존재합니다.

DevOps 환경을 쉽게 구현하고자 하는 팀에게 적합합니다.`;
  const fow = `[장점]
사용자들 사이에서 검색 속도가 빠르다는 평이 있습니다.
[단점]
UI 디자인 측면에서 경쟁 사이트들보다 떨어집니다.`;

  expect(readDescriptionFit(gitlab)).toEqual({
    recommend: ['올인원 플랫폼: 여러 도구를 사용할 필요가 없습니다.', '오픈소스: 자유롭게 커스터마이징이 가능합니다.'],
    regret: ['복잡한 초기 설정: 학습 곡선이 존재합니다.'],
  });
  expect(readDescriptionFit(fow)).toEqual({
    recommend: ['사용자들 사이에서 검색 속도가 빠르다는 평이 있습니다.'],
    regret: ['UI 디자인 측면에서 경쟁 사이트들보다 떨어집니다.'],
  });
});

it('줄바꿈으로 쓴 소개를 편집기가 문단과 줄바꿈으로 저장해도 추천 대상과 주의할 점을 그대로 읽는다', () => {
  const saved = markUpPlainProductDescription(toss);
  expect(saved).toContain('<p>[이런 분께 추천해요]<br>+ ');
  expect(readDescriptionFit(saved)).toEqual(readDescriptionFit(toss));
  expect(readDescriptionFit('<p>[장점]<br>+ R&amp;D  팀\n모두<br></p><p>끝</p><p></p>')).toEqual({
    recommend: ['R&D 팀 모두'],
    regret: [],
  });
});

it.each([
  ['제목이 따로 한 문단이면', '<p>[장점]</p><p>+ 항목</p>'],
  ['제목 뒤에 목록이 있으면', '<p>[장점]<br>소개</p><ul><li>항목</li></ul>'],
  ['다른 곳에 제목 태그가 있으면', '<h2>소개</h2><p>[장점]<br>+ 항목</p>'],
  ['서식이 있는 글이면', '<p>[장점]<br>+ <strong>항목</strong></p>'],
  ['문단 밖에 글이 있으면', '머리말<p>[장점]<br>+ 항목</p>'],
  ['대괄호 제목이 없으면', '<p>장점<br>+ 항목</p>'],
])('HTML로 쓴 소개에서 %s 항목을 읽지 않는다', (_shape, html) => {
  expect(readDescriptionFit(html)).toEqual({ recommend: [], regret: [] });
});

it.each([
  '[자산]',
  '[공고 추천] - 관심 있는 분야의 공고만',
  '[장점과 단점]',
  '[이런 분께 추천하지 않습니다]',
  '[고려가 필요한 경우]',
  '이런 분께 [추천해요]',
  '[이런 분께 추천해요] 라고 말하고 싶은 서비스',
  '장점',
])('leaves the lines under "%s" out of both sides', title => {
  expect(readDescriptionFit(`${title}\n+ 항목`)).toEqual({ recommend: [], regret: [] });
});

it('reads a bracketed line of an HTML introduction as text, not as a title', () => {
  expect(readDescriptionFit('<p>[장점]</p><ul><li>Point</li></ul>')).toEqual({ recommend: [], regret: [] });
  expect(readDescriptionFit('<h2>고려가 필요해요</h2><ul><li>Point</li></ul>')).toEqual({ recommend: [], regret: [] });
});

const korean =
  '<h2>소개</h2><p>본문</p><h2>추천한다면 - 빠른 결제</h2><ul><li>한 번에 결제</li></ul><p>사이 글</p>' +
  '<h3>아쉽다면 - 설정</h3><ul><li>설정이 많음</li></ul>';
const english = (recommend: string, regret: string) =>
  `<h2>About</h2><p>Body</p><h2>${recommend}</h2><ul><li>Pay in one step</li></ul><p>Between</p>` +
  `<h3>${regret}</h3><ul><li>Many settings</li></ul>`;

it.each([
  ['Recommended if – Fast payment', 'Drawbacks – Settings'],
  ['If you want speed', 'Pros and cons'],
])('reads a translated introduction by the sections of its original when titled "%s" and "%s"', (recommend, regret) => {
  expect(readDescriptionFit(english(recommend, regret), korean)).toEqual({
    recommend: ['Pay in one step'],
    regret: ['Many settings'],
  });
});

it('reads a translated introduction without HTML by the bracketed titles of its original', () => {
  const translated = `[Assets] - At a glance

[Recommended for people like this]
+ If you need easy transfers

[Needs consideration]
- There are other options.

We recommend Toss.`;
  expect(readDescriptionFit(translated, toss)).toEqual({
    recommend: ['If you need easy transfers'],
    regret: ['There are other options.'],
  });
});

it.each([
  ['번역과 원문을 모두 편집기로 저장했을 때', markUpPlainProductDescription, markUpPlainProductDescription],
  ['원문만 편집기로 저장했을 때', (text: string) => text, markUpPlainProductDescription],
])('%s 줄바꿈으로 쓴 번역 소개를 원문의 제목 순서로 읽는다', (_state, saveTranslation, saveOriginal) => {
  const translated = '[Assets]\n\n[For people like this]\n+ Easy transfers\n\n[Needs consideration]\n- Other options.';
  expect(readDescriptionFit(saveTranslation(translated), saveOriginal(toss))).toEqual({
    recommend: ['Easy transfers'],
    regret: ['Other options.'],
  });
});

it('reads a translated introduction by its own titles when the original is unread or has another number of sections', () => {
  const translated = english('Recommended if', 'Drawbacks');
  const own = { recommend: ['Pay in one step'], regret: ['Many settings'] };
  expect(readDescriptionFit(translated, null)).toEqual(own);
  expect(readDescriptionFit(translated, '<h2>추천한다면</h2><ul><li>하나</li></ul>')).toEqual(own);
  expect(readDescriptionFit(translated, '제목 없는 소개')).toEqual(own);
});

it('leaves both sides empty when no title of the original names one', () => {
  expect(readDescriptionFit('<h2>Pros</h2><ul><li>Point</li></ul>', '<h2>소개</h2><ul><li>항목</li></ul>')).toEqual({
    recommend: [],
    regret: [],
  });
});
