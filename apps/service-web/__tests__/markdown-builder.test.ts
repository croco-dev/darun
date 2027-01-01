import MarkdownIt from 'markdown-it';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import type { ComparisonLabelKey } from '../lib/compare/featureRows';
import {
  buildCategoryMarkdown,
  buildCompareMarkdown,
  buildHomeMarkdown,
  buildMagazineMarkdown,
  buildNotFoundMarkdown,
  buildProductAlternativesMarkdown,
  buildProductMarkdown,
  buildRankingMarkdown,
  escapeMarkdown,
  htmlToMarkdown,
  safeUrl,
} from '../lib/seo/markdown-builder';
import en from '../messages/en.json';
import ko from '../messages/ko.json';
import { contentHtml, contentMarkdown, mergedTableHtml, tableHtml } from './markdown-content.fixture';

describe('markdown-builder helpers', () => {
  describe('escapeMarkdown', () => {
    it('마크다운 제어 문자를 이스케이프한다', () => {
      const input = '[Notion](https://notion.so) #1 *cool* _fast_ `code`';
      const escaped = escapeMarkdown(input);
      expect(escaped).toBe('\\[Notion\\]\\(https://notion.so\\) \\#1 \\*cool\\* \\_fast\\_ \\`code\\`');
    });
  });

  describe('safeUrl', () => {
    it('http 및 https URL만 통과시킨다', () => {
      expect(safeUrl('https://darun.io')).toBe('https://darun.io/');
      expect(safeUrl('http://example.com/path')).toBe('http://example.com/path');
      expect(safeUrl('javascript:alert(1)')).toBeNull();
      expect(safeUrl('data:text/html,<script></script>')).toBeNull();
      expect(safeUrl('not-a-url')).toBeNull();
      expect(safeUrl(null)).toBeNull();
    });
  });

  describe('htmlToMarkdown', () => {
    it('머리글과 값의 열을 보존하고 셀 안의 파이프가 열을 나누지 않게 한다', () => {
      const rendered = new MarkdownIt({ html: true }).render(htmlToMarkdown(tableHtml));
      expect(rendered).toContain('<thead>\n<tr>\n<th>상품</th>\n<th>가격</th>\n</tr>\n</thead>');
      expect(rendered).toContain(
        '<tr>\n<td>A | B</td>\n<td><a href="https://example.com/price?currency=KRW%7CUSD&amp;plan=free">무료 | Free</a></td>\n</tr>'
      );
      expect(rendered).toContain('<tr>\n<td><code>A\\|B</code></td>\n<td>유료</td>\n</tr>');
    });

    it('첫 열 머리글과 병합 범위가 있는 표에서 셀의 위치와 문단을 함께 남긴다', () => {
      const rendered = new MarkdownIt({ html: true }).render(htmlToMarkdown(mergedTableHtml, 'ko'));
      expect(rendered).not.toContain('<table>');
      expect(rendered).toContain('<p>플랜 비교</p>');
      expect(rendered).toContain('<strong>행 1</strong>');
      expect(rendered).toContain('<strong>열 1 · 행 1–2 · 머리글</strong> 개인');
      expect(rendered).toContain(
        '<strong>열 2–3</strong></p>\n<p>무료</p>\n<p><a href="https://example.com/docs">월 1회</a></p>'
      );
      expect(rendered).toContain('<strong>행 2</strong>\n<ul>\n<li><strong>열 2</strong> 모바일</li>');
      expect(rendered).toContain('<strong>열 3</strong> 웹');
      expect(rendered).toContain('<strong>열 1 · 머리글</strong> 기업');
      expect(rendered).toContain('<strong>열 3</strong> 유료');
    });

    it('첫 열 머리글이 있는 직사각형 표에서 첫 행을 열 머리글로 바꾸지 않는다', () => {
      const html = '<table><tr><th>월간</th><td>무료</td></tr><tr><th>연간</th><td>유료</td></tr></table>';
      const rendered = new MarkdownIt().render(htmlToMarkdown(html));
      expect(rendered).not.toContain('<table>');
      expect(rendered).toContain(
        '<strong>Row 2</strong>\n<ul>\n<li><strong>Column 1 · Header</strong> 연간</li>\n<li><strong>Column 2</strong> 유료</li>'
      );
    });

    it('부호가 붙은 0 행 병합은 같은 행 그룹에서만 열을 차지한다', () => {
      const html =
        '<table><tbody><tr><th rowspan="-0" colspan="2">개인</th><td>웹</td></tr><tr><td>모바일</td></tr></tbody>' +
        '<tbody><tr><th>기업</th><td>연간</td></tr></tbody></table>';
      const rendered = new MarkdownIt().render(htmlToMarkdown(html, 'ko'));
      expect(rendered).toContain('<strong>열 1–2 · 행 1–2 · 머리글</strong> 개인');
      expect(rendered).toContain('<strong>행 2</strong>\n<ul>\n<li><strong>열 3</strong> 모바일</li>');
      expect(rendered).toContain('<strong>행 3</strong>\n<ul>\n<li><strong>열 1 · 머리글</strong> 기업</li>');
    });

    it('명시한 머리글의 위치를 보존하고 바닥글은 본문 뒤에 표시한다', () => {
      const html =
        '<table><thead><tr><th id="plan">플랜</th><th id="price">가격</th></tr></thead>' +
        '<tfoot><tr><th>합계</th><td>30달러</td></tr></tfoot>' +
        '<tbody><tr><td headers="price">10달러</td><td headers="plan">개인</td></tr></tbody></table>';
      const rendered = new MarkdownIt().render(htmlToMarkdown(html, 'ko'));
      expect(rendered).not.toContain('<table>');
      expect(rendered).toContain(
        '<strong>행 2</strong>\n<ul>\n<li><strong>열 1 · 연결된 머리글 행 1 열 2</strong> 10달러</li>'
      );
      expect(rendered).toContain('<strong>열 2 · 연결된 머리글 행 1 열 1</strong> 개인');
      expect(rendered).toContain('<strong>행 3</strong>\n<ul>\n<li><strong>열 1 · 머리글</strong> 합계</li>');
    });

    it('표 전체를 감싼 링크의 주소와 표의 행을 각각 읽을 수 있다', () => {
      const html =
        '<a href="https://example.com/plans"><div><table><tr><th>상품</th><th>가격</th></tr>' +
        '<tr><td>A</td><td>무료</td></tr></table></div></a>';
      const rendered = new MarkdownIt().render(htmlToMarkdown(html));
      expect(rendered).toContain('<a href="https://example.com/plans">https://example.com/plans</a>');
      expect(rendered).toContain('<tr>\n<td>A</td>\n<td>무료</td>\n</tr>');
    });

    it('행과 열 머리글의 방향 및 그룹 범위를 보존한다', () => {
      const html =
        '<table><colgroup span="2"></colgroup><colgroup span="2"></colgroup>' +
        '<thead><tr><th scope="colgroup" colspan="2">개인</th><th scope="colgroup" colspan="2">기업</th></tr>' +
        '<tr><th scope="col">월간</th><th scope="col">연간</th><th scope="col">무료</th><th scope="col">유료</th></tr></thead>' +
        '<tbody><tr><th scope="rowgroup">플랜</th><td>1명</td></tr><tr><th scope="row">팀</th><td>5명</td></tr></tbody>' +
        '<tbody><tr><th scope="rowgroup">계약</th><td>별도 문의</td></tr></tbody></table>';
      const rendered = new MarkdownIt().render(htmlToMarkdown(html, 'ko'));
      expect(rendered).toContain('<strong>열 1–2 · 열 그룹 머리글 열 1–2</strong> 개인');
      expect(rendered).toContain('<strong>열 3–4 · 열 그룹 머리글 열 3–4</strong> 기업');
      expect(rendered).toContain('<strong>열 1 · 열 머리글</strong> 월간');
      expect(rendered).toContain('<strong>열 1 · 행 그룹 머리글 행 3–4</strong> 플랜');
      expect(rendered).toContain('<strong>열 1 · 행 머리글</strong> 팀');
      expect(rendered).toContain('<strong>열 1 · 행 그룹 머리글 행 5</strong> 계약');
    });

    it('나란히 병합된 셀 가운데 먼저 끝난 열은 다음 행에서 다시 사용한다', () => {
      const html =
        '<table><tr><th rowspan="2">개인</th><th rowspan="3">무료</th><th rowspan="3">웹</th></tr>' +
        '<tr><td>연간</td></tr><tr><td>기업</td><td>월간</td></tr></table>';
      const rendered = new MarkdownIt().render(htmlToMarkdown(html, 'ko'));
      expect(rendered).toContain('<strong>행 2</strong>\n<ul>\n<li><strong>열 4</strong> 연간</li>');
      expect(rendered).toContain(
        '<strong>행 3</strong>\n<ul>\n<li><strong>열 1</strong> 기업</li>\n<li><strong>열 4</strong> 월간</li>'
      );
    });

    it('그림마다 이미지 바로 다음에 캡션과 출처를 둔다', () => {
      const html =
        '<figure data-editor-image=""><img src="https://example.com/search.png" alt="검색 화면"><figcaption><span>최근 검색어 확인</span> <small><a href="https://example.com/docs?a=1&amp;b=2">검색 안내</a></small></figcaption></figure>' +
        '<figure data-editor-image=""><img src="https://example.com/settings.png" alt=""><figcaption><small>설정 도움말</small></figcaption></figure>';
      expect(htmlToMarkdown(html)).toBe(
        '![검색 화면](https://example.com/search.png)\n\n최근 검색어 확인 [검색 안내](https://example.com/docs?a=1&amp;b=2)\n\n![](https://example.com/settings.png)\n\n설정 도움말'
      );
    });

    it('링크·이미지·시작 번호와 중첩 목록을 보존한다', () => {
      expect(htmlToMarkdown(contentHtml)).toBe(contentMarkdown);
    });

    it('독립 Markdown 파서가 링크·이미지와 실제 중첩 목록으로 읽는다', () => {
      const rendered = new MarkdownIt({ html: true }).render(htmlToMarkdown(contentHtml));
      expect(rendered).toContain('<a href="https://example.com/docs?a=1&amp;b=2"><strong>설명서</strong></a>');
      expect(rendered).toContain('<img src="https://example.com/screen.png" alt="검색 결과 화면">');
      expect(rendered).toContain('<ol start="3">\n<li>');
      expect(rendered).toContain('<ul>\n<li>환경 확인</li>\n</ul>\n</li>\n<li>');
    });

    it('HTML 줄바꿈과 코드 안의 HTML은 각각 줄바꿈과 코드로 읽힌다', () => {
      const markdown = htmlToMarkdown('<p>앞<br>뒤</p><pre><code>&lt;img src=x onerror=alert(1)&gt;</code></pre>');
      const rendered = new MarkdownIt({ html: true }).render(markdown);
      expect(rendered).toContain('앞<br>\n뒤');
      expect(rendered).toContain('<pre><code>&lt;img src=x onerror=alert(1)&gt;\n</code></pre>');
      expect(rendered).not.toContain('<img');
    });

    it('여러 문단의 인용과 코드 안의 공백·백틱을 보존한다', () => {
      const html =
        '<blockquote><p>첫 문단</p><p>다음 <code>a`b</code></p></blockquote><pre><code>one\n\n\n  ```two```\n</code></pre>';
      expect(htmlToMarkdown(html)).toBe('> 첫 문단\n>\n> 다음 ``a`b``\n\n````\none\n\n\n  ```two```\n````');
    });

    it.each([
      '<strong>모바일 앱(Android, iOS)</strong>과 웹',
      '<strong>“인용”</strong>은 <em>‘기울임’</em>도',
      '<strong>요금:</strong>무료',
      '<em>무료(베타)</em>입니다',
      '이<strong>(중요)</strong>는',
      '앱<em>“인용”</em>𠮷',
      '𠮷<strong>[필수]</strong>2단계',
      '<em><strong>시크릿 챗(Secret Chats)</strong></em>은',
      '글<em>앞<strong>“인용”</strong></em>은',
      '<strong>공식 <a href="https://example.com/">안내(영문)</a></strong>를',
      '<strong><code>run()</code></strong>을',
      '<span><strong>모두(전체)</strong></span><span>에게</span>',
      '<strong>가격(₩)</strong>₩100',
    ])('문장부호로 시작하거나 끝나고 글자와 붙은 강조도 Markdown 해석기가 그대로 읽는다: %s', html => {
      const rendered = new MarkdownIt().renderInline(htmlToMarkdown(`<p>${html}</p>`));
      expect(rendered).toBe(html.replace(/<\/?span>/g, ''));
    });

    it('글자로 끝나는 강조와 떨어져 있는 강조는 바꾸지 않는다', () => {
      expect(
        htmlToMarkdown(
          '<p><strong>무료</strong>입니다 <strong>앱(iOS)</strong> 과 <em>(베타)</em>, <b> 유료 </b>는</p>'
        )
      ).toBe('**무료**입니다 **앱\\(iOS\\)** 과 *\\(베타\\)*,  **유료** 는');
    });

    it('지원하지 않는 블록과 잘못 닫은 목록의 읽을 수 있는 내용을 유지한다', () => {
      expect(
        htmlToMarkdown(
          '<section><div>앞</div><div>뒤 &copy; &#x1f680;</div></section><ol start="9"><li>아홉<li>열</ol>'
        )
      ).toBe('앞\n\n뒤 © 🚀\n\n9. 아홉\n10. 열');
    });

    it('비허용 URL과 raw HTML·본문의 Markdown 주입을 출력하지 않는다', () => {
      const html =
        '<script>secret()</script><style>hidden</style><!--comment--><p><a href="jav&#x61;script:alert(1)">위험</a><img src="data:text/html,evil" alt="설명"></p><p>&lt;img src=x onerror=alert(1)&gt; [외부](javascript:alert(2))</p>';
      const markdown = htmlToMarkdown(html);
      expect(markdown).toContain('위험설명');
      expect(markdown).toContain('&lt;img src=x onerror=alert\\(1\\)&gt;');
      expect(markdown).toContain('\\[외부\\]\\(javascript:alert\\(2\\)\\)');
      expect(markdown).not.toMatch(/<|secret|hidden|comment|data:text|\]\(javascript/);
      const rendered = new MarkdownIt({ html: true }).render(markdown);
      expect(rendered).not.toMatch(/<(?:a|img|script|style)\b/);
      expect(rendered).toContain('&lt;img src=x onerror=alert(1)&gt;');
    });

    it('URL의 Markdown 구분자와 이미지 대체 텍스트를 이스케이프한다', () => {
      expect(
        htmlToMarkdown(
          '<a href="https://example.com/a(b)">[문서]</a><img src="https://example.com/p(x).png" alt="[화면] *원본*">'
        )
      ).toBe('[\\[문서\\]](https://example.com/a%28b%29)![\\[화면\\] \\*원본\\*](https://example.com/p%28x%29.png)');
    });

    it('목적지의 entity 모양 문자열도 원래 링크와 이미지 주소를 유지한다', () => {
      const markdown = htmlToMarkdown(
        '<a href="https://example.com/?q=&amp;copy;">문서</a><img src="https://example.com/?q=&amp;quot;" alt="화면">'
      );
      const rendered = new MarkdownIt({ html: true }).render(markdown);
      expect(rendered).toContain('href="https://example.com/?q=&amp;copy;"');
      expect(rendered).toContain('src="https://example.com/?q=&amp;quot;"');
    });

    it('백슬래시 뒤의 Markdown 문법도 링크가 아닌 원문으로 읽힌다', () => {
      const text = String.raw`C:\docs\[note](https://example.com/)`;
      const markdown = htmlToMarkdown(`<p>${text}</p>`);
      expect(new MarkdownIt({ html: true }).render(markdown)).toBe(`<p>${text}</p>\n`);
    });

    it.each([
      ['<code></code><code>&lt;img src=x onerror=alert(1)&gt;</code>', '&lt;img src=x onerror=alert(1)&gt;'],
      ['<code>&lt;img src=x onerror=alert(1)&gt;</code><code></code>', '&lt;img src=x onerror=alert(1)&gt;'],
      ['<code>a</code><code>`&lt;img src=x onerror=alert(1)&gt;</code>', 'a`&lt;img src=x onerror=alert(1)&gt;'],
      ['<code>`&lt;img src=x onerror=alert(1)&gt;</code><code>a</code>', '`&lt;img src=x onerror=alert(1)&gt;a'],
      [
        '<span><code>a</code></span><span><code>`&lt;img src=x onerror=alert(1)&gt;</code></span>',
        'a`&lt;img src=x onerror=alert(1)&gt;',
      ],
      [
        '<code>a</code><!-- omitted --><script>ignored()</script><code>`&lt;img src=x onerror=alert(1)&gt;</code>',
        'a`&lt;img src=x onerror=alert(1)&gt;',
      ],
      [
        '<code>a</code><a href="javascript:alert(2)"><code>`&lt;img src=x onerror=alert(1)&gt;</code></a>',
        'a`&lt;img src=x onerror=alert(1)&gt;',
      ],
    ])('인접 코드의 경계가 합쳐져도 HTML을 실행 문법으로 내보내지 않는다: %s', (html, expected) => {
      const rendered = new MarkdownIt({ html: true }).render(htmlToMarkdown(`<p>${html}</p>`));
      expect(rendered).toBe(`<p><code>${expected}</code></p>\n`);
      expect(rendered).not.toContain('<img');
    });

    it('연속된 명시적 줄바꿈을 모두 보존한다', () => {
      const rendered = new MarkdownIt({ html: true }).render(htmlToMarkdown('<p>앞<br><br><br>뒤</p>'));
      expect(rendered).toBe('<p>앞<br>\n<br>\n<br>\n뒤</p>\n');
    });

    it.each([
      '<h1><pre><code>&lt;img src=x onerror=alert(1)&gt;</code></pre></h1>',
      '<h2><div><pre><code>&lt;img src=x onerror=alert(1)&gt;</code></pre></div></h2>',
      '<h4><span><div><pre><code>&lt;img src=x onerror=alert(1)&gt;</code></pre></div></span></h4>',
    ])('제목 안에 잘못 중첩된 블록 코드도 HTML을 드러내지 않는다: %s', html => {
      const rendered = new MarkdownIt({ html: true }).render(htmlToMarkdown(html));
      expect(rendered).toBe('<h3><code>&lt;img src=x onerror=alert(1)&gt;</code></h3>\n');
    });

    it.each([
      ['<p>앞<br>===</p>', '<p>앞<br>\n===</p>'],
      ['<p>앞<br> = </p>', '<p>앞<br>\n=</p>'],
      ['<blockquote><p>앞<br>=====</p></blockquote>', '<p>앞<br>\n=====</p>'],
      ['<ul><li>앞<br>===</li></ul>', '<li>앞<br>\n===</li>'],
    ])('줄바꿈 뒤의 등호 줄을 제목 표시가 아닌 글자로 남긴다: %s', (html, expected) => {
      const rendered = new MarkdownIt().render(htmlToMarkdown(html));
      expect(rendered).toContain(expected);
      expect(rendered).not.toContain('<h1>');
    });

    it('글 중간의 등호는 그대로 둔다', () => {
      expect(htmlToMarkdown('<p>a=b, c == d</p>')).toBe('a=b, c == d');
    });

    it('제목 안의 줄바꿈이 제목을 끊지 않는다', () => {
      const rendered = new MarkdownIt().render(
        htmlToMarkdown('<h2>빠르게<br><strong>시작<br>하기</strong></h2><p>본문</p>')
      );
      expect(rendered).toBe('<h3>빠르게 <strong>시작 하기</strong></h3>\n<p>본문</p>\n');
    });

    it.each([
      ['<p><strong>장점 </strong>빠릅니다</p>', '<p><strong>장점</strong> 빠릅니다</p>'],
      ['<p>이 서비스는<em> 무료</em>입니다</p>', '<p>이 서비스는 <em>무료</em>입니다</p>'],
      ['<p><strong>요약<br></strong>설명</p>', '<p><strong>요약</strong><br>\n설명</p>'],
      ['<p>앞<strong> </strong>뒤</p>', '<p>앞 뒤</p>'],
    ])('강조 안쪽 가장자리의 공백이 별표를 드러내지 않는다: %s', (html, expected) => {
      expect(new MarkdownIt().render(htmlToMarkdown(html)).trim()).toBe(expected);
    });

    it('인라인 부모 안의 블록 코드를 코드와 원래 링크 목적지로 보존한다', () => {
      const html =
        '<h6><a href="https://example.com"><strong><pre><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></pre></strong></a></h6>';
      expect(new MarkdownIt({ html: true }).render(htmlToMarkdown(html))).toBe(
        '<h3><a href="https://example.com/"><strong><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></strong></a></h3>\n'
      );
    });

    it('HTML 태그를 적절한 마크다운 문법으로 변환한다', () => {
      const html = `
        <script>alert('xss')</script>
        <h3>주요 기능</h3>
        <p>이 서비스는 <strong>강력</strong>하고 <em>유용</em>합니다.</p>
        <ul>
          <li>첫 번째 항목</li>
          <li>두 번째 항목</li>
        </ul>
        <blockquote>추천 인용문</blockquote>
      `;
      const md = htmlToMarkdown(html);
      expect(md).not.toContain('<script>');
      expect(md).toContain('### 주요 기능');
      expect(md).toContain('**강력**');
      expect(md).toContain('*유용*');
      expect(md).toContain('* 첫 번째 항목');
      expect(md).toContain('* 두 번째 항목');
      expect(md).toContain('> 추천 인용문');
    });
  });
});

