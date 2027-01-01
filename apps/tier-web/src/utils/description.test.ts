import { expect, it } from 'vitest';
import { summarizeDescription } from './description';

it('짧은 설명은 줄바꿈만 한 칸으로 바꿔 그대로 쓴다', () => {
  expect(summarizeDescription(' 첫 줄\n\n둘째 줄 ')).toBe('첫 줄 둘째 줄');
  expect(summarizeDescription('가'.repeat(120))).toBe('가'.repeat(120));
});

it.each([null, '', ' \n '])('내용이 없는 설명 %j은 요약도 없다', description => {
  expect(summarizeDescription(description)).toBeNull();
});

it.each(['👨‍👩‍👧‍👦', '🇰🇷', '👍🏽', '각'.normalize('NFD')])('자르는 자리에 걸린 %s를 쪼개지 않는다', character => {
  expect(summarizeDescription(`${'가'.repeat(119)}${character}끝`)).toBe(`${'가'.repeat(119)}${character}…`);
  expect(summarizeDescription(`${'가'.repeat(120)}${character}`)).toBe(`${'가'.repeat(120)}…`);
});
