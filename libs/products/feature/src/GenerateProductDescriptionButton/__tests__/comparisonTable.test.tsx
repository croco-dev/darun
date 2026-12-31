import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { compareDescriptionBlocks } from '../compareDescriptionBlocks';
import { ComparisonBlock } from '../ProductDescriptionCandidateComparison';

afterEach(cleanup);

const table = (...cells: string[]) =>
  '<table><tbody><tr><th>요금제</th><th>오프라인</th><th>내보내기</th></tr>' +
  `<tr>${cells.map(cell => `<td>${cell}</td>`).join('')}</tr></tbody></table>`;
const types = (before: string, after: string) => compareDescriptionBlocks(before, after).map(({ type }) => type);

describe('소개의 표 비교', () => {
  it.each([
    ['값이 빈칸을 건너 다른 열로 옮겨진 표', table('무료', '', '지원'), table('무료', '지원', '')],
    [
      '빈칸이 합쳐진 칸으로 바뀐 표',
      table('무료', '', '지원'),
      table('무료', '지원').replace('<td>지원', '<td colspan="2">지원'),
    ],
    [
      '이미지가 다른 열로 옮겨진 표',
      table('무료', '', '<img src="/check.png" alt="지원">'),
      table('무료', '<img src="/check.png" alt="지원">', ''),
    ],
  ])('%s는 내용이 바뀐 것으로 표시한다', (_name, before, after) => {
    expect(types(before, after)).toEqual(['removed', 'added']);
  });

  it.each([
    ['굵기', table('무료', '', '<strong>지원</strong>')],
    ['머리글 칸', table('무료', '', '지원').replace('<td>무료</td>', '<th>무료</th>')],
  ])('%s만 바꾸면 서식 변경으로 표시한다', (_name, after) => {
    expect(types(table('무료', '', '지원'), after)).toEqual(['format']);
  });

  it('값이 놓인 행과 열, 빈칸과 이미지가 있는 칸을 구분해 보여 준다', () => {
    const html = table('무료', '', '지원 <img src="/check.png" alt="확인">').replace(
      '<tbody>',
      '<caption>요금 비교</caption><tbody>'
    );
    const [change] = compareDescriptionBlocks('', html);
    render(<ComparisonBlock block={change!.after} />);

    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(
      within(rows[0]!)
        .getAllByRole('columnheader')
        .map(cell => cell.textContent)
    ).toEqual(['요금제', '오프라인', '내보내기']);
    expect(
      within(rows[1]!)
        .getAllByRole('cell')
        .map(cell => cell.textContent)
    ).toEqual(['무료', '빈칸', '지원확인 · /check.png']);
    expect(screen.getByText('요금 비교')).toBeTruthy();
  });
});