const plainDescription = '음악 서비스입니다.\n\n[멜론 차트] - 유명한 차트\n\n[이런 분께 추천해요]\n+ K-POP\n- 팟캐스트';
const plainDescriptionHtml =
  '<p>음악 서비스입니다.</p>\n<p>[멜론 차트] - 유명한 차트</p>\n<p>[이런 분께 추천해요]<br>\n+ K-POP<br>\n- 팟캐스트</p>';

describe('buildProductMarkdown', () => {
  it('회사·상품 외부 링크는 괄호와 쿼리를 포함한 주소 및 표시 문구를 보존한다', () => {
    const companyUrl = 'https://company.example/site)more';
    const titledUrl = 'https://product.example/docs)more';
    const untitledUrl = 'https://product.example/(terms)details)more?label=(pro)&encoded=%28plus%2B%29&copy;';
    const title = '[공식] <Pro>\u00a0&copy;';
    const md = buildProductMarkdown({
      locale: 'ko',
      product: {
        name: 'Editor',
        slug: 'editor',
        company: { name: 'Editor Labs', websiteUrl: companyUrl },
        links: [
          { title, url: titledUrl },
          { url: untitledUrl },
          { title: '제외할 링크', url: 'ftp://product.example/docs)more' },
        ],
      },
    });

    const inline = new MarkdownIt({ html: true }).parse(md, {}).flatMap(token => token.children ?? []);
    expect(inline.filter(token => token.type === 'link_open').map(token => token.attrGet('href'))).toEqual([
      companyUrl,
      titledUrl,
      untitledUrl,
    ]);
    expect(inline.filter(token => token.type === 'text').map(token => token.content)).toEqual(
      expect.arrayContaining([companyUrl, title, untitledUrl])
    );
    expect(md).not.toContain('제외할 링크');
  });

  it.each([
    ['ko', 'Tags: 생산성, 새 분류', ['공식 홈페이지', '문서', 'https://notion.example/unknown']],
    ['en', 'Tags: Productivity, 새 분류', ['Official Website', 'Documentation', 'https://notion.example/unknown']],
  ] as const)('%s 문서의 분류와 링크 이름은 상품 화면과 같다', (locale, tags, labels) => {
    const md = buildProductMarkdown({
      locale,
      product: {
        name: 'Notion',
        slug: 'notion',
        tags: [{ name: '생산성' }, { name: '새 분류' }],
        links: [
          { title: '공식 홈페이지', url: 'https://notion.example/', role: 'official' },
          { title: ' ', url: 'https://notion.example/help', role: 'documentation' },
          { title: '', url: 'https://notion.example/unknown', role: null },
        ],
      },
    });

    expect(md).toContain(tags);
    const inline = new MarkdownIt().parse(md, {}).flatMap(token => token.children ?? []);
    const links = inline.flatMap((token, index) => (token.type === 'link_open' ? [inline[index + 1].content] : []));
    expect(links).toEqual(labels);
  });

  it.each([
    ['공식 사이트', 'official', 'Official website'],
    ['토스 공식 사이트', 'official', 'Official website'],
    ['공식 사이트', null, '공식 사이트'],
    ['토스 공식 사이트', 'download', '토스 공식 사이트'],
    ['토스 공식 사이트 안내', 'official', '토스 공식 사이트 안내'],
  ] as const)('이름이 「%s」이고 역할이 %s인 링크는 영어 문서에 「%s」로 나온다', (title, role, label) => {
    const product = { name: '토스', slug: 'toss', links: [{ title, url: 'https://toss.example/', role }] };
    expect(buildProductMarkdown({ locale: 'en', product })).toContain(`- [${label}](https://toss.example/)`);
    expect(buildProductMarkdown({ locale: 'ko', product })).toContain(`- [${title}](https://toss.example/)`);
  });

  it('줄바꿈으로 쓴 소개를 화면처럼 문단과 줄로 나눈다', () => {
    const product = { name: '멜론', slug: 'melon', description: plainDescription };
    const rendered = new MarkdownIt().render(buildProductMarkdown({ locale: 'ko', product }));
    expect(rendered).toContain(`<h2>서비스 소개</h2>\n${plainDescriptionHtml}`);
  });

  it('treats localized product names and summaries as text', () => {
    const md = buildProductMarkdown({
      locale: 'en',
      product: { name: 'Editor <Pro>', slug: 'editor', summary: '<strong>Draft</strong> & preview' },
      alternatives: [{ name: 'Other <App>', slug: 'other', summary: '<em>Plain text</em>' }],
    });

    expect(md).toContain('# Editor &lt;Pro&gt;');
    expect(md).toContain('\n&lt;strong&gt;Draft&lt;/strong&gt; &amp; preview\n');
    expect(md).toContain('[Other &lt;App&gt;]');
    expect(md).toContain('&lt;em&gt;Plain text&lt;/em&gt;');
  });

  it('상품 정보와 canonical URL을 올바른 마크다운으로 구성한다', () => {
    const md = buildProductMarkdown({
      locale: 'ko',
      product: {
        name: '노션 (Notion)',
        slug: 'notion',
        summary: '올인원 생산성 도구',
        description: '<p>노션은 문서 작성을 돕습니다.</p>',
        publishedAt: new Date('2026-01-01T00:00:00Z'),
        features: [{ name: '위키 기능', emoji: '📚', summary: '팀 문서를 관리합니다.' }],
        company: {
          name: 'Notion Labs, Inc.',
          websiteUrl: 'https://www.notion.so',
        },
        links: [{ title: '공식 웹사이트', url: 'https://www.notion.so' }],
      },
      alternatives: [{ name: '옵시디언', slug: 'obsidian', summary: '로컬 기반 지식 관리' }],
    });

    expect(md).toContain('# 노션 \\(Notion\\)');
    expect(md).toContain('Canonical URL: https://www.darun.io/ko/products/notion');
    expect(md).toContain('## 서비스 소개');
    expect(md).toContain('## 주요 기능');
    expect(md).toContain('📚 **위키 기능**: 팀 문서를 관리합니다.');
    expect(md).toContain('## 대안 서비스');
    expect(md).toContain('[옵시디언](https://www.darun.io/ko/products/obsidian)');
    expect(md).toContain('## 회사 정보');
    expect(md).toContain('https://www.notion.so');
    expect(md).toContain('## 외부 서비스 링크');
    expect(md).toContain('최종 수정');
  });
});

