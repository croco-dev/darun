import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import {
  assertDocumentStructure,
  assertProductTranslationDocument,
  decodeHtml,
  encodeHtml,
  type HtmlCodecResult,
} from '../codecs/htmlPlaceholderCodec';

/** 번역문의 `{이름}`·`{숫자}`를 원문에서 그 값을 가린 자리표시로 바꾼다. 같은 값은 나온 순서대로 쓴다. */
function withTokens(encoded: HtmlCodecResult, translated: string): string {
  const remaining = [...encoded.placeholders];
  return translated.replace(/\{([^}]*)\}/g, (_match, value: string) => {
    const index = remaining.findIndex(([, original]) => original === value);
    if (index === -1) throw new Error(`원문에 ${value} 자리표시가 없습니다.`);
    return remaining.splice(index, 1)[0]![0];
  });
}

describe('Document placeholder fidelity', () => {
  it('translates section text while preserving the explicit kind and nested lists', () => {
    const source =
      '<section data-description-section="caution"><h2>도입 조건</h2><p>팀과 공유</p>' +
      '<ul><li>권한<ol><li>관리자</li></ol></li></ul></section><p>이어서</p>';
    const encoded = encodeHtml(source);
    const translated = decodeHtml(
      encoded.encodedText
        .replace('도입 조건', 'Before you start')
        .replace('팀과 공유', 'Share with your team')
        .replace('권한', 'Permissions')
        .replace('관리자', 'Administrator')
        .replace('이어서', 'Next'),
      encoded
    );
    expect(translated).toBe(
      '<section data-description-section="caution"><h2>Before you start</h2><p>Share with your team</p>' +
        '<ul><li>Permissions<ol><li>Administrator</li></ol></li></ul></section><p>Next</p>'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it('이미지별 캡션과 출처 이름을 번역하고 이미지와 출처 링크의 대응을 보존한다', () => {
    const source =
      '<figure data-editor-image=""><img src="/search.png" alt="검색 화면"><figcaption><span>최근 검색어 확인</span> <small><a href="https://example.com/search?a=1&amp;b=2">검색 안내</a></small></figcaption></figure>' +
      '<figure data-editor-image=""><img src="/settings.png" alt=""><figcaption><small>설정 도움말</small></figcaption></figure>' +
      '<figure data-editor-image=""><img src="/limits.png"><figcaption><small><a href="HTTPS://example.com/자료" data-image-default-credit="">이미지 출처</a></small></figcaption></figure>';
    const encoded = encodeHtml(source);
    const translated = decodeHtml(
      encoded.encodedText
        .replace('검색 화면', 'Search screen')
        .replace('최근 검색어 확인', 'Review recent searches')
        .replace('검색 안내', 'Search guide')
        .replace('설정 도움말', 'Settings help')
        .replace('이미지 출처', 'Image source'),
      encoded
    );
    expect(translated).toBe(
      '<figure data-editor-image=""><img src="/search.png" alt="Search screen"><figcaption><span>Review recent searches</span> <small><a href="https://example.com/search?a=1&amp;b=2">Search guide</a></small></figcaption></figure>' +
        '<figure data-editor-image=""><img src="/settings.png" alt=""><figcaption><small>Settings help</small></figcaption></figure>' +
        '<figure data-editor-image=""><img src="/limits.png"><figcaption><small><a href="HTTPS://example.com/자료" data-image-default-credit="">Image source</a></small></figcaption></figure>'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it('보호할 바이트를 그대로 유지하며 quoted >, comment, entity, brand, URL, 숫자와 리터럴을 번역하지 않는다', () => {
    const source =
      '<p data-note="a > b">한국어 Darun 42 &amp; ⟦HTML_0000⟧ <a href="https://example.com/a?x=1&y=2">링크</a><!-- comment > --></p>';
    const encoded = encodeHtml(source);
    expect(encoded.encodedText).toContain('한국어');
    expect(encoded.encodedText).not.toContain('Darun');
    // A random placeholder nonce may contain the same digits; the source number must stay protected.
    expect(encoded.encodedText).not.toMatch(/\b42\b/);
    expect(encoded.encodedText).not.toContain('&amp;');
    const translated = decodeHtml(encoded.encodedText.replace('한국어', 'Korean').replace('링크', 'Link'), encoded);
    expect(translated).toBe(
      '<p data-note="a > b">Korean Darun 42 &amp; ⟦HTML_0000⟧ <a href="https://example.com/a?x=1&y=2">Link</a><!-- comment > --></p>'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it('Markdown 중첩 목록, 인용, code와 link 목적지를 위치 정보로 보존한다', () => {
    const source =
      '> 인용\n>\n> - 목록\n>   1. 중첩 **강조** [링크](https://example.com/a "title > x")\n\n`literal 7` &copy;';
    const encoded = encodeHtml(source);
    const translated = decodeHtml(
      encoded.encodedText
        .replace('인용', 'Quote')
        .replace('목록', 'List')
        .replace('중첩', 'Nested')
        .replace('강조', 'Emphasis')
        .replace('링크', 'Link'),
      encoded
    );
    expect(translated).toBe(
      '> Quote\n>\n> - List\n>   1. Nested **Emphasis** [Link](https://example.com/a "title > x")\n\n`literal 7` &copy;'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it.each(['[안내][]', '[안내]'])(
    '%s의 표시 문구는 영어로 바꾸고 definition 이름과 실제 목적지는 별도로 보존한다',
    reference => {
      const source = `${reference} [본문][안내] ![대체][안내]\n\n[안내]: <https://example.com/docs?x=1&amp;y=2> "Guide"`;
      const encoded = encodeHtml(source);
      const translated = decodeHtml(
        encoded.encodedText.replace('안내', 'Directions').replace('본문', 'Article'),
        encoded
      );
      expect(translated).toBe(
        '[Directions][안내] [Article][안내] ![대체][안내]\n\n[안내]: <https://example.com/docs?x=1&amp;y=2> "Guide"'
      );
      expect(() => assertDocumentStructure(source, translated)).not.toThrow();
      // Explicit expected labels/identifier and independently parsed definition URL prove resolution,
      // rather than trusting a codec round-trip or merely checking nonempty output.
      expect(unified().use(remarkParse).parse(translated)).toMatchObject({
        children: [
          {
            children: [
              { type: 'linkReference', referenceType: 'full', identifier: '안내', children: [{ value: 'Directions' }] },
              { type: 'text', value: ' ' },
              { type: 'linkReference', referenceType: 'full', identifier: '안내', children: [{ value: 'Article' }] },
              { type: 'text', value: ' ' },
              { type: 'imageReference', identifier: '안내', alt: '대체' },
            ],
          },
          { type: 'definition', identifier: '안내', url: 'https://example.com/docs?x=1&y=2', title: 'Guide' },
        ],
      });
    }
  );

  it('혼용·공유 참조의 entity·escape·브랜드·숫자와 inline/HTML 링크·code literal을 보존한다', () => {
    const source =
      '[안내][] [안내] [본문][안내] [안내 &amp; 조건][] [안내\\!][] Darun 42 [본문](https://example.com/inline) <a href="https://example.com/html">본문</a> ![대체][] ![대체] `[안내][]`\n\n[안내]: https://example.com/a\n[안내 &amp; 조건]: https://example.com/b\n[안내\\!]: https://example.com/c\n[대체]: https://example.com/image.png\n\n```\n[안내][]\n```';
    const encoded = encodeHtml(source);
    const translated = decodeHtml(
      encoded.encodedText.replaceAll('안내', 'Guide').replaceAll('본문', 'Body').replaceAll('조건', 'Terms'),
      encoded
    );
    expect(translated).toBe(
      '[Guide][안내] [Guide][안내] [Body][안내] [Guide &amp; Terms][안내 &amp; 조건] [Guide\\!][안내\\!] Darun 42 [Body](https://example.com/inline) <a href="https://example.com/html">Body</a> ![대체][대체] ![대체][대체] `[안내][]`\n\n[안내]: https://example.com/a\n[안내 &amp; 조건]: https://example.com/b\n[안내\\!]: https://example.com/c\n[대체]: https://example.com/image.png\n\n```\n[안내][]\n```'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it('HTML code 안 참조는 literal로 남고 Markdown code 안 HTML은 뒤 본문·참조 번역을 막지 않는다', () => {
    const source = '<code>[안내][]</code> `[안내] <code>` 본문 [안내][]\n\n[안내]: https://example.com/a';
    const encoded = encodeHtml(source);
    const translated = decodeHtml(
      encoded.encodedText.replaceAll('안내', 'Directions').replaceAll('본문', 'Body'),
      encoded
    );
    expect(translated).toBe(
      '<code>[안내][]</code> `[안내] <code>` Body [Directions][안내]\n\n[안내]: https://example.com/a'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it.each([
    ['inline code', '본문 <code>안내</code> 더보기', 'Body <code>안내</code> More'],
    [
      '중첩 inline code와 공백',
      '본문 <code>  안내<span>중첩</span>\r\n\t리터럴 </code> 더보기',
      'Body <code>  안내<span>중첩</span>\r\n\t리터럴 </code> More',
    ],
    [
      'pre의 직접 text와 하위 wrapper',
      '<div>본문<pre>  안내\n<span>중첩\t리터럴 </span>\n</pre>더보기</div>',
      '<div>Body<pre>  안내\n<span>중첩\t리터럴 </span>\n</pre>More</div>',
    ],
  ])('%s의 literal은 숨기고 바깥 본문만 번역한다', (_kind, source, expected) => {
    const encoded = encodeHtml(source);
    expect(encoded.encodedText).toContain('본문');
    expect(encoded.encodedText).toContain('더보기');
    for (const literal of ['안내', '중첩', '리터럴']) expect(encoded.encodedText).not.toContain(literal);
    const translated = decodeHtml(
      encoded.encodedText.replaceAll('본문', 'Body').replaceAll('더보기', 'More').replaceAll('안내', 'Guide'),
      encoded
    );
    expect(translated).toBe(expected);
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it.each([
    ['escaped code pair', '\\<code> **번역 대상** \\</code>', '\\<code> **Translation target** \\</code>'],
    ['escaped pre pair', '\\<pre> **번역 대상** \\</pre>', '\\<pre> **Translation target** \\</pre>'],
    ['escaped opening code', '\\<code> **번역 대상** </code>', '\\<code> **Translation target** </code>'],
    ['escaped opening pre', '\\<pre> **번역 대상** </pre>', '\\<pre> **Translation target** </pre>'],
    ['escaped closing code', '<code> **번역 대상** \\</code>', '<code> **번역 대상** \\</code>'],
    ['escaped closing pre', '<pre> **번역 대상** \\</pre>', '<pre> **번역 대상** \\</pre>'],
    ['even backslashes', '\\\\<code> **번역 대상** </code>', '\\\\<code> **번역 대상** </code>'],
    ['odd backslashes', '\\\\\\<code> **번역 대상** \\</code>', '\\\\\\<code> **Translation target** \\</code>'],
  ])('%s는 Markdown이 해석한 실제 HTML 위치에서만 literal을 보호한다', (_kind, source, expected) => {
    const encoded = encodeHtml(source);
    expect(encoded.encodedText.includes('번역 대상')).toBe(expected.includes('Translation target'));
    const translated = decodeHtml(encoded.encodedText.replaceAll('번역 대상', 'Translation target'), encoded);
    expect(translated).toBe(expected);
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it('escaped 태그의 본문·강조·참조는 번역하고 혼용된 실제 HTML literal은 숨긴다', () => {
    const source =
      '\\<code> **본문** [안내][] \\</code> <code>  고정<span>하위</span>\r\n\t값 </code>\n\n\\<pre> [안내] 본문 \\</pre>\n\n<pre>  원문\n<span>리터럴</span> </pre>\n\n[안내]: <https://example.com/docs?x=1&amp;y=2> "Guide"';
    const encoded = encodeHtml(source);
    expect(encoded.encodedText).toContain('본문');
    expect(encoded.encodedText).toContain('안내');
    for (const literal of ['고정', '하위', '값', '원문', '리터럴']) expect(encoded.encodedText).not.toContain(literal);
    const translated = decodeHtml(
      encoded.encodedText.replaceAll('본문', 'Article').replaceAll('안내', 'Directions'),
      encoded
    );
    expect(translated).toBe(
      '\\<code> **Article** [Directions][안내] \\</code> <code>  고정<span>하위</span>\r\n\t값 </code>\n\n\\<pre> [Directions][안내] Article \\</pre>\n\n<pre>  원문\n<span>리터럴</span> </pre>\n\n[안내]: <https://example.com/docs?x=1&amp;y=2> "Guide"'
    );
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it.each(['```\n[안내] <code>\n```', '    [안내] <pre>'])(
    '%s의 HTML-looking text는 뒤 본문·참조 번역을 막지 않는다',
    literal => {
      const source = `${literal}\n\n본문 [안내][]\n\n[안내]: https://example.com/a`;
      const encoded = encodeHtml(source);
      const translated = decodeHtml(
        encoded.encodedText.replaceAll('본문', 'Body').replaceAll('안내', 'Directions'),
        encoded
      );
      expect(translated).toBe(`${literal}\n\nBody [Directions][안내]\n\n[안내]: https://example.com/a`);
      expect(() => assertDocumentStructure(source, translated)).not.toThrow();
    }
  );

  it('raw HTML block의 backslash는 Markdown escape가 아니며 script/style literal도 계속 보호한다', () => {
    const source = '<div>본문 \\<code>고정</code><script>실행금지</script><style>서식금지</style> 더보기</div>';
    const encoded = encodeHtml(source);
    for (const literal of ['고정', '실행금지', '서식금지']) expect(encoded.encodedText).not.toContain(literal);
    const translated = decodeHtml(encoded.encodedText.replaceAll('본문', 'Body').replaceAll('더보기', 'More'), encoded);
    expect(translated).toBe('<div>Body \\<code>고정</code><script>실행금지</script><style>서식금지</style> More</div>');
    expect(() => assertDocumentStructure(source, translated)).not.toThrow();
  });

  it.each([
    ['actual destination', '[Guide][안내]\n\n[안내]: https://example.com/changed\n[other]: https://example.com/a'],
    ['another definition', '[Guide][other]\n\n[안내]: https://example.com/a\n[other]: https://example.com/a'],
    ['lost reference', '[Guide]\n\n[안내]: https://example.com/a\n[other]: https://example.com/a'],
    ['new structure', '[**Guide**][안내]\n\n[안내]: https://example.com/a\n[other]: https://example.com/a'],
  ])('%s 손상은 영어 표시 문구를 허용해도 계속 거절한다', (_kind, translated) => {
    const source = '[안내][]\n\n[안내]: https://example.com/a\n[other]: https://example.com/a';
    expect(() => assertDocumentStructure(source, translated)).toThrow(/Markdown structure/);
  });

  it('동일 집합의 순서 변경, 중복, 누락과 알 수 없는 토큰을 거부한다', () => {
    const encoded = encodeHtml('<p>설명</p>');
    const [first, second] = encoded.tokenOrder;
    expect(() => decodeHtml(`${second}Text${first}`, encoded)).toThrow(/order mismatch/);
    expect(() => decodeHtml(`${first}Text${first}`, encoded)).toThrow();
    expect(() => decodeHtml('Text', encoded)).toThrow(/count mismatch/);
    expect(() => decodeHtml(`${encoded.encodedText}${first}`, encoded)).toThrow();
  });

  it('번역이 새 Markdown/HTML 구조를 주입하면 거부한다', () => {
    expect(() => assertDocumentStructure('일반 문장', '# Heading')).toThrow(/Markdown structure/);
    const encoded = encodeHtml('<p>문장</p>');
    expect(() => decodeHtml(encoded.encodedText + '<script>bad</script>', encoded)).toThrow(/introduced HTML/);
  });

  it.each([
    ['Markdown', assertDocumentStructure],
    ['상품 상세', assertProductTranslationDocument],
  ])('%s의 HTML 템플릿 안에서도 링크 대상과 구조를 유지한다', (_surface, assertStructure) => {
    const source = '<template>\n<a href="https://example.com/guide">안내</a>\n</template>';
    const translated = source.replace('안내', 'Guide');
    expect(() => assertStructure(source, translated)).not.toThrow();
    expect(() => assertStructure(source, translated.replace('/guide', '/different'))).toThrow(/structure/);
  });

  it.each([
    ['Markdown', assertDocumentStructure],
    ['상품 상세', assertProductTranslationDocument],
  ])('%s의 noscript 대체 콘텐츠에서도 링크 대상을 유지한다', (_surface, assertStructure) => {
    const source = '<div><noscript><a href="https://example.com/guide">안내</a></noscript></div>';
    const translated = source.replace('안내', 'Guide');
    expect(() => assertStructure(source, translated)).not.toThrow();
    expect(() => assertStructure(source, translated.replace('/guide', '/different'))).toThrow(/structure/);
  });

  it('상품 본문 교정은 내용과 링크 문구를 비우지 않으며 이미지 표현은 허용한다', () => {
    expect(() => assertProductTranslationDocument('<p>안내</p>', '<p> </p>')).toThrow(/structure/);
    expect(() => assertProductTranslationDocument('<a href="/guide">안내</a>', '<a href="/guide"> </a>')).toThrow(
      /structure/
    );
    expect(() => assertProductTranslationDocument('[안내](/guide)', '[ ](/guide)')).toThrow(/structure/);
    expect(() =>
      assertProductTranslationDocument('<img src="/guide.png" alt="안내">', '<img src="/guide.png" alt="Guide">')
    ).not.toThrow();
  });

  it.each(['<a href="/guide"><img src="/guide.png" alt="안내"></a>', '[![안내](/guide.png)](/guide)'])(
    '이미지만 있는 링크의 대체 문구는 번역할 수 있고 비울 수 없다',
    source => {
      expect(() => assertProductTranslationDocument(source, source.replace('안내', 'Guide'))).not.toThrow();
      expect(() => assertProductTranslationDocument(source, source.replace('안내', ''))).toThrow(/structure/);
      const decorative = source.replace('안내', '');
      expect(() => assertProductTranslationDocument(decorative, decorative)).not.toThrow();
    }
  );

  describe('Markdown code를 고친 상품 본문 교정', () => {
    it.each([
      ['inline code', '`npm install`로 설치', '`npm add` installs it'],
      ['fence', '설치\n\n```sh\nnpm install\n```', 'Install\n\n```sh\nnpm add\n```'],
      ['들여쓴 code', '설치\n\n    npm install', 'Install\n\n    npm add'],
      ['한글 code 옆의 명령', '`카카오톡`은 `npm install`', '`KakaoTalk` uses `npm add`'],
      ['한글 code를 비움', '`카카오톡` 안내', '`\u200b` guide'],
    ])('%s의 명령이나 이름이 달라지면 거절한다', (_name, source, translated) => {
      expect(() => assertProductTranslationDocument(source, translated)).toThrow('Translation changed Markdown');
    });

    it.each([
      ['code를 그대로 둔 번역', '`npm install`로 설치', '`npm install` installs it'],
      ['한글 서비스 이름', '`카카오톡`은 `npm install`', '`KakaoTalk` uses `npm install`'],
      ['들여쓴 한글 문장', '설명\n\n    이어지는 안내입니다.', 'Intro\n\n    More details follow.'],
      ['한글을 그대로 둔 code', '`카카오톡` 안내', '`카카오톡` guide'],
    ])('%s은 받는다', (_name, source, translated) => {
      expect(() => assertProductTranslationDocument(source, translated)).not.toThrow();
    });
  });

  it('문서의 들여쓰기 code block과 fence 본문은 placeholder로 숨겨져 원문 바이트로 복원한다', () => {
    const source = '한국어 설명\n\n    들여쓰기 코드 블록\n\n```\n펜스 코드\n```';
    const encoded = encodeHtml(source);
    // The document codec hides code content as immutable placeholders (plain fields bypass it).
    expect(encoded.encodedText).toContain('한국어');
    expect(encoded.encodedText).not.toContain('들여쓰기 코드 블록');
    expect(encoded.encodedText).not.toContain('펜스 코드');
    expect(decodeHtml(encoded.encodedText, encoded)).toBe(source);
  });

  it.each([
    ['2024년 8월 - Editor. 해람', '{August} {2024} - {Editor}. Haeram', 'August 2024 - Editor. Haeram'],
    [
      '2013년에 출시한 Notion은 문서를 만듭니다.',
      '{Notion}, launched in {2013}, creates documents.',
      'Notion, launched in 2013, creates documents.',
    ],
    [
      '<p>Google Drive에 Slack 파일을 저장합니다.</p>',
      '{<p>}Save {Slack} files to {Google Drive}.{</p>}',
      '<p>Save Slack files to Google Drive.</p>',
    ],
    [
      '<p>2024년 12월 5일에 <strong>3D</strong> 도면을 R&amp;D 팀 10명에게 공개했습니다.</p>',
      '{<p>}On December {5}, {2024}, {10} {R&amp;D} members got {<strong>}{3D}{</strong>} drawings.{</p>}',
      '<p>On December 5, 2024, 10 R&amp;D members got <strong>3D</strong> drawings.</p>',
    ],
    ['월 $10에 5GB를 씁니다.', 'Use {5GB} for {$10} a month.', 'Use 5GB for $10 a month.'],
  ])(
    '같은 문장 안에서 영문 이름·숫자의 자리와 날짜 표기를 영어 어순으로 바꾼다: %s',
    (source, translated, expected) => {
      const encoded = encodeHtml(source);
      const english = decodeHtml(withTokens(encoded, translated.replace('{August}', 'August')), encoded);
      expect(english).toBe(expected);
      expect(() => assertDocumentStructure(source, english)).not.toThrow();
    }
  );

  it.each([
    ['이름이 빠진 번역', '5명이 Slack을 씁니다.', '{5} people use it.'],
    ['숫자가 빠진 번역', '5명이 Slack을 씁니다.', 'People use {Slack}.'],
    ['숫자를 바꾼 번역', '5명이 Slack을 씁니다.', '10 people use {Slack}.'],
    ['달을 바꾼 번역', '2024년 8월에 출시했습니다.', 'Launched in July {2024}.'],
    ['달을 뺀 번역', '2024년 8월에 출시했습니다.', 'Launched in {2024}.'],
    ['다른 문장으로 옮긴 숫자', '무료는 5명입니다. 유료는 10명입니다.', 'Free is for {10}. Paid is for {5}.'],
    [
      '링크 뒤의 다른 문장으로 옮긴 숫자',
      '<p>5명입니다. <a href="/plan">요금</a>을 봅니다.</p>',
      '{<p>}People. {<a href="/plan">}Plan{</a>} {5}.{</p>}',
    ],
    ['다른 문단으로 옮긴 숫자', '<p>무료 5명</p><p>유료 10명</p>', '{<p>}Free {10}{</p><p>}Paid {5}{</p>}'],
    ['강조 밖으로 옮긴 이름', '<p><b>Slack</b> 파일</p>', '{<p><b>}Chat{</b>} {Slack} files{</p>}'],
    ['줄을 넘겨 옮긴 숫자', '무료 5명\n유료 10명', 'Free {10}{\n}Paid {5}'],
    [
      '링크 순서를 바꾼 번역',
      '<p><a href="/a">가</a> <a href="/b">나</a></p>',
      '{<p><a href="/a">}B{<a href="/b">}A{</a>} {</a></p>}',
    ],
    ['코드 순서를 바꾼 번역', '`첫째` 다음 `둘째`', '{`둘째`} after {`첫째`}'],
    [
      'URL 순서를 바꾼 번역',
      'https://a.example 다음 https://b.example',
      '{https://b.example} after {https://a.example}',
    ],
  ])('%s은 거절한다', (_kind, source, translated) => {
    const encoded = encodeHtml(source);
    expect(() => decodeHtml(encoded.encodedText, encoded)).not.toThrow();
    expect(() => decodeHtml(withTokens(encoded, translated), encoded)).toThrow(/mismatch|omitted a month/);
  });

  it.each([
    ['8월 1일부터 8월 5일까지', 'From August {1} to {5}'],
    ['5월과 9월', 'May and Sept.'],
    ['8월 행사', '8월 event'],
    ['2024년 1월 1일~3월 31일', 'January {1} to March {31}, {2024}'],
    ['1월~6월', 'January to June'],
    ['3월-5월', 'March–May'],
    ['5월/9월', 'May/September'],
    ['8~9월', 'August–September'],
    ['8 ~ 9월', 'August to September'],
    ['8·9월', 'August and September'],
    ['10-12월에 5명', '{5} people from October to December'],
    ['3～4월', 'March–April'],
    ['3∼4월', 'March to April'],
    ['7ㆍ8월', 'July and August'],
    ['7・8월', 'July and August'],
    ['7·8·9월', 'July, August, and September'],
    ['7 · 8월', 'July and August'],
    ['7‧8월', 'July and August'],
    ['7 ㆍ 8월', 'July and August'],
    ['3〜4월', 'March–April'],
    ['3 〜 4월', 'March to April'],
  ])('같은 달을 한 번만 쓰거나 약어로 쓴 번역도 받는다: %s', (source, translated) => {
    const encoded = encodeHtml(source);
    expect(() => decodeHtml(withTokens(encoded, translated), encoded)).not.toThrow();
  });

  it.each([
    ['8, 9월', 'September {8}'],
    ['8, 9월', 'Sept. {8}'],
    ['8, 9월', '{8} September'],
    ['8, 9월', '{8}th September'],
    ['8, 9월', 'the {8}th of September'],
    ['8, 9월', '{8} of September'],
    ['8, 9월 출시', '{8} September release'],
    ['8 - 9월', 'September {8}'],
    ['8과 9월', 'September {8}'],
    ['8 | 9월', 'September {8}'],
    ['8,9월', 'September {8,9}'],
    ['8/9월', 'September {8/9}'],
    ['7, 8, 9월', 'September {7}, {8}'],
    ['버전 8, 2024년 9월 출시', 'Released September {8}, {2024}'],
    ['8월에 5개 출시', 'Launched August {5}'],
    ['8월에 5개 출시', 'Launched {5} August.'],
    ['8월 3주차', 'August {3}'],
    ['3년 만에 8월 출시', 'Launched August {3}'],
    ['8월&nbsp;5개 출시', 'August{&nbsp;}{5} launches'],
    ['8월&#160;5개 출시', 'August{&#160;}{5}'],
    ['8월 &nbsp;5개 출시', 'August {&nbsp;}{5}'],
    ['8,&nbsp;9월', '{8}{&nbsp;}September'],
    ['<p>8월&nbsp;5개 출시</p>', '{<p>}August{&nbsp;}{5}{</p>}'],
  ])('날짜가 아닌 숫자를 달 이름에 붙여 날짜로 만들면 거절한다: %s → %s', (source, translated) => {
    const encoded = encodeHtml(source);
    expect(() => decodeHtml(encoded.encodedText, encoded)).not.toThrow();
    expect(() => decodeHtml(withTokens(encoded, translated), encoded)).toThrow(/into a date/);
  });

  it('같은 문장에 날과 값이 같은 수가 있으면 서로 자리를 바꿔 써도 받는다', () => {
    const encoded = encodeHtml('8월 5일에 5명이 씁니다');
    const [day, people] = encoded.tokenOrder;
    expect(decodeHtml(`On August ${people}, ${day} people use it`, encoded)).toBe('On August 5, 5 people use it');
  });

  it.each([
    ['2024년 8월', 'August {2024}'],
    ['24년 8월', 'August {24}'],
    ['8월 15일', '{15} August'],
    ['8월 15일', 'the {15}th of August'],
    ['8월 15일', 'Aug. {15}'],
    ['8월 1~5일', 'August {1} to {5}'],
    ['8월 1-5일', 'August {1-5}'],
    ['8월 15 ~ 20일', 'August {15} to {20}'],
    ['8월 1, 2, 3일', 'August {1}, {2}, and {3}'],
    ['8월 1부터 5일까지', 'From August {1} to {5}'],
    ['8월 15&nbsp;~&nbsp;20일', 'August {15}{&nbsp;}to{&nbsp;}{20}'],
    ['<p><b>8월 15</b>일</p>', '{<p><b>}August {15}{</b>}{</p>}'],
    ['**8월 15**일', '{**}August {15}{**}'],
    ['<p><b>8월, 24</b>년</p>', '{<p><b>}August {24}{</b>}{</p>}'],
    ['<p>8월 15 ~ <b>20</b>일</p>', '{<p>}August {15} to {<b>}{20}{</b>}{</p>}'],
    ['8월에 5명이 씁니다', 'In August, {5} people use it'],
    ['8월에 출시했습니다. 5명이 씁니다.', 'Launched in August. {5} people use it.'],
    ['8월 3주차', 'week {3} of August'],
    ['8월 3주 챌린지', 'August {3}-week challenge'],
    ['8월 50% 할인', 'August {50%} discount'],
    ['8월 행사 5개', '{5} August events'],
    ['8월 AI 앱 5개', '{5} August {AI} apps'],
    ['제3회 8월 모임', 'The {3}rd August meetup'],
    ['버전 5, 8월 출시', 'Version {5}, released in August'],
    ['버전 5, 8월 출시', 'Version {5}, August release'],
    ['앱 10 - 12월 인기', 'Top {10} apps - popular in December'],
    ['앱 10 - 12월 인기', 'App {10} - December hits'],
    ['8월&nbsp;15일', 'August{&nbsp;}{15}'],
    ['15일&nbsp;8월', '{15}{&nbsp;}August'],
    ['2024년&nbsp;8월', '{2024}{&nbsp;}August'],
    ['8월에&nbsp;5명이 씁니다', 'In August,{&nbsp;}{5} people use it'],
    ['8월&nbsp;3주 챌린지', 'August{&nbsp;}{3}-week challenge'],
    ['5개의&nbsp;8월 행사', '{5}{&nbsp;}August events'],
    ['8월 &amp; 5개 행사', 'August {&amp;} {5} events'],
    ['<p>8월</p><p>5명이 씁니다</p>', '{<p>}August{</p><p>}{5} people use it{</p>}'],
  ])('날과 연도, 달과 떨어진 숫자는 자연스러운 번역 그대로 받는다: %s → %s', (source, translated) => {
    const encoded = encodeHtml(source);
    expect(() => decodeHtml(withTokens(encoded, translated), encoded)).not.toThrow();
  });

  describe('만·억 단위로 쓴 수', () => {
    it.each([
      ['500만 명이 씁니다.', '5 million'],
      ['500만명', '5 million'],
      ['500만여 명', '5 million'],
      ['1만 원', '10,000'],
      ['1.5만 건의 리뷰', '15,000'],
      ['3만 5천 원을 냅니다', '35,000'],
      ['3만 5,000원', '35,000'],
      ['5천만 달러', '50 million'],
      ['1,250만 회', '12.5 million'],
      ['1억 명', '100 million'],
      ['1억 2,000만 명', '120 million'],
      ['12억 3,456만 원', '1,234,560,000'],
      ['30억 개', '3 billion'],
      ['1조 원', '1 trillion'],
      ['누적 2억 다운로드', '200 million'],
      ['500만 개가 등록됐습니다', '5 million'],
      ['100만 회가 넘는 실행', '1 million'],
      ['1만 달러로 시작', '10,000'],
      ['2만 달러가 듭니다', '20,000'],
    ])('%s의 수를 영어 단위로 바꿔 한 덩어리로 지킨다', (source, english) => {
      const encoded = encodeHtml(source);
      expect([...encoded.placeholders.values()]).toEqual([english]);
      expect(decodeHtml(withTokens(encoded, `It has {${english}} of them.`), encoded)).toBe(
        `It has ${english} of them.`
      );
      for (const wrong of ['It has 500 million of them.', `It has ${english} of them.`])
        expect(() => decodeHtml(wrong, encoded)).toThrow(/placeholder/);
    });

    const shownNumbers = (source: string) =>
      [...encodeHtml(source).placeholders.values()].filter(value => /\d/.test(value));

    it.each([
      ['1천500만 명', '15 million'],
      ['1천5백만 명', '15 million'],
      ['1천 5백만 명', '15 million'],
      ['1천500만명', '15 million'],
      ['2천5백3십만 명', '25.3 million'],
      ['1천50만 명', '10.5 million'],
      ['1천백만 명', '11 million'],
      ['3백50만 원', '3.5 million'],
      ['2십5만 원', '250,000'],
      ['1.5천만 명', '15 million'],
      ['1억 2천5백만 명', '125 million'],
      ['1억2천500만 명', '125 million'],
      ['1억 천만 명', '110 million'],
      ['1억 5백만 명', '105 million'],
      ['1조 2천5백억 원', '1.25 trillion'],
      ['1조 2,000억 3천만 원', '1,200,030,000,000'],
      ['3만 5천5백 원', '35,500'],
      ['3만 5천 500원', '35,500'],
      ['1억 2,345만 6,789명', '123,456,789'],
      ['3만 천 원', '31,000'],
      ['1만 50원', '10,050'],
      ['5천~1만 명', '10,000'],
      ['- 1억\n- 500만 명', '5 million'],
      ['* 1억\n* 500만 명', '5 million'],
      ['1억\n\n500만 명', '5 million'],
      ['1. 1억\n2. 500만 명', '5 million'],
      ['| 수 | 수 |\n|---|---|\n| 1억 | 500만 명 |', '5 million'],
      ['1억<br>500만 명', '5 million'],
      ['<b>500만</b> 명', '5 million'],
      ['<b>500</b>만 명 중 1천<b>개</b>, 1천500만<b> 명</b>', '15 million'],
    ])('%s는 천·백·십 묶음까지 한 수로 읽는다', (source, english) => {
      expect(shownNumbers(source).slice(-1)).toEqual([english]);
    });

    it.each([
      ['1천1500만 명', ['1', '1500']],
      ['1억 20000만 명', ['1', '20000']],
      ['1억 2.5만 명', ['1', '2.5']],
      ['1.5억 3000만 명', ['1.5', '3000']],
      ['1만 5천만 명', ['1', '5']],
      ['1만 2억 명', ['1', '2']],
      ['1.23456만 명', ['1.23456']],
      ['1,2345만 명', ['1,2345']],
      ['12,5천만 명', ['12,5']],
      ['1 억 2000만 명', ['1', '2000']],
      ['1억 2000 만 명', ['1', '2000']],
      ['1억  2000만 명', ['1', '2000']],
      ['1억&nbsp;2000만 명', ['1', '2000']],
      ['1억 이천만 명', ['1']],
      ['1억 이천500만 명', ['1', '500']],
      ['1억2천삼백만 명', ['1', '2']],
      ['이천500만 명', ['500']],
      ['이천 500만 명', ['500']],
      ['천5백만 명', ['5']],
      ['천 500만 명', ['500']],
      ['3만 이천 원', ['3']],
      ['1억 5천 명', ['1', '5']],
      ['1천~2천만 명', ['1', '2']],
      ['1,000~2,000만 명', ['1,000', '2,000']],
      ['제1조 1,000만 원', ['1', '1,000']],
      ['<p>1억 <b>2,000만</b> 명</p>', ['1', '2,000']],
      ['<p>1천<b>500만</b> 명</p>', ['1', '500']],
      ['<p><font color="red">1억</font> 2,000만 명</p>', ['1', '2,000']],
      ['1억 **2,000만** 명', ['1', '2,000']],
      ['1억 [2,000만](/a) 명', ['1', '2,000']],
      ['[1억](/a) 2,000만 명', ['1', '2,000']],
      ['[1억](/a "제목") 2,000만 명', ['1', '2,000']],
      ['[1억](/a_(b)) 2,000만 명', ['1', '2,000']],
      [`[1억](https://example.com/${'a'.repeat(5000)}) 2,000만 명`, ['1', '2,000']],
      [`<p>1억 <span style="${'a'.repeat(5000)}">2,000만</span> 명</p>`, ['1', '2,000']],
      ['<p>1억 <span title="가>나">2,000만</span> 명</p>', ['1', '2,000']],
      ['<p><s>1억</s> <ins>2,000만</ins> 명</p>', ['1', '2,000']],
      ['<p>1억<b> </b>2,000만 명</p>', ['1', '2,000']],
      ['1억 이천 다운로드', ['1']],
      ['1억 이천을 넘긴 사용자', ['1']],
      ['5천만 삼천 사용자', ['5']],
      ['1억\n2,000만 명', ['1', '2,000']],
      ['5백~1,000만 명', ['5', '1,000']],
      ['플랜 2만 3명까지 초대', ['2', '3']],
      ['다운로드 500만 3개 언어 지원', ['500', '3']],
      ['1,000만 15개국 회원', ['1,000', '15']],
    ])('한 수로 읽을 수 없는 %s는 일부만 바꾸지 않고 원문 숫자를 모두 남긴다', (source, numbers) => {
      expect(shownNumbers(source).filter(value => !/[<(]/.test(value))).toEqual(numbers);
    });

    it.each([' 명', '원대', ' 다운로드', '이 넘는 사용자', ''])(
      '묶음·단위·띄어쓰기를 섞어 쓴 수 뒤에 「%s」가 오면 전체를 맞게 바꾸거나 전혀 바꾸지 않는다',
      { timeout: 60_000 },
      ending => {
        const groups: Array<[string, number | null]> = [
          ['3', 3],
          ['25', 25],
          ['1500', 1500],
          ['1,500', 1500],
          ['1천', 1000],
          ['1천500', 1500],
          ['1천 500', 1500],
          ['1천5백', 1500],
          ['1천 5백', 1500],
          ['1천5백2십', 1520],
          ['1천5백23', 1523],
          ['1천2십3', 1023],
          ['5백', 500],
          ['5백20', 520],
          ['2십', 20],
          ['천', 1000],
          ['천5백', 1500],
          ['천오백', null],
          ['이천', null],
          ['이천500', null],
          ['1.5', 1.5],
          ['1.5천', 1500],
          ['1 500', null],
        ];
        const units: Array<[string, number]> = [
          ['조', 1e12],
          ['억', 1e8],
          ['만', 1e4],
          ['', 1],
        ];
        const failures: string[] = [];
        let converted = 0;
        const amounts: Array<{ source: string; amount: number | null }> = [];
        const check = (source: string, amount: number | null) => amounts.push({ source, amount });
        for (const [high, highScale] of units.slice(0, 3))
          for (const [first, firstValue] of groups) {
            const head = `${first}${high}`;
            const headValue = firstValue === null ? null : Math.round(firstValue * highScale);
            check(head, headValue);
            check(`${first} ${high}`, headValue);
            for (const [low, lowScale] of units)
              for (const [second, secondValue] of groups)
                for (const gap of ['', ' ', '&nbsp;']) {
                  const readable =
                    headValue !== null && secondValue !== null && lowScale < highScale && secondValue < 10_000;
                  check(
                    `${head}${gap}${second}${low}`,
                    readable ? Math.round(headValue + secondValue * lowScale) : null
                  );
                }
          }
        const shownAmounts = [
          ...encodeHtml(amounts.map(({ source }) => `<p>${source}${ending}</p>`).join('')).placeholders.values(),
        ]
          .join('\n')
          .split('</p>');
        for (const [index, { source, amount }] of amounts.entries()) {
          const shown = shownAmounts[index]!.split('\n').filter(value => /\d/.test(value));
          const untouched = source.match(/\d+(?:[.,]\d+)*/g) ?? [];
          if (JSON.stringify(shown) === JSON.stringify(untouched)) continue;
          converted++;
          const [digits, scale] = (shown[0] ?? '').replace(/,/g, '').split(' ');
          const value = Number(digits) * ({ trillion: 1e12, billion: 1e9, million: 1e6 }[scale ?? ''] ?? 1);
          if (shown.length !== 1 || amount === null || Math.round(value) !== amount)
            failures.push(`${source} → ${shown.join(' | ')}`);
        }
        expect(failures).toEqual([]);
        expect(converted).toBeGreaterThan(1000);
      }
    );

    it.each(['1천', '1천 ', '이천', ' 이천', '1,000', '1만 ', '1천원 '])(
      '%s가 길게 되풀이돼도 오래 걸리지 않는다',
      unit => {
        const startedAt = performance.now();
        encodeHtml(`1${unit.repeat(1000)}`);
        expect(performance.now() - startedAt).toBeLessThan(2000);
      }
    );

    it.each([
      ['1,000만 다운로드', '10 million'],
      ['1,000만이 넘는 사용자', '10 million'],
      ['5천만 사용자', '50 million'],
      ['1,000만여 다운로드', '10 million'],
      ['3백만 다운로드', '3 million'],
      ['1천500만 사용자', '15 million'],
      ['1억 2,000만 다운로드', '120 million'],
      ['1만원대', '10,000'],
      ['1만원대의 요금제', '10,000'],
      ['1만원대로 시작', '10,000'],
      ['1만원짜리 상품', '10,000'],
      ['1만 원씩 냅니다', '10,000'],
      ['3만 5천원대', '35,000'],
      ['5만 명씩', '50,000'],
      ['1만~2만원대', '20,000'],
      ['월 1만 원만 내면', '10,000'],
      ['3만원인 요금제', '30,000'],
      ['500만 명인 서비스', '5 million'],
      ['500만 명가량', '5 million'],
      ['500만 명쯤', '5 million'],
      ['3만 원보다 저렴', '30,000'],
      ['1만 원밖에 안 합니다', '10,000'],
      ['1만 2000명', '12,000'],
      ['1억 50원', '100,000,050'],
      ['1,000만~2,000만 사용자', '20 million'],
    ])('%s는 단위가 분명하므로 영어 수로 바꾼다', (source, english) => {
      expect(shownNumbers(source).slice(-1)).toEqual([english]);
    });

    it.each([
      ['버전 16만 회원에게 제공', ['16']],
      ['Windows 11만 지원', ['11']],
      ['500만 다운로드', ['500']],
      ['1.5만 다운로드', ['1.5']],
      ['2조 사용자', ['2']],
      ['1만 원대한 꿈', ['1']],
      ['1,000만족', ['1,000']],
      ['1,000만큼', ['1,000']],
      ['1,000만들기', ['1,000']],
    ])('%s는 만·조가 단위인지 확실하지 않아 숫자만 지킨다', (source, numbers) => {
      expect(shownNumbers(source)).toEqual(numbers);
    });

    it('범위의 양쪽에 단위가 있으면 세는 말이 없어도 양쪽 수를 바꾼다', () => {
      expect(shownNumbers('500만~1,000만 다운로드')).toEqual(['5 million', '10 million']);
      expect(shownNumbers('1,000만~2000만 다운로드')).toEqual(['10 million', '20 million']);
      expect(shownNumbers('3만~5만 다운로드')).toEqual(['30,000', '50,000']);
      expect(shownNumbers('1만~2만원대')).toEqual(['10,000', '20,000']);
    });

    it('범위의 양쪽 수를 각각 바꾼다', () => {
      const encoded = encodeHtml('<p>500만~1000만 명</p>');
      expect(decodeHtml(withTokens(encoded, '{<p>}{5 million} to {10 million} people{</p>}'), encoded)).toBe(
        '<p>5 million to 10 million people</p>'
      );
    });

    it.each([
      ['Windows 11만 지원합니다', ['Windows', '11']],
      ['Windows 11만 2개 기기 지원', ['Windows', '11', '2']],
      ['iOS 16만 명확히 지원', ['iOS', '16']],
      ['버전 11만 개선했습니다', ['11']],
      ['버전 16만 회원에게', ['16']],
      ['버전 16만 회의를 지원', ['16']],
      ['버전 11만 원본을 유지', ['11']],
      ['버전 11만 원가를 공개', ['11']],
      ['버전 11만 원만하게 동작', ['11']],
      ['버전 11만 원인 분석', ['11']],
      ['버전 11만 개인 사용자에게', ['11']],
      ['버전 11만 회로를 지원', ['11']],
      ['할인율 50%만 개별 적용', ['50%']],
      ['만 14세 이상 5명', ['14', '5']],
      ['약관 제1조', ['1']],
      ['3~5만 명', ['3', '5']],
      ['3개만 명시', ['3']],
    ])('단위가 아니거나 값을 정할 수 없는 %s는 원문 숫자를 그대로 지킨다', (source, numbers) => {
      expect([...encodeHtml(source).placeholders.values()].filter(value => /[\dA-Za-z]/.test(value))).toEqual(numbers);
    });
  });

  it('통화 기호와 단위가 붙은 금액은 한 덩어리로 옮겨 단위를 맞바꿀 수 없다', () => {
    const source = '매출은 $5M이고 가치는 $1.2B입니다.';
    const encoded = encodeHtml(source);
    expect([...encoded.placeholders.values()]).toEqual(['$5M', '$1.2B']);
    expect(decodeHtml(withTokens(encoded, 'Worth {$1.2B} with {$5M} in sales.'), encoded)).toBe(
      'Worth $1.2B with $5M in sales.'
    );
  });

  it.each([
    [
      '두 문장의 달을 맞바꿈',
      '<p>2024년 8월에 출시했습니다. 2025년 3월에 종료했습니다.</p>',
      '{<p>}Launched in March {2024}. Discontinued in August {2025}.{</p>}',
    ],
    [
      '숫자 뒤에 쓴 달을 맞바꿈',
      '2024년 8월에 출시했습니다. 2025년 3월에 종료했습니다.',
      'Launched in {2024} March. Discontinued in {2025} August.',
    ],
    [
      '두 문장에 반복된 달 하나를 뺌',
      '2024년 8월에 출시했습니다. 2025년 8월에 종료했습니다.',
      'Launched in August {2024}. Discontinued in {2025}.',
    ],
    [
      '숫자 없는 문장끼리 달을 맞바꿈',
      '8월에 출시했습니다. 3월에 종료했습니다.',
      'Launched in March. Discontinued in August.',
    ],
    [
      '숫자 없는 문장에 반복된 달 하나를 뺌',
      '8월에 출시했습니다. 8월에 종료했습니다.',
      'Launched in August. Discontinued later.',
    ],
    [
      '공백 entity로 나뉜 문장의 달을 맞바꿈',
      '<p>8월에 출시했습니다.&nbsp;3월에 종료했습니다.</p>',
      '{<p>}Launched in March.{&nbsp;}Discontinued in August.{</p>}',
    ],
    ['붙여 쓴 기간의 뒤쪽 달을 바꿈', '2024년 1월 1일~3월 31일', 'January {1} to April {31}, {2024}'],
    ['붙여 쓴 기간의 뒤쪽 달을 뺌', '2024년 1월 1일~3월 31일', 'January {1} to {31}, {2024}'],
    ['달 기간의 뒤쪽 달을 바꿈', '1월~6월', 'January to July'],
    ['달 기간의 뒤쪽 달을 뺌', '1월~6월', 'From January'],
    ['한 번만 월을 쓴 기간의 앞쪽 달을 바꿈', '8~9월', 'July–September'],
    ['한 번만 월을 쓴 기간의 뒤쪽 달을 뺌', '8·9월', 'August'],
    ['전각 물결표로 쓴 기간의 앞쪽 달을 바꿈', '3～4월', 'February–April'],
    ['아래아로 나열한 달의 앞쪽을 날짜로 바꿈', '7ㆍ8월', 'August 7'],
  ])('%s은 거절한다', (_kind, source, translated) => {
    const encoded = encodeHtml(source);
    expect(() => decodeHtml(encoded.encodedText, encoded)).not.toThrow();
    expect(() => decodeHtml(withTokens(encoded, translated), encoded)).toThrow(/month/);
  });

  it.each([
    [
      '2024년 8월에 출시했습니다. 2025년 3월에 종료했습니다.',
      'It launched in August {2024}. In March {2025}, it was discontinued.',
    ],
    ['8월에 출시했습니다. 3월에 종료했습니다.', 'It launched in August and was discontinued in March.'],
    ['8월과 9월에 5명이 씁니다. 9월에 끝납니다.', '{5} people use it in September and August. It ends in September.'],
    ['8월 1일부터 8월 5일까지입니다. 9월에 다시 엽니다.', 'From August {1} to {5}. It reopens in September.'],
    [
      '<p>팀은 <b>8월에</b> Slack 파일 10개를 옮겼습니다. 3월에 끝냅니다.</p>',
      '{<p>}The team moved {10} {Slack} files {<b>}in August{</b>}. It ends in March.{</p>}',
    ],
  ])('문장마다 제 달이 있으면 한 문장 안의 어순은 자유롭다: %s', (source, translated) => {
    const encoded = encodeHtml(source);
    expect(() => decodeHtml(withTokens(encoded, translated), encoded)).not.toThrow();
  });

  describe('문장 경계', () => {
    function swapNumbers(source: string) {
      const encoded = encodeHtml(source);
      expect(decodeHtml(encoded.encodedText, encoded)).toBe(source);
      const [first, second] = ['5', '10'].map(
        value => [...encoded.placeholders].find(([, original]) => original === value)![0]
      );
      const swapped = encoded.encodedText.replace(/⟦HTML_[^⟧]*⟧/g, token =>
        token === first ? second! : token === second ? first! : token
      );
      return () => decodeHtml(swapped, encoded);
    }

    it.each([
      '무료는 5명입니다. 유료는 10명입니다.',
      '무료는 5명입니다.\u00a0유료는 10명입니다.',
      '<p>무료는 5명입니다.&nbsp;유료는 10명입니다.</p>',
      '<p>무료는 5명입니다.&#160;유료는 10명입니다.</p>',
      '<p>무료는 5명입니다.&#xa0;유료는 10명입니다.</p>',
      '<p>무료는 5명입니다.&#x00A0;유료는 10명입니다.</p>',
      '<p>무료는 5명입니다.&ensp;유료는 10명입니다.</p>',
      '<p>무료는 5명일까요?&nbsp;유료는 10명입니다.</p>',
      '<p>&quot;무료는 5명입니다.&quot; 유료는 10명입니다.</p>',
      '<p>&ldquo;무료는 5명입니다.&rdquo;&nbsp;유료는 10명입니다.</p>',
      '<p>&#8216;무료는 5명입니다.&#8217; 유료는 10명입니다.</p>',
      '“무료는 5명입니다.” 유료는 10명입니다.',
      '「무료는 5명입니다.」 유료는 10명입니다.',
      '(무료는 5명입니다.) 유료는 10명입니다.',
      '무료는 5명입니다.(유료는 10명입니다.)',
      '무료는 5명입니다.[유료는 10명입니다.]',
      '무료는 5명입니다.“유료는 10명입니다.”',
      '무료는 5명입니다.‘유료는 10명입니다.’',
      '무료는 5명입니다.「유료는 10명입니다.」',
      '무료는 5명입니다."유료는 10명"입니다.',
      '"무료는 5명입니다.""유료는 10명입니다."',
      '<p>무료는 5명입니다.&ldquo;유료는 10명입니다.&rdquo;</p>',
      '<p>무료는 5명입니다.&quot;유료는 10명&quot;입니다.</p>',
      '무료는 5명입니다.\\(유료는 10명입니다.\\)',
      '무료는 5명입니다.유료는 10명입니다.',
      '5명입니다.iPhone은 10명입니다.',
      '무료는 5명입니다\\. 유료는 10명입니다.',
      '무료는 5명입니다\\.유료는 10명입니다.',
    ])('나뉜 문장 사이에서 숫자를 맞바꾸면 거절한다: %s', source => {
      expect(swapNumbers(source)).toThrow(/order mismatch/);
    });

    it.each([
      '5명이 v1.2 앱을 10번 씁니다.',
      '5명이 Node.js 앱을 10번 씁니다.',
      '5명이 3.5점을 10번 줬습니다.',
      '5명이 example.com에 10번 갔습니다.',
      '5명이 1.234.567원을 10번 냈습니다.',
      '<p>5명이 v1.2&nbsp;앱을 10번 씁니다.</p>',
      '<p>5명이&nbsp;앱을 &ldquo;10번&rdquo; 씁니다.</p>',
      '5명이 Apple Inc. 앱을 10번 씁니다.',
      '5명이 Apple Inc.(미국) 앱을 10번 씁니다.',
      '5명이 No. 1 앱을 10번 씁니다.',
      '5명이 Apple Inc\\. 앱을 10번 씁니다.',
      '5명이 “편합니다.”라고 10번 말했습니다.',
      '5명이 "편합니다."라고 10번 말했습니다.',
      '<p>5명이 &quot;편합니다.&quot;라고 10번 말했습니다.</p>',
      "5명이 '편합니다.'라고 10번 말했습니다.",
      '5명이 (무료입니다.)를 10번 봤습니다.',
      '5명이 가.나.다 순서로 10번 씁니다.',
      '5명이 메모(문서)를 10번 씁니다.',
    ])('한 문장 안에서는 숫자의 자리를 바꾼 어순을 받는다: %s', source => {
      expect(swapNumbers(source)).not.toThrow();
    });
  });

  it.each([
    '가. ',
    '8월 ',
    '5.',
    '.',
    '("',
    '.)',
    '&nbsp;',
    '.&quot;',
    'a.',
    'a&',
    '$1,',
    '"',
    "'",
    '⟦',
    '[',
    '1~',
    '1·',
    '8월~',
    '8월. 5 ',
  ])('%j를 반복한 긴 본문도 1초 안에 처리한다', unit => {
    const source = `가${unit.repeat(Math.ceil(1_400 / unit.length))}`;
    const startedAt = performance.now();
    const encoded = encodeHtml(source);
    expect(decodeHtml(encoded.encodedText, encoded)).toBe(source);
    expect(performance.now() - startedAt).toBeLessThan(1_000);
  });

  it('월요일·월드·기간과 버전 숫자는 날짜로 보지 않고 숫자를 그대로 보호한다', () => {
    const source = '1월요일 2월드 3월간 v1.8월 2024.8월 2024-9월 3.7~8월 13~9월 1~2월드';
    const encoded = encodeHtml(source);
    expect(encoded.encodedText).not.toMatch(/\d월/);
    expect(decodeHtml(encoded.encodedText, encoded)).toBe(source);
  });

  describe('상품 소개에서 서비스 이름을 강조한 code', () => {
    const koreanCode = { koreanCode: true };

    it.each([
      [
        'HTML 문단',
        '<p>오늘은 메신저, <code>카카오톡</code>을 <code>npm install</code>로 소개합니다.</p>',
        '<p>Today: <code>KakaoTalk</code> with <code>npm install</code>.</p>',
      ],
      [
        'Markdown 문단',
        '오늘은 메신저, <code>카카오톡</code>을 `설치 명령`으로 소개합니다.',
        'Today: <code>KakaoTalk</code> with `설치 명령`.',
      ],
      [
        '서식이 든 이름',
        '<p>메신저 <code class="name"><b>카카오톡</b> 비즈니스</code></p>',
        '<p>Messenger <code class="name"><b>KakaoTalk</b> Business</code></p>',
      ],
    ])('%s의 한글 이름을 번역하고 태그와 영문 명령은 유지한다', (_kind, source, expected) => {
      const encoded = encodeHtml(source, koreanCode);
      expect(encoded.encodedText).toContain('카카오톡');
      for (const literal of ['npm', '설치 명령']) expect(encoded.encodedText).not.toContain(literal);
      const translated = decodeHtml(
        encoded.encodedText
          .replace('오늘은 메신저, ', 'Today: ')
          .replace('을 ', ' with ')
          .replace(/(으)?로 소개합니다/, '')
          .replace('메신저', 'Messenger')
          .replace('카카오톡', 'KakaoTalk')
          .replace('비즈니스', 'Business'),
        encoded
      );
      expect(translated).toBe(expected);
      expect(() => assertDocumentStructure(source, translated, koreanCode)).not.toThrow();
      expect(() => assertProductTranslationDocument(source, translated)).not.toThrow();
    });

    it.each([
      ['pre 안의 글자', '<pre>카카오톡</pre>', '<pre>KakaoTalk</pre>'],
      ['pre 안의 code 글자', '<pre><code>카카오톡</code></pre>', '<pre><code>KakaoTalk</code></pre>'],
      ['영문 명령', '<p><code>npm install</code></p>', '<p><code>npm add</code></p>'],
      [
        '이름 뒤의 영문 명령',
        '<p><code>카카오톡</code> <code>npm</code></p>',
        '<p><code>KakaoTalk</code> <code>pnpm</code></p>',
      ],
      [
        '순서를 바꾼 code',
        '<p><code>카카오톡</code> <code>npm</code></p>',
        '<p><code>npm</code> <code>KakaoTalk</code></p>',
      ],
      ['빠진 code 태그', '<p><code>카카오톡</code></p>', '<p>KakaoTalk</p>'],
      ['늘어난 code 태그', '<p><code>카카오톡</code></p>', '<p><code>Kakao</code><code>Talk</code></p>'],
      ['다른 태그로 바꾼 code', '<p><code>카카오톡</code></p>', '<p><b>KakaoTalk</b></p>'],
      ['알 수 없는 태그로 바꾼 code', '<p><code>카카오톡</code></p>', '<p><name>KakaoTalk</name></p>'],
      ['비운 이름', '<p><code>카카오톡</code></p>', '<p><code> </code></p>'],
    ])('%s 변경은 거절한다', (_kind, source, translated) => {
      expect(() => assertProductTranslationDocument(source, source)).not.toThrow();
      expect(() => assertProductTranslationDocument(source, translated)).toThrow(/structure/);
    });

    it.each([
      ['<p><code>[카카오] 톡채널</code></p>', '<p><code>[Kakao] Talk Channel</code></p>'],
      ['메신저 <code>[카카오] 톡채널</code>', 'Messenger <code>[Kakao] Talk Channel</code>'],
      [
        '[안내][] <code>[카카오] 톡채널</code>\n\n[안내]: /guide',
        '[Guide][안내] <code>[Kakao] Talk Channel</code>\n\n[안내]: /guide',
      ],
    ])('참조 링크가 아닌 대괄호가 든 이름도 번역하고 교정할 수 있다: %s', (source, expected) => {
      const encoded = encodeHtml(source, koreanCode);
      expect(encoded.encodedText).toContain('톡채널');
      const translated = decodeHtml(
        encoded.encodedText
          .replace('메신저', 'Messenger')
          .replace('안내', 'Guide')
          .replace('카카오', 'Kakao')
          .replace('톡채널', 'Talk Channel'),
        encoded
      );
      expect(translated).toBe(expected);
      expect(() => assertDocumentStructure(source, translated, koreanCode)).not.toThrow();
      expect(() => assertProductTranslationDocument(source, translated)).not.toThrow();
    });

    it('이름과 함께 강조한 이미지의 설명도 번역한다', () => {
      const source = '<p><code>카카오톡 <img src="/a.png" alt="화면"></code></p>';
      const encoded = encodeHtml(source, koreanCode);
      const translated = decodeHtml(
        encoded.encodedText.replace('카카오톡', 'KakaoTalk').replace('화면', 'Screen'),
        encoded
      );
      expect(translated).toBe('<p><code>KakaoTalk <img src="/a.png" alt="Screen"></code></p>');
      expect(() => assertProductTranslationDocument(source, translated)).not.toThrow();
    });

    it('꺾쇠 기호 사이에 쓴 한글도 번역한다', () => {
      const source = '<p><code>5 < 가격 > 3</code></p>';
      const encoded = encodeHtml(source, koreanCode);
      const translated = decodeHtml(encoded.encodedText.replace('가격', 'price'), encoded);
      expect(translated).toBe('<p><code>5 < price > 3</code></p>');
      expect(() => assertProductTranslationDocument(source, translated)).not.toThrow();
    });

    it.each([
      ['<p><code><이름></code>을 씁니다.</p>', '<p><code>&lt;name></code> is used.</p>'],
      ['<p><code>&lt;이름&gt;</code>을 씁니다.</p>', '<p><code>&lt;name&gt;</code> is used.</p>'],
      ['메신저 <code><이름></code>을 씁니다.', 'Messenger <code>&lt;name></code> is used.'],
      ['<p><이름>을 씁니다.</p>', '<p>&lt;name> is used.</p>'],
      ['<p><img src="/a.png" alt="<이름> 입력"></p>', '<p><img src="/a.png" alt="&lt;name&gt; input"></p>'],
    ])('꺾쇠로 감싼 한글 %s을 번역해도 꺾쇠를 글자로 남긴다', (source, expected) => {
      const encoded = encodeHtml(source, koreanCode);
      const translated = decodeHtml(
        encoded.encodedText
          .replace('이름', 'name')
          .replace('을 씁니다', ' is used')
          .replace('메신저', 'Messenger')
          .replace('입력', 'input'),
        encoded
      );
      expect(translated).toBe(expected);
      expect(() => assertDocumentStructure(source, translated, koreanCode)).not.toThrow();
      expect(() => assertProductTranslationDocument(source, translated)).not.toThrow();
    });

    it.each(['<b>name</b>', '<name>'])('꺾쇠로 감싼 한글을 태그 %s로 바꾼 번역은 거절한다', tag => {
      const source = '<p><code><이름></code></p>';
      const encoded = encodeHtml(source, koreanCode);
      expect(() => decodeHtml(encoded.encodedText.replace('이름', tag), encoded)).toThrow(/introduced HTML/);
      expect(() => assertProductTranslationDocument(source, `<p><code>${tag}</code></p>`)).toThrow(/structure/);
    });

    it.each([
      ['이미지 설명', '<img src="/a.png" alt="화면">'],
      ['꺾쇠가 든 이미지 설명', 'npm <img src="/a.png" alt="홈 > 화면">'],
      ['꺾쇠가 든 속성', '<b title="홈 > 화면">npm</b>'],
      ['꺾쇠가 든 주석', 'npm <!-- 홈 > 화면 -->'],
      ['entity로 쓴 글자', 'npm &#xCE74;'],
    ])('%s에만 한글이 있는 code는 그대로 보호한다', (_kind, content) => {
      for (const source of [`<p><code>${content}</code></p>`, `설치 <code>${content}</code>`]) {
        const encoded = encodeHtml(source, koreanCode);
        expect(encoded.encodedText).not.toMatch(/npm|화면/);
        expect([...encoded.placeholders.values()].some(value => value.includes(content))).toBe(true);
        expect(decodeHtml(encoded.encodedText, encoded)).toBe(source);
      }
    });

    it.each(['[카카오]', '[카카오][]', '[이름][카카오]', '![카카오]'])(
      'code 안의 실제 참조 %s는 목적지를 잃지 않게 그대로 보호한다',
      reference => {
        const source = `메신저 <code>${reference} 톡채널</code>\n\n[카카오]: /kakao`;
        const encoded = encodeHtml(source, koreanCode);
        expect(encoded.encodedText).not.toContain('톡채널');
        expect(decodeHtml(encoded.encodedText, encoded)).toBe(source);
        expect(() => assertProductTranslationDocument(source, source)).not.toThrow();
        expect(() => assertProductTranslationDocument(source, source.replace('톡채널', 'Channel'))).toThrow(
          /structure/
        );
      }
    );

    it('code로 감싼 참조 링크의 이름을 번역해도 목적지를 유지한다', () => {
      const source = '[<code>안내</code>][] <code>[안내]</code>\n\n[<code>안내</code>]: /guide\n[안내]: /other';
      const encoded = encodeHtml(source, koreanCode);
      const translated = decodeHtml(encoded.encodedText.replace('안내', 'Guide'), encoded);
      expect(translated).toBe(
        '[<code>Guide</code>][<code>안내</code>] <code>[안내]</code>\n\n[<code>안내</code>]: /guide\n[안내]: /other'
      );
      expect(() => assertDocumentStructure(source, translated, koreanCode)).not.toThrow();
      expect(() => assertDocumentStructure(source, translated.replace('/guide', '/x'), koreanCode)).toThrow(
        /structure/
      );
    });
  });
});
