import { vi } from 'vitest';
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  prepareProductDescriptionEvidence,
  projectProductDescriptionEvidence,
  type ProductDescriptionEvidenceSources,
} from '../services/ProductDescriptionEvidenceProjector';
import { GenerateProductDescriptionCandidate } from '../usecases/GenerateProductDescription';

const source: ProductDescriptionEvidenceSources = {
  product: {
    id: 'p',
    name: ' 메모 ',
    summary: '문서 저장',
    description: '<p>원본</p>',
    categoryIds: ['b', 'a'],
  },
  categories: [
    { id: 'b', labelKo: '', labelEn: 'Docs' },
    { id: 'a', labelKo: ' 기록 ', labelEn: 'Records' },
  ],
  features: [
    { id: 'z', name: ' 저장 ', summary: ' 오래 보관 ' },
    { id: 'f', name: '문서', summary: '' },
  ],
  tags: [' 문서 ', '기록'],
  links: [
    {
      id: 'l',
      title: '자료',
      link: 'https://example.com/guide',
      displayLink: '안내',
    },
  ],
  screenshots: [
    {
      id: 's',
      title: '화면',
      imageAlt: ' 문서 목록 ',
      platform: 'WEB',
      screenType: 'LIST',
      priority: 3,
    },
  ],
  flows: [
    {
      id: 'flow',
      title: ' 문서 저장 ',
      description: '입력한 문서를 저장',
      platform: 'WEB',
      steps: [{ caption: '입력' }, { caption: '저장' }],
    },
  ],
  researchSources: [
    {
      id: 'r',
      title: '자료',
      url: 'https://example.com/docs',
      hostname: 'example.com',
      snippet: '문서를 저장합니다.',
      extraSnippets: [],
    },
  ],
};