describe('buildProductAlternativesMarkdown', () => {
  it.each([buildProductMarkdown, buildProductAlternativesMarkdown])('escapes editorial descriptions in %s', build => {
    const markdown = build({
      locale: 'en',
      product: { name: 'Figma', slug: 'figma' },
      alternatives: [
        {
          name: 'Penpot',
          slug: 'penpot',
          summary: 'Open source design',
          reason: '<example> & overview',
          difference: 'One workspace\n[Separate file](example)',
        },
        { name: 'Another product', slug: 'another' },
      ],
    });
    expect(markdown).toContain('**Why we picked it:** &lt;example&gt; &amp; overview');
    expect(markdown).toContain(String.raw`**How it differs:** One workspace \[Separate file\]\(example\)`);
    expect(markdown.match(/Why we picked it/g)).toHaveLength(1);
  });

  it('태그·기능·매거진 제목과 저자에 든 HTML 모양 글자를 태그로 내보내지 않는다', () => {
    const product = buildProductMarkdown({
      locale: 'ko',
      product: {
        slug: 'editor',
        name: 'Editor',
        tags: [{ name: '<video>' }],
        features: [{ name: '<dialog> 지원', summary: '<b>굵게</b> 표시' }],
      },
    });
    const magazine = buildMagazineMarkdown({
      locale: 'ko',
      magazine: { slug: 'html', title: '<details> 태그 쓰는 법', authorName: '<i>다런</i>' },
    });
    const rendered = new MarkdownIt({ html: true }).render(`${product}\n\n${magazine}`);
    expect(rendered).not.toMatch(/<(?:video|dialog|b|details|i)>/);
    expect(rendered).toContain('&lt;video&gt;');
    expect(rendered).toContain('<strong>&lt;dialog&gt; 지원</strong>: &lt;b&gt;굵게&lt;/b&gt; 표시');
    expect(rendered).toContain('<h1>&lt;details&gt; 태그 쓰는 법</h1>');
    expect(rendered).toContain('&lt;i&gt;다런&lt;/i&gt;');
  });

  it('대안 서비스 목록과 canonical URL을 생성한다', () => {
    const md = buildProductAlternativesMarkdown({
      locale: 'en',
      product: { name: 'Figma', slug: 'figma' },
      alternatives: [{ name: 'Penpot', slug: 'penpot', summary: 'Open source design' }],
    });

    expect(md).toContain('# Alternatives to Figma');
    expect(md).toContain('Canonical URL: https://www.darun.io/en/products/figma/alternatives');
    expect(md).toContain('[Penpot](https://www.darun.io/en/products/penpot)');
  });
});

