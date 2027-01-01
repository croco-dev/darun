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
  ['다른 곳에 제목 태그가 있으면', '<h2>소개</h2><p>[장점]<br>+ 항목</p>'],
  ['문단 밖에 글이 있으면', '머리말<p>[장점]<br>+ 항목</p>'],
  ['대괄호 제목이 없으면', '<p>장점<br>+ 항목</p>'],
])('HTML로 쓴 소개에서 %s 항목을 읽지 않는다', (_shape, html) => {
  expect(readDescriptionFit(html)).toEqual({ recommend: [], regret: [] });
});

const saved = markUpPlainProductDescription(toss);
const readToss = readDescriptionFit(toss);

it.each([
  [
    '첫 문단의 낱말을 굵게 하면',
    saved.replace('서비스, "토스"', '<strong>서비스</strong>, "토스"'),
    readToss.recommend,
    readToss.regret,
  ],
  [
    '제목과 항목에 서식과 링크를 넣으면',
    saved
      .replace('[이런 분께 추천해요]', '<strong>[이런 분께 추천해요]</strong>')
      .replace('간편한 송금', '<a href="https://toss.im"><em>간편한</em> 송금</a>'),
    readToss.recommend,
    readToss.regret,
  ],
  [
    '마지막 항목 뒤에 글머리를 쳐서 목록이 생기면',
    saved.replace('필요하다면</p><p>[고려', '필요하다면</p><ul><li><p>새 <b>항목</b></p></li></ul><p>[고려'),
    [...readToss.recommend, '새 항목'],
    readToss.regret,
  ],
  [
    '항목 사이에 글머리를 쳐서 뒤의 항목까지 목록에 들어가면',
    saved
      .replace('필요하다면<br>+ 자산', '필요하다면</p><ul><li><p>새 항목<br>+ 자산')
      .replace('필요하다면</p><p>[고려', '필요하다면</p></li></ul><p>[고려'),
    [readToss.recommend[0], '새 항목', readToss.recommend[1]],
    readToss.regret,
  ],
  [
    '목록 항목 둘이 합쳐져 한 항목에 문단이 둘 있으면',
    saved.replace('필요하다면</p><p>[고려', '필요하다면</p><ul><li><p>빠른 송금</p><p>새 항목</p></li></ul><p>[고려'),
    [...readToss.recommend, '빠른 송금', '새 항목'],
    readToss.regret,
  ],
  [
    '다음 항목 앞에서 Enter를 쳐서 문단이 나뉘면',
    saved.replace('<br>+ 자산', '<br></p><p>+ 자산'),
    readToss.recommend,
    readToss.regret,
  ],
  [
    '맺음말 뒤에 목록과 표를 더하면',
    `${saved}<ul><li><p>참고</p></li></ul><table><tbody><tr><td>+ 표</td></tr></tbody></table>`,
    readToss.recommend,
    readToss.regret,
  ],
])('줄바꿈으로 쓴 소개를 편집기에서 고칠 때 %s 모든 항목을 읽는다', (_edit, html, recommend, regret) => {
  expect(html).not.toBe(saved);
  expect(readDescriptionFit(html)).toEqual({ recommend, regret });
});

it('줄바꿈 소개에 저장할 때부터 서식이 있어도 항목을 글자로 읽는다', () => {
  expect(readDescriptionFit(toss.replace('간편한 송금', '<b>간편한</b> 송금'))).toEqual(readToss);
});

it.each([
  ['글머리 없이 나눈 문단', '<p>맺음말</p>'],
  ['항목과 글머리가 다른 문단', '<p>- Editor. 해람</p>'],
  ['빈 문단 뒤의 목록', '<p></p><ul><li>참고</li></ul>'],
  ['맺음말 뒤의 목록', '<p>맺음말</p><ul><li>참고</li></ul>'],
])('%s은 앞 제목의 항목으로 읽지 않는다', (_shape, following) => {
  expect(readDescriptionFit(`<p>[장점]<br>+ 항목</p>${following}`)).toEqual({ recommend: ['항목'], regret: [] });
});

it('글머리 없이 쓴 항목 사이에 목록이 생겨 뒤의 줄이 함께 들어가도 줄마다 항목 하나로 읽는다', () => {
  const html = '<p>[장점]<br>여러 도구를 묶음</p><ul><li><p>새 항목<br>자유롭게 고침</p></li></ul><p>맺음말</p>';
  expect(readDescriptionFit(html)).toEqual({ recommend: ['여러 도구를 묶음', '새 항목', '자유롭게 고침'], regret: [] });
});

it('목록 항목의 글은 제목이나 글머리처럼 보여도 그대로 읽는다', () => {
  const list = '<ul><li>-10도에서도 켜짐</li><li>[단점]</li><li>셋<ul><li>안쪽</li></ul></li><li></li></ul>';
  expect(readDescriptionFit(`<p>[장점]<br>소개</p>${list}`)).toEqual({
    recommend: ['소개', '-10도에서도 켜짐', '[단점]', '셋'],
    regret: [],
  });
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
  [
    '번역과 원문에 서로 다른 서식과 목록이 생겼을 때',
    (text: string) =>
      markUpPlainProductDescription(text).replace('<br>- Other options.', '<br>- <strong>Other</strong> options.'),
    (text: string) =>
      markUpPlainProductDescription(text).replace('<p>[고려', '<ul><li><p>새 항목</p></li></ul><p>[고려'),
  ],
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