describe('pure description evidence projection', () => {
  it('normalizes and orders all eight kinds without mutating the source', () => {
    const result = projectProductDescriptionEvidence(source);
    expect(result.evidence.productName).toBe('메모');
    expect(result.evidence.items.map(item => item.kind)).toEqual([
      'product_summary',
      'category',
      'category',
      'feature',
      'feature',
      'tag',
      'tag',
      'link',
      'screenshot',
      'flow',
      'research',
    ]);
    expect(result.evidence.items.slice(1, 5)).toEqual([
      { id: 'category:a', kind: 'category', text: '기록' },
      { id: 'category:b', kind: 'category', text: 'Docs' },
      { id: 'feature:f', kind: 'feature', title: '문서' },
      { id: 'feature:z', kind: 'feature', title: '저장', text: '오래 보관' },
    ]);
    expect(source.features[0]?.id).toBe('z');
  });

  it.each(['product', 'category', 'feature', 'tag', 'link', 'screenshot', 'flow', 'research'] as const)(
    'hashes actual selected %s input',
    kind => {
      const changed: ProductDescriptionEvidenceSources = structuredClone(source);
      switch (kind) {
        case 'product':
          changed.product.name = '다른 이름';
          break;
        case 'category':
          changed.categories[0]!.labelEn = 'Different label';
          break;
        case 'feature':
          changed.features[0]!.summary = '다른 설명';
          break;
        case 'tag':
          changed.tags[0] = '새 태그';
          break;
        case 'link':
          changed.links[0]!.displayLink = '다른 문구';
          break;
        case 'screenshot':
          changed.screenshots[0]!.imageAlt = '새 캡션';
          break;
        case 'flow':
          changed.flows[0]!.steps[0]!.caption = '다른 단계';
          break;
        case 'research':
          changed.researchSources[0]!.snippet = '다른 스니펫';
          break;
      }
      const first = projectProductDescriptionEvidence(source);
      const second = projectProductDescriptionEvidence(changed);
      expect(first.evidenceHash).not.toBe(second.evidenceHash);
      expect(first.baseDescriptionHash).toBe(second.baseDescriptionHash);
    }
  );

  it('projects only explicit evidence and keeps the hash independent of unselected sources', () => {
    const sources = structuredClone(source);
    sources.links = ['a', 'b', 'c', 'd'].map(id => ({
      id,
      title: id,
      link: `https://example.com/${id}`,
      displayLink: id,
    }));
    const selection = { version: 1 as const, ids: ['link:d', 'flow:flow'] };
    const selected = projectProductDescriptionEvidence(sources, selection);
    expect(
      selected.evidence.items
        .filter(item => ['link', 'screenshot', 'flow', 'research'].includes(item.kind))
        .map(item => item.id)
    ).toEqual(['link:d', 'flow:flow']);

    sources.links[0]!.title = '제외된 자료 수정';
    expect(projectProductDescriptionEvidence(sources, selection).evidenceHash).toBe(selected.evidenceHash);
    sources.links[3]!.title = '선택된 자료 수정';
    expect(projectProductDescriptionEvidence(sources, selection).evidenceHash).not.toBe(selected.evidenceHash);
    sources.links.pop();
    expect(() => projectProductDescriptionEvidence(sources, selection)).toThrow('선택한 소개 근거');
  });

  it('keeps idempotent ordering for distinct IDs with the same locale collation', () => {
    const sources = structuredClone(source);
    const ids = ['é', 'e\u0301'];
    sources.links = ids.map((id, index) => ({
      id,
      title: `링크 ${index}`,
      link: `https://example.com/${index}`,
      displayLink: '',
    }));
    const selectedIds = ids.map(id => `link:${id}`);
    const first = projectProductDescriptionEvidence(sources, { version: 1, ids: selectedIds });
    const reversed = projectProductDescriptionEvidence(sources, { version: 1, ids: [...selectedIds].reverse() });
    expect(first.evidence.items.filter(item => item.kind === 'link').map(item => item.id)).toEqual([
      'link:e\u0301',
      'link:é',
    ]);
    expect(reversed.evidenceHash).toBe(first.evidenceHash);
  });

  it('keeps mandatory input when all optional evidence is deselected', () => {
    const skipped = new Set(['link', 'screenshot', 'flow', 'research']);
    const defaults = projectProductDescriptionEvidence(source);
    const empty = projectProductDescriptionEvidence(source, { version: 1, ids: [] });
    expect(defaults.evidence.items.filter(item => skipped.has(item.kind))).toHaveLength(4);
    expect(empty.evidence.items).toEqual(defaults.evidence.items.filter(item => !skipped.has(item.kind)));
    expect(empty.evidenceHash).not.toBe(defaults.evidenceHash);
  });

  it('preserves the existing research line ending normalization for legacy jobs', () => {
    const sources = structuredClone(source);
    sources.researchSources[0]!.title = '기존\r\r\n제목';
    sources.researchSources[0]!.snippet = '기존\r\r\n발췌';
    expect(
      projectProductDescriptionEvidence(sources).evidence.items.find(item => item.kind === 'research')
    ).toMatchObject({
      id: 'research:r',
      title: '기존\n제목',
      snippet: '기존\n발췌',
    });
  });

  it('hashes the base description separately from evidence', () => {
    const first = projectProductDescriptionEvidence(source);
    const second = projectProductDescriptionEvidence({
      ...source,
      product: { ...source.product, description: '<p>사람 편집</p>' },
    });
    expect(first.evidenceHash).toBe(second.evidenceHash);
    expect(first.baseDescriptionHash).not.toBe(second.baseDescriptionHash);
  });

  it.each([
    ['    코드', '코드'],
    ['    코드 ', '    코드'],
  ])('distinguishes meaningful document whitespace: %j -> %j', (before, after) => {
    const snapshot = (description: string) =>
      projectProductDescriptionEvidence({
        ...source,
        product: { ...source.product, description },
      });
    expect(snapshot(before).baseDescriptionHash).not.toBe(snapshot(after).baseDescriptionHash);
  });

  it('normalizes line endings but never reuses the legacy trimmed identity', () => {
    const snapshot = (description: string) =>
      projectProductDescriptionEvidence({
        ...source,
        product: { ...source.product, description },
      });
    expect(snapshot('    코드\r\n다음').baseDescriptionHash).toBe(snapshot('    코드\n다음').baseDescriptionHash);
    expect(snapshot('코드').baseDescriptionHash).not.toBe(createHash('sha256').update('코드').digest('hex'));
  });

  it.each([
    ['    코드', '코드'],
    ['    코드 ', '    코드'],
  ])('rejects document whitespace edits while generation is running', async (before, after) => {
    let description = before;
    const assemble = async () =>
      projectProductDescriptionEvidence({
        ...source,
        product: { ...source.product, description },
      });
    const generate = vi.fn().mockImplementation(async () => {
      description = after;
      return { candidateHtml: '<p>예전 후보</p>' };
    });
    const usecase = new GenerateProductDescriptionCandidate({ assemble, prepare: vi.fn() }, { generate });
    await expect(usecase.execute({ productId: 'p' })).rejects.toThrow('stale:');
  });

  it('accepts normal empty evidence and rejects unresolved category data', () => {
    const empty = {
      ...source,
      product: { ...source.product, categoryIds: [] },
      categories: [],
      features: [],
      tags: [],
      links: [],
      screenshots: [],
      flows: [],
      researchSources: [],
    };
    expect(projectProductDescriptionEvidence(empty).evidence.items).toHaveLength(1);
    expect(() =>
      projectProductDescriptionEvidence({
        ...source,
        categories: [null, source.categories[1]!],
      })
    ).toThrow('Category not found');
    expect(() =>
      projectProductDescriptionEvidence({
        ...source,
        categories: [{ id: 'b', labelKo: ' ', labelEn: '' }, source.categories[1]!],
      })
    ).toThrow('Category label is empty');
  });

  describe('기본 근거', () => {
    const flow = (id: string, title: string, description: string) => ({ ...source.flows[0]!, id, title, description });

    function defaultEvidence(sources: ProductDescriptionEvidenceSources) {
      const withoutId = ({ id: _id, ...content }: { id: string }) => content;
      const picked = prepareProductDescriptionEvidence(sources).flatMap(group =>
        group.options.flatMap(option => (option.includedByDefault && option.evidence ? [option.evidence] : []))
      );
      const optionalKinds = new Set(['link', 'screenshot', 'flow', 'research']);
      const generated = projectProductDescriptionEvidence(sources).evidence.items.filter(item =>
        optionalKinds.has(item.kind)
      );
      // Research IDs are positional in a default run and bound to the source URL in the picker.
      expect(picked.map(withoutId)).toEqual(generated.map(withoutId));
      return generated;
    }

    it('설명이 없는 플로가 앞에 있어도 설명이 있는 플로를 쓴다', () => {
      const items = defaultEvidence({
        ...source,
        flows: [
          flow('a', '가입하기', ''),
          flow('b', '문서 만들기', ' '),
          flow('c', '댓글 남기기', '문서에 댓글을 남긴다'),
          flow('d', '공유하기', '문서를 공유한다'),
          flow('e', '내보내기', '문서를 내보낸다'),
        ],
      });
      expect(items.filter(item => item.kind === 'flow').map(item => item.id)).toEqual(['flow:c', 'flow:d']);
    });

    it('쓸 수 없는 링크·화면·출처는 개수 제한에 세지 않고 순서를 지킨다', () => {
      const items = defaultEvidence({
        ...source,
        links: ['a', 'b', 'c', 'd', 'e'].map(id => ({
          ...source.links[0]!,
          id,
          link: id === 'a' ? 'javascript:alert(1)' : `https://example.com/${id}`,
        })),
        screenshots: ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({
          id,
          title: null,
          imageAlt: id === 'a' ? ' ' : id,
          priority: 5 - index,
        })),
        researchSources: ['a', 'b', 'c', 'd', 'e'].map(id => ({
          ...source.researchSources[0]!,
          id,
          title: id,
          url: `https://example.com/${id}`,
          snippet: id === 'a' ? '' : id,
        })),
      });
      expect(items.map(item => item.id)).toEqual([
        'link:b',
        'link:c',
        'link:d',
        'screenshot:b',
        'screenshot:c',
        'screenshot:d',
        'flow:flow',
        'research:b',
        'research:c',
        'research:d',
      ]);
    });

    it('보충 조사는 직접 고를 때만 쓴다', () => {
      const items = defaultEvidence({
        ...source,
        researchSources: [
          { ...source.researchSources[0]!, snippet: '' },
          { ...source.researchSources[0]!, id: 's', supplementId: 'supplement', url: 'https://example.com/more' },
        ],
      });
      expect(items.filter(item => item.kind === 'research')).toEqual([]);
    });
  });

  it('keeps the original quotas and deterministic screenshot priority', () => {
    const large: ProductDescriptionEvidenceSources = {
      ...source,
      tags: Array.from({ length: 10 }, (_, i) => `태그${i}`),
      links: Array.from({ length: 5 }, (_, i) => ({
        ...source.links[0]!,
        id: `l${i}`,
      })),
      screenshots: Array.from({ length: 5 }, (_, i) => ({
        ...source.screenshots[0]!,
        id: `s${i}`,
        priority: i,
      })),
      flows: Array.from({ length: 4 }, (_, i) => ({
        ...source.flows[0]!,
        id: `f${i}`,
        steps: Array.from({ length: 7 }, (_, j) => ({ caption: `단계${j}` })),
      })),
      researchSources: Array.from({ length: 5 }, (_, i) => ({
        ...source.researchSources[0]!,
        id: `r${i}`,
      })),
    };
    const items = projectProductDescriptionEvidence(large).evidence.items;
    expect(items.filter(item => item.kind === 'tag')).toHaveLength(8);
    expect(items.filter(item => item.kind === 'link')).toHaveLength(3);
    expect(items.filter(item => item.kind === 'screenshot').map(item => item.id)).toEqual([
      'screenshot:s4',
      'screenshot:s3',
      'screenshot:s2',
    ]);
    expect(items.filter(item => item.kind === 'research')).toHaveLength(3);
    const flows = items.filter(item => item.kind === 'flow');
    expect(flows).toHaveLength(2);
    for (const flow of flows) {
      if (flow.kind === 'flow') {
        expect(flow.stepCount).toBe(7);
        expect(flow.stepCaptions).toHaveLength(5);
      }
    }
  });
});