describe('buildCategoryMarkdown', () => {
  it('관리자가 입력한 카테고리 이름을 두 위치에서 텍스트로 표시한다', () => {
    const md = buildCategoryMarkdown({
      locale: 'en',
      category: { slug: 'a-b', label: 'A & <b>B</b>' },
      products: [],
    });

    expect(md).toContain('# A &amp; &lt;b&gt;B&lt;/b&gt;');
    expect(md).toContain('in the A &amp; &lt;b&gt;B&lt;/b&gt; category.');
    expect(md).toContain('No services in this category.');
  });

  it('Markdown 문법 모양의 이름도 홈과 상세에서 그대로 표시한다', () => {
    const category = { slug: 'fixture', label: String.raw`1. A \~ &copy; <b>B</b> ~~C~~` };
    const renderer = new MarkdownIt({ html: true });
    const literalLabel = String.raw`1. A \~ &amp;copy; &lt;b&gt;B&lt;/b&gt; ~~C~~`;

    const home = renderer.render(buildHomeMarkdown({ locale: 'ko', categories: [category], featuredProducts: [] }));
    const detail = renderer.render(buildCategoryMarkdown({ locale: 'ko', category, products: [] }));

    expect(home).toContain(`<a href="https://www.darun.io/ko/categories/fixture">${literalLabel}</a>`);
    expect(detail).toContain(`<h1>${literalLabel}</h1>`);
    expect(detail).toContain(`<p>${literalLabel} 카테고리에 속한 서비스 목록입니다.</p>`);
  });

  it('카테고리 서비스 목록과 canonical URL을 생성한다', () => {
    const md = buildCategoryMarkdown({
      locale: 'ko',
      category: { slug: 'productivity', label: '생산성' },
      products: [{ name: '노션', slug: 'notion', summary: '협업 툴' }],
    });

    expect(md).toContain('# 생산성');
    expect(md).toContain('Canonical URL: https://www.darun.io/ko/categories/productivity');
    expect(md).toContain('[노션](https://www.darun.io/ko/products/notion)');
  });
});

