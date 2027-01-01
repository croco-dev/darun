import {
  projectProductDescriptionEvidence,
  readReviewableProductDescriptionCandidate,
  safeEvidenceUrl,
  safeReaderFacingUrl,
  type ProductDescriptionEvidenceSources,
  type ProductDescriptionEvidence,
  type ProductDescriptionJobEntity,
} from '@darun/products-domain';
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { createProductDescriptionResponseFormat } from '../prompts/productDescriptionSchema';
import { renderProductDescriptionDocument } from '../services/ProductDescriptionRenderer';
import { validateProductDescriptionDocument } from '../validators/productDescriptionDocumentValidator';

const sources: ProductDescriptionEvidenceSources = {
  product: {
    id: 'p',
    name: '메모',
    summary: '문서를 저장합니다.',
    description: '<p>원본</p>',
    categoryIds: [],
  },
  categories: [],
  features: [],
  tags: [],
  links: [],
  screenshots: [],
  flows: [],
  researchSources: [],
};
const evidence: ProductDescriptionEvidence = {
  productId: 'p',
  productName: '메모',
  items: [
    { id: 'product:summary', kind: 'product_summary', text: '문서 저장' },
    {
      id: 'link:a',
      kind: 'link',
      title: 'A',
      displayText: 'A',
      url: 'https://example.com/a',
    },
    {
      id: 'link:b',
      kind: 'link',
      title: 'B',
      displayText: 'B',
      url: 'https://example.com/b',
    },
  ],
};
const doc = {
  intro: { text: '문서를 저장합니다.', evidenceRefs: ['product:summary'] },
  sections: [],
  recommendedIf: [],
  limitations: [],
  closing: { text: '문서 저장 도구입니다.', evidenceRefs: ['product:summary'] },
};

