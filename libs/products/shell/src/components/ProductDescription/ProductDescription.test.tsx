// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductDescription } from './ProductDescription';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'ko',
}));

describe('ProductDescription', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = undefined;
    }
    document.body.replaceChildren();
  });

  it('uses explicit block kinds and does not infer their boundaries from headings or lists', () => {
    const list = '<ul><li>Team<ul><li>Guest</li></ul></li></ul>';
    const description =
      '<section data-description-section="recommend"><h2>이럴 때 편리해요</h2><p>First</p>' +
      list +
      '<p>Second</p></section><p>Outside</p>' +
      '<section data-description-section="plain"><h2>장점이라는 제목</h2><p>Plain text</p></section>' +
      '<section data-description-section="caution"><h2>확인해 주세요</h2><p>Check permissions</p></section>';
    act(() => {
      root?.render(<ProductDescription.ViewComponent description={description} />);
    });

    const recommendation = container.querySelector('[data-highlight="recommend"]');
    expect(recommendation?.textContent).toBe('이럴 때 편리해요FirstTeamGuestSecond');
    expect(recommendation?.querySelector('ul')?.outerHTML).toBe(list);
    expect(container.querySelectorAll('[data-highlight="recommend"]')).toHaveLength(1);
    expect(container.querySelector('[data-highlight="regret"]')?.textContent).toBe('확인해 주세요Check permissions');
    expect(container.textContent).toContain('Outside장점이라는 제목Plain text');
  });

  it.each(['ul', 'ol'])('preserves mixed nested lists inside a highlighted %s', listTag => {
    const list = `<${listTag}><li>Parent<ol start="3"><li>Nested first</li><li>Nested second<ul><li>Deep child</li></ul></li></ol></li><li>Sibling</li></${listTag}>`;
    act(() => {
      root?.render(
        <ProductDescription.ViewComponent description={`<p>Intro</p><h2>추천한다면</h2>${list}<p>Conclusion</p>`} />
      );
    });

    const card = container.querySelector('[data-highlight="recommend"]');
    expect(card?.querySelector(listTag)?.outerHTML).toBe(list);
    expect(container.querySelectorAll('li')).toHaveLength(5);
    expect(container.querySelectorAll('li:not(ul > li):not(ol > li)')).toHaveLength(0);
    expect(card?.textContent).not.toContain('Conclusion');
    expect(container.textContent).toBe('Intro추천한다면ParentNested firstNested secondDeep childSiblingConclusion');
  });

  it('keeps a blockquote with a nested heading, rule and list intact', () => {
    const quote =
      '<blockquote><h3>Context</h3><p>Before</p><hr><ul><li>First</li><li>Second</li></ul><p>After</p></blockquote>';
    act(() => {
      root?.render(<ProductDescription.ViewComponent description={`<h2>Limitations</h2>${quote}<p>Outside</p>`} />);
    });

    const card = container.querySelector('[data-highlight="regret"]');
    expect(card?.querySelector('blockquote')?.outerHTML).toBe(quote);
    expect(card?.textContent).toBe('LimitationsContextBeforeFirstSecondAfter');
    expect(container.textContent).toBe('LimitationsContextBeforeFirstSecondAfterOutside');
  });

  it.each([
    ['<h2>추천한다면</h2>', 'recommend'],
    ['<h3>아쉽다면</h3>', 'regret'],
    ['<h2><strong>Recommended\nif</strong></h2>', 'recommend'],
    ['<h3>Things to<br>consider</h3>', 'regret'],
  ])('recognizes a top-level heading %s without losing content', (heading, color) => {
    act(() => {
      root?.render(
        <ProductDescription.ViewComponent
          description={`<p>Intro</p>${heading}<p>Details</p><ul><li>Item</li></ul><p>Outside</p>`}
        />
      );
    });

    const card = container.querySelector(`[data-highlight="${color}"]`);
    expect(card?.querySelector('h2,h3')?.outerHTML).toBe(heading);
    expect(card?.textContent).toContain('DetailsItem');
    expect(card?.textContent).not.toContain('Outside');
    expect(container.querySelectorAll('p')).toHaveLength(3);
    expect(container.querySelectorAll('li')).toHaveLength(1);
  });

  it.each(['Consistent design', 'Console access', 'Prospects', 'Prospering teams'])(
    'does not highlight "%s", which only starts with the letters of a label',
    title => {
      act(() => {
        root?.render(<ProductDescription.ViewComponent description={`<h2>${title}</h2><ul><li>Item</li></ul>`} />);
      });
      expect(container.querySelector('[data-highlight]')).toBeNull();
    }
  );

  it.each([
    ['Pros and highlights', 'recommend'],
    ['Cons:', 'regret'],
    ['장점은 이렇습니다', 'recommend'],
  ])('still highlights "%s"', (title, kind) => {
    act(() => {
      root?.render(<ProductDescription.ViewComponent description={`<h2>${title}</h2><ul><li>Item</li></ul>`} />);
    });
    expect(container.querySelector(`[data-highlight="${kind}"]`)).not.toBeNull();
  });

  it('ends an unlisted highlight at a top-level rule or the next heading', () => {
    act(() => {
      root?.render(
        <ProductDescription.ViewComponent description="<h2>Pros</h2><p>Benefit</p><hr><p>Outside</p><h3>Cons</h3><p>Tradeoff</p><h2>Summary</h2><p>End</p>" />
      );
    });

    expect(container.querySelector('[data-highlight="recommend"]')?.textContent).toBe('ProsBenefit');
    expect(container.querySelector('[data-highlight="regret"]')?.textContent).toBe('ConsTradeoff');
    expect(container.textContent).toBe('ProsBenefitOutsideConsTradeoffSummaryEnd');
    expect(container.querySelectorAll('hr')).toHaveLength(1);
  });

  it('preserves ordinary content and sanitizes unsafe markup before sectioning', () => {
    act(() => {
      root?.render(
        <ProductDescription.ViewComponent
          description={
            'Plain &amp; safe<p onclick="alert(1)">Text <a href="javascript:alert(1)">link</a></p><script>alert(1)</script><blockquote><h2>Pros</h2><p>Quoted</p></blockquote>'
          }
        />
      );
    });

    expect(container.textContent).toBe('Plain & safeText linkProsQuoted');
    expect(container.querySelector('script,[onclick],a[href]')).toBeNull();
    expect(container.querySelector('blockquote h2')?.textContent).toBe('Pros');
    expect(container.querySelector('[data-highlight="recommend"]')).toBeNull();
  });

  const plainDescription =
    '토스는 금융 앱입니다.\r\n\r\n[자산]\n+ 계좌를 모아 보는 분\n- 현금만 쓰는 분\n \n마지막 문단';
  const plainParagraphs = [
    '<p>토스는 금융 앱입니다.</p>',
    '<p>[자산]<br>+ 계좌를 모아 보는 분<br>- 현금만 쓰는 분</p>',
    '<p>마지막 문단</p>',
  ].join('');

  it('shows paragraphs and list lines of a description written only with line breaks', () => {
    act(() => root?.render(<ProductDescription.ViewComponent description={plainDescription} />));
    expect(container.innerHTML).toContain(plainParagraphs);
  });

  it('shows line breaks of plain text that is followed by usage conditions', () => {
    const conditions =
      '\n<!--darun:product-usage-conditions:v1-->\n<h2>사용 조건</h2><p>국내 전용</p>\n<!--/darun:product-usage-conditions:v1-->';
    act(() => root?.render(<ProductDescription.ViewComponent description={plainDescription + conditions} />));
    expect(container.innerHTML).toContain(plainParagraphs);
    expect(container.querySelector('h2')?.textContent).toBe('사용 조건');
  });

  it('sanitizes plain text after splitting it into paragraphs', () => {
    act(() =>
      root?.render(
        <ProductDescription.ViewComponent
          description={'첫 줄 &amp; <b\nonclick="alert(1)">강조</b>\n<a href="javascript:alert(1)">안내</a>'}
        />
      )
    );
    expect(container.innerHTML).toContain('<p>첫 줄 &amp; <b>강조</b><br><a>안내</a></p>');
  });

  it.each(['<h2>주요 기능</h2>\n<p>첫 줄\n둘째 줄</p>\n\n<ul><li>항목</li></ul>', '첫 줄<br>\n둘째 줄', '한 줄 소개'])(
    'keeps the markup of a description that is not divided by line breaks alone (%s)',
    description => {
      act(() => root?.render(<ProductDescription.ViewComponent description={description} />));
      const sections = container.querySelector('.max-w-3xl')!.firstElementChild!.children;
      expect([...sections].map(section => section.innerHTML).join('')).toBe(description);
    }
  );

  it('renders an editor-authored link in a section with its label and full destination', () => {
    act(() => {
      root?.render(
        <ProductDescription.ViewComponent description='<h2>Pros</h2><p>See <a target="_blank" rel="noopener noreferrer" href="https://example.org/help?os=ios&amp;from=guide"><strong>설치</strong> 가이드</a>.</p>' />
      );
    });

    const link = container.querySelector('[data-highlight="recommend"] a');
    expect(link?.getAttribute('href')).toBe('https://example.org/help?os=ios&from=guide');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link?.textContent).toBe('설치 가이드');
    expect(link?.querySelector('strong')?.textContent).toBe('설치');
  });

  it('separates concluding paragraphs and editor signature from the regret section', () => {
    const htmlWithByline = `
      <p>도입부 설명입니다.</p>
      <h2>주요 기능</h2>
      <p>기능 설명입니다.</p>
      <h2>추천한다면 -</h2>
      <ul>
        <li>생산성을 원하는 사용자</li>
      </ul>
      <h2>아쉽다면 -</h2>
      <ul>
        <li>무료 플랜 용량 제한</li>
      </ul>
      <p>총평: 그럼에도 불구하고 도입 가치가 충분합니다.</p>
      <p><em>2025년 9월 - Editor. DAO</em></p>
    `;

    act(() => {
      root?.render(<ProductDescription.ViewComponent description={htmlWithByline} />);
    });

    const regretCard = container.querySelector('[data-highlight="regret"]');
    expect(regretCard).not.toBeNull();
    expect(regretCard?.textContent).toContain('무료 플랜 용량 제한');
    expect(regretCard?.textContent).not.toContain('총평: 그럼에도 불구하고 도입 가치가 충분합니다.');
    expect(regretCard?.textContent).not.toContain('Editor. DAO');

    expect(container.textContent).toContain('총평: 그럼에도 불구하고 도입 가치가 충분합니다.');
    expect(container.textContent).toContain('2025년 9월 - Editor. DAO');
  });
});