describe('buildRankingMarkdown', () => {
  it('순위 목록과 canonical URL을 생성한다', () => {
    const md = buildRankingMarkdown({
      locale: 'ko',
      products: [
        { name: '서비스 1', slug: 'service-1', summary: '첫번째' },
        { name: '서비스 2', slug: 'service-2', summary: '두번째' },
      ],
    });

    expect(md).toContain('# 인기 서비스 순위');
    expect(md).toContain('Canonical URL: https://www.darun.io/ko/ranking');
    expect(md).toContain('1. [서비스 1](https://www.darun.io/ko/products/service-1)');
    expect(md).toContain('2. [서비스 2](https://www.darun.io/ko/products/service-2)');
  });
});

describe('buildHomeMarkdown', () => {
  it('홈페이지 마크다운을 올바르게 생성한다', () => {
    const md = buildHomeMarkdown({
      locale: 'ko',
      categories: [{ slug: 'ai', label: '인공지능' }],
      featuredProducts: [{ slug: 'chatgpt', name: 'ChatGPT', summary: '대화형 AI' }],
    });

    expect(md).toContain('# 다른(darun)');
    expect(md).toContain('https://www.darun.io/ko');
    expect(md).toContain('[인공지능](https://www.darun.io/ko/categories/ai)');
    expect(md).toContain('[ChatGPT](https://www.darun.io/ko/products/chatgpt)');
    expect(md).toContain('https://www.darun.io/ko/about');
  });
});