describe('description integrity contracts', () => {
  it('requires all five backed-text properties, nullable closed links and shared bounds', () => {
    const schema = createProductDescriptionResponseFormat(evidence).json_schema.schema;
    for (const block of [
      schema.properties.intro,
      schema.properties.closing,
      schema.properties.sections.items.properties.paragraphs.items,
      schema.properties.recommendedIf.items,
    ]) {
      expect(block.required).toEqual(['text', 'evidenceRefs', 'bullets', 'quote', 'link']);
      expect(block.additionalProperties).toBe(false);
      expect(block.properties.link.type).toEqual(['object', 'null']);
      expect(block.properties.link.required).toEqual(['label', 'url']);
      expect(block.properties.link.additionalProperties).toBe(false);
      expect(block.properties.quote.enum).toEqual([false]);
      expect(block.properties.bullets.maxItems).toBe(4);
      expect(block.properties.bullets.items.maxLength).toBe(200);
    }
    expect(schema.properties.intro.properties.text.maxLength).toBe(600);
    expect(schema.properties.recommendedIf.items.properties.text.maxLength).toBe(300);
    expect(schema.properties.sections.items.properties.title.maxLength).toBe(150);
    expect(schema.properties.sections.items.additionalProperties).toBe(false);
    expect(schema.additionalProperties).toBe(false);
  });

  it('추천 항목의 응답 형식은 단독 근거로 쓸 수 있는 ID만 허용한다', () => {
    const recommendedIf = (items: ProductDescriptionEvidence['items']) =>
      createProductDescriptionResponseFormat({ ...evidence, items }).json_schema.schema.properties.recommendedIf;
    const tag = { id: 'tag:t', kind: 'tag', text: '메모' } as const;
    expect(recommendedIf([...evidence.items, tag]).items.properties.evidenceRefs.items.enum).toEqual([
      'product:summary',
    ]);
    expect(recommendedIf([tag]).maxItems).toBe(0);
  });

  it('normalizes optional legacy fields and the explicit empty wire form identically', () => {
    const normalized = validateProductDescriptionDocument(doc, evidence);
    expect(normalized.document.intro).toEqual({
      ...doc.intro,
      bullets: [],
      quote: false,
      link: null,
    });
    const explicit = {
      ...doc,
      intro: { ...doc.intro, bullets: [], quote: false, link: null },
    };
    expect(validateProductDescriptionDocument(explicit, evidence)).toEqual(normalized);
  });

  it('rejects new quotes, unknown nested keys, and malformed links', () => {
    for (const intro of [
      { ...doc.intro, quote: true },
      { ...doc.intro, extra: 'unexpected' },
      { ...doc.intro, link: { url: 'https://example.com/a' } },
      {
        ...doc.intro,
        link: { label: 'A', url: 'https://example.com/a', extra: true },
      },
    ]) {
      expect(() => validateProductDescriptionDocument({ ...doc, intro }, evidence)).toThrow();
    }
    // Legacy rich documents are rendered, not fed through new-generation quote validation.
    expect(
      renderProductDescriptionDocument({
        ...doc,
        limitations: [],
        intro: { ...doc.intro, quote: true },
      })
    ).toContain('<blockquote>');
  });

  it('matches any cited URL, not only the first cited link', () => {
    const intro = {
      ...doc.intro,
      evidenceRefs: ['product:summary', 'link:a', 'link:b'],
      link: { label: 'B', url: 'https://example.com/b' },
    };
    expect(validateProductDescriptionDocument({ ...doc, intro }, evidence).document.intro.link?.url).toBe(
      'https://example.com/b'
    );
    expect(
      validateProductDescriptionDocument(
        {
          ...doc,
          intro: { ...intro, evidenceRefs: ['product:summary', 'link:a'] },
        },
        evidence
      ).document.intro.link
    ).toBeNull();
  });

  it.each([
    'https://user:secret@example.com/a',
    'http://localhost/a',
    'http://localhost./a',
    'http://service.internal/a',
    'http://intranet/a',
    'http://127.0.0.1/a',
    'http://169.254.169.254/a',
    'http://10.1.2.3/a',
    'http://[::1]/a',
    'http://[::ffff:7f00:1]/a',
    'http://[fe80::1]/a',
    'javascript:alert(1)',
  ])('rejects unsafe reader-facing URL %s independently of original source storage', url => {
    expect(safeReaderFacingUrl(url)).toBeNull();
    if (url.startsWith('http')) expect(safeEvidenceUrl(url)).not.toBeNull();
  });

  it('hashes displayText in v2 while preserving the historical v1 format', () => {
    const link = {
      id: 'a',
      title: '제목',
      link: 'https://example.com/a',
      displayLink: '첫 문구',
    };
    const first = projectProductDescriptionEvidence({
      ...sources,
      links: [link],
    });
    const second = projectProductDescriptionEvidence({
      ...sources,
      links: [{ ...link, displayLink: '다른 문구' }],
    });
    expect(first.evidenceHashVersion).toBe('v2');
    expect(first.evidenceHash).not.toBe(second.evidenceHash);
    expect(first.legacyEvidenceHash).toBe(second.legacyEvidenceHash);
    const historicalJson = JSON.stringify({
      productId: 'p',
      productName: '메모',
      summary: '문서를 저장합니다.',
      categories: [],
      features: [],
      tags: [],
      links: [{ id: 'link:a', title: '제목', url: 'https://example.com/a' }],
      screenshots: [],
      flows: [],
      research: [],
    });
    expect(first.legacyEvidenceHash).toBe(createHash('sha256').update(historicalJson).digest('hex'));
    expect(first.baseDescriptionHash).toBe(second.baseDescriptionHash);
  });

  it('does not hash unselected rows beyond the existing quota', () => {
    const links = ['a', 'b', 'c', 'd'].map(id => ({
      id,
      title: id,
      link: `https://example.com/${id}`,
      displayLink: id,
    }));
    const first = projectProductDescriptionEvidence({ ...sources, links });
    const changed = links.map(link => (link.id === 'd' ? { ...link, displayLink: '미채택 변경' } : link));
    expect(projectProductDescriptionEvidence({ ...sources, links: changed }).evidenceHash).toBe(first.evidenceHash);
  });

  describe('쓸 수 없는 자료까지 세어 기본 근거를 정한 후보', () => {
    const flow = (id: string, description: string) => ({ id, title: id, description, platform: 'WEB', steps: [] });
    const flowSources = { ...sources, flows: [flow('a', ''), flow('b', ''), flow('c', '문서에 댓글을 남긴다')] };
    const storedHash = createHash('sha256')
      .update(
        JSON.stringify({
          productId: 'p',
          productName: '메모',
          summary: '문서를 저장합니다.',
          categories: [],
          features: [],
          tags: [],
          links: [],
          screenshots: [],
          flows: [],
          research: [],
        })
      )
      .digest('hex');

    function review(current: ProductDescriptionEvidenceSources, overrides: Partial<ProductDescriptionJobEntity> = {}) {
      const job: ProductDescriptionJobEntity = {
        id: 'j',
        productId: 'p',
        status: 'completed',
        evidenceHashVersion: 'v2',
        evidenceHash: storedHash,
        baseDescriptionHash: projectProductDescriptionEvidence(sources).baseDescriptionHash,
        candidateHtml: '<p>후보</p>',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-01-01'),
        ...overrides,
      };
      return readReviewableProductDescriptionCandidate(
        {
          findJob: async () => job,
          assembleLocked: async (_productId, selection, defaults) =>
            projectProductDescriptionEvidence(current, selection, defaults),
        },
        'p',
        'j'
      );
    }

    it.each(['v2', null])('상품이 그대로면 계속 적용할 수 있다 (해시 버전 %s)', async evidenceHashVersion => {
      await expect(review(flowSources, { evidenceHashVersion })).resolves.toMatchObject({
        candidateHtml: '<p>후보</p>',
      });
    });

    it.each([
      ['상품 요약이 바뀌면', { ...flowSources, product: { ...sources.product, summary: '다른 요약' } }],
      [
        '만들 때 자리를 차지한 플로에 설명이 생기면',
        { ...flowSources, flows: [flow('a', '가입한다'), ...flowSources.flows.slice(1)] },
      ],
      ['기존 소개가 바뀌면', { ...flowSources, product: { ...sources.product, description: '<p>사람 편집</p>' } }],
    ])('%s 적용하지 않는다', async (_, current) => {
      await expect(review(current)).rejects.toMatchObject({ code: 'STALE_CANDIDATE' });
    });

    it('직접 고른 근거는 그 선택으로만 판단한다', async () => {
      const evidenceSelection = { version: 1 as const, ids: ['flow:c'] };
      await expect(review(flowSources, { evidenceSelection })).rejects.toMatchObject({ code: 'STALE_CANDIDATE' });
      await expect(
        review(flowSources, {
          evidenceSelection,
          evidenceHash: projectProductDescriptionEvidence(flowSources, evidenceSelection).evidenceHash,
        })
      ).resolves.toMatchObject({ candidateHtml: '<p>후보</p>' });
    });
  });

  const mixedLanguageEvidence: ProductDescriptionEvidence = {
    ...evidence,
    items: [
      ...evidence.items,
      {
        id: 'feature:pay',
        kind: 'feature',
        title: '네이버Pay 결제',
        text: '株式会社ドワンゴ의 サーバー를 지원합니다.',
      },
    ],
  };
  const writtenIn = {
    '도입 문장': (text: string) => ({ ...doc, intro: { ...doc.intro, text } }),
    '마무리 문장': (text: string) => ({ ...doc, closing: { ...doc.closing, text } }),
    '섹션 제목': (text: string) => ({ ...doc, sections: [{ title: text, paragraphs: [doc.intro] }] }),
    '섹션 문단': (text: string) => ({ ...doc, sections: [{ title: '저장', paragraphs: [{ ...doc.intro, text }] }] }),
    '목록 항목': (text: string) => ({ ...doc, intro: { ...doc.intro, bullets: [text] } }),
    '링크 문구': (text: string) => ({
      ...doc,
      intro: {
        ...doc.intro,
        evidenceRefs: ['product:summary', 'link:a'],
        link: { label: text, url: 'https://example.com/a' },
      },
    }),
  };

  it.each(Object.entries(writtenIn))(
    '%s에 근거에 없는 외국 문자나 한국어에 붙은 영어 조각이 있으면 거절한다',
    (_name, write) => {
      for (const text of [
        '하나의 협업 플랫폼에서handling하도록 돕습니다.',
        '매력적인選択肢입니다.',
        '팀과 함께すぐに 씁니다.',
        '새 データベース를 만듭니다.',
        '파일을 문서Pay로 보냅니다.',
      ])
        expect(() => validateProductDescriptionDocument(write(text), mixedLanguageEvidence), text).toThrow(
          /근거에 없는/
        );
    }
  );

  it('추천 상황에 근거에 없는 외국 문자가 있으면 그 항목만 뺀다', () => {
    const recommendedIf = [{ ...doc.intro, text: '매력적인選択肢입니다.' }, doc.intro];
    expect(
      validateProductDescriptionDocument({ ...doc, recommendedIf }, mixedLanguageEvidence).document.recommendedIf
    ).toMatchObject([{ text: doc.intro.text }]);
  });

  it.each(Object.entries(writtenIn))(
    '%s에 영어로 쓴 이름과 용어, 근거에 있는 외국 문자 이름은 허용한다',
    (_name, write) => {
      for (const text of [
        'macOS의 메뉴 막대에서 엽니다.',
        'Pull Request는 검토 뒤 병합합니다.',
        'software를 만드는 단계를 돕습니다.',
        '생성형AI와 카카오T를 연결합니다.',
        '문서(Docs)·표(Sheets)를 저장합니다.',
        '가로x세로 크기를 정합니다.',
        '네이버Pay로 결제합니다.',
        '株式会社ドワンゴ의 サーバー를 지원합니다.',
      ])
        expect(() => validateProductDescriptionDocument(write(text), mixedLanguageEvidence), text).not.toThrow();
    }
  );
});