const emptyColumn = { officialUrl: null, features: [], fit: { recommend: [], regret: [] } };
const comparison = (locale: 'ko' | 'en') => {
  const t = createTranslator({ locale, messages: locale === 'en' ? en : ko, namespace: 'Compare' });
  return {
    locale,
    product1: { name: 'Notion', slug: 'notion', featureComparison: [] },
    product2: { name: 'Craft', slug: 'craft', featureComparison: [] },
    columns: [emptyColumn, emptyColumn] as const,
    formatLabel: (key: ComparisonLabelKey) => t(`table.${key}`),
    formatShared: (name: string) => t('table.sharedFeature', { name }),
  };
};

describe('buildCompareMarkdown', () => {
  it('두 상품의 비교 마크다운을 생성한다', () => {
    const md = buildCompareMarkdown({
      ...comparison('ko'),
      product1: { name: '노션', slug: 'notion', summary: '협업 툴' },
      product2: { name: '피그마', slug: 'figma', summary: '디자인 툴' },
    });

    expect(md).toContain('# 노션 vs 피그마');
    expect(md).toContain('Canonical URL: https://www.darun.io/ko/compare/notion/figma');
    expect(md).toContain('https://www.darun.io/ko/products/notion');
    expect(md).toContain('https://www.darun.io/ko/products/figma');
    expect(md).not.toContain('기능 비교');
    expect(md).not.toContain('불러오지 못했습니다');
  });

  it('두 서비스의 줄바꿈으로 쓴 소개를 문단과 줄로 나눈다', () => {
    const { product1, product2, ...rest } = comparison('ko');
    const md = buildCompareMarkdown({
      ...rest,
      product1: { ...product1, description: plainDescription },
      product2: { ...product2, description: plainDescription },
    });
    expect(new MarkdownIt().render(md).split(plainDescriptionHtml)).toHaveLength(3);
  });

  it('비교 기준이 없어도 어울리는 경우와 아쉬운 점, 등록된 기능을 화면처럼 나란히 싣는다', () => {
    const md = buildCompareMarkdown({
      ...comparison('ko'),
      columns: [
        {
          officialUrl: null,
          fit: { recommend: ['팀 문서를 | 한곳에', '자료 관리'], regret: ['처음엔 복잡함'] },
          features: [
            { id: 'n1', name: '공유', summary: '링크로 공유' },
            { id: 'n2', name: '데이터베이스', summary: null },
            { id: 'n3', name: '검색', summary: '문서 찾기' },
            { id: 'n4', name: '알림', summary: null },
          ],
        },
        {
          officialUrl: null,
          fit: { recommend: ['예쁜 문서'], regret: [] },
          features: [
            { id: 'c1', name: '공 유', summary: null },
            { id: 'c2', name: '찾기', summary: '문서 찾기' },
            { id: 'c3', name: '오프라인', summary: '연결 없이 편집' },
            { id: 'c4', name: '알림', summary: null },
          ],
        },
      ],
    });

    expect(md.slice(md.indexOf('## 어울리는 경우'))).toBe(`## 어울리는 경우

| Notion | Craft |
| --- | --- |
| 팀 문서를 \\| 한곳에<br>자료 관리 | 예쁜 문서 |

## 아쉬운 점

| Notion | Craft |
| --- | --- |
| 처음엔 복잡함 | 미확인 |

## 기능 비교

| 기능 | Notion | Craft |
| --- | --- | --- |
| **한쪽에만 등록된 기능**<br>이 사이트에 등록된 정보 기준이라, 빠진 기능이 실제로 없다는 뜻은 아닙니다. | **데이터베이스** | **오프라인** — 연결 없이 편집 |
| **둘 다 있는 기능 · 공유** | 링크로 공유 | 있음 |
| **둘 다 있는 기능 · 알림** | 있음 | 있음 |

### 그 밖에 둘 다 있는 기능

- **검색 / 찾기** — 문서 찾기`);
  });

  it('비교 기준에 나온 기능은 등록된 기능에서 되풀이하지 않는다', () => {
    const history = { criterionId: 'history', label: '버전 기록', definition: '이전 상태 확인' };
    const md = buildCompareMarkdown({
      ...comparison('ko'),
      product1: {
        name: 'Notion',
        slug: 'notion',
        featureComparison: [{ ...history, features: [{ id: 'n1', name: '페이지 기록', summary: null }] }],
      },
      product2: { name: 'Craft', slug: 'craft', featureComparison: [] },
      columns: [
        {
          ...emptyColumn,
          features: [
            { id: 'n1', name: '페이지 기록', summary: null },
            { id: 'n2', name: '공유', summary: null },
          ],
        },
        emptyColumn,
      ],
    });

    expect(md.slice(md.indexOf('## 기능 비교'))).toBe(`## 기능 비교

| 비교 기준 | Notion | Craft |
| --- | --- | --- |
| **버전 기록**<br>이전 상태 확인 | **페이지 기록** | 미확인 |

| 기능 | Notion | Craft |
| --- | --- | --- |
| **그 밖의 기능**<br>이 사이트에 등록된 정보 기준이라, 빠진 기능이 실제로 없다는 뜻은 아닙니다. | **공유** | 등록된 기능 없음 |`);
  });

  it.each([
    ['ko', '어울리는 경우, 아쉬운 점, 등록된 기능을 불러오지 못했습니다.', '## 어울리는 경우', '데이터베이스'],
    ['en', 'Could not load who each service suits, drawbacks, and listed features.', '## Good fit if', '데이터베이스'],
  ] as const)('한쪽 정보를 읽지 못한 %s 비교는 없는 기능처럼 쓰지 않고 알린다', (locale, notice, heading, feature) => {
    const read = {
      officialUrl: null,
      fit: { recommend: ['팀 문서'], regret: [] },
      features: [{ id: 'n2', name: '데이터베이스', summary: null }],
    };
    for (const columns of [
      [read, null],
      [null, read],
    ] as const) {
      const md = buildCompareMarkdown({ ...comparison(locale), columns });
      expect(md).toContain(notice);
      expect(md).not.toContain(heading);
      expect(md).not.toContain(feature);
    }
  });

  it('영어 비교는 영어 제목을 쓴다', () => {
    const md = buildCompareMarkdown({
      ...comparison('en'),
      columns: [
        {
          ...emptyColumn,
          fit: { recommend: ['Team docs'], regret: ['Complex'] },
          features: [{ id: 'n1', name: 'Share', summary: null }],
        },
        { ...emptyColumn, features: [{ id: 'c1', name: 'Share', summary: 'By link' }] },
      ],
    });
    expect(md).toContain('## Good fit if\n\n| Notion | Craft |\n| --- | --- |\n| Team docs | Unconfirmed |');
    expect(md).toContain('## Watch out for');
    expect(md).toContain('## Feature comparison\n\n| Features | Notion | Craft |');
    expect(md).toContain('| **In both · Share** | Available | By link |');
    expect(md).not.toMatch(/[가-힣]/);
  });
});

describe('buildMagazineMarkdown', () => {
  it('매거진 글 마크다운을 생성한다', () => {
    const md = buildMagazineMarkdown({
      locale: 'ko',
      magazine: {
        title: '2026 AI 트렌드',
        slug: 'ai-trends-2026',
        body: '<p>올해의 주요 변화입니다.</p>',
        authorName: '홍길동',
        publishedAt: '2026-01-01T00:00:00Z',
      },
    });

    expect(md).toContain('# 2026 AI 트렌드');
    expect(md).toContain('Canonical URL: https://www.darun.io/ko/magazines/ai-trends-2026');
    expect(md).toContain('Author: 홍길동');
    expect(md).toContain('올해의 주요 변화입니다.');
  });
});

describe('buildNotFoundMarkdown', () => {
  it('404 안내와 복구 링크(홈, 검색, 사이트맵, llms.txt)를 제공한다', () => {
    const md = buildNotFoundMarkdown({ locale: 'ko' });

    expect(md).toContain('# 페이지를 찾을 수 없습니다');
    expect(md).toContain('https://www.darun.io/ko');
    expect(md).toContain('https://www.darun.io/ko/search/product');
    expect(md).toContain('(https://www.darun.io/sitemap.xml)');
    expect(md).toContain('(https://www.darun.io/llms.txt)');
  });
});
