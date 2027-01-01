/// <reference lib="es2021.string" />
import 'reflect-metadata';
import type { LlmClient } from '@darun/utils-llm';
import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { LlmTranslationProvider } from '../adapters/LlmTranslationProvider';
import { assertDocumentStructure } from '../codecs/htmlPlaceholderCodec';

function client() {
  const completion = vi.fn().mockImplementation(async (_model, messages) => {
    const prompt = messages[1].content as string;
    if (prompt.includes('번역할 원본 데이터 (JSON):')) {
      const json = prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!;
      return {
        content: json
          .replaceAll('이름', 'Name')
          .replaceAll('요약', 'Summary')
          .replaceAll('설명', 'Description')
          .replaceAll('기능', 'Feature'),
      };
    }
    const text = prompt.includes('[한국어 원문]')
      ? prompt.split('[한국어 원문]\n')[1]!.split('\n\n[영어 번역 초안]')[0]!
      : prompt.split('번역할 원문:\n')[1]!;
    return { content: text.replaceAll('이름', 'Name').replaceAll('요약', 'Summary').replaceAll('설명', 'Description') };
  });
  return { completion, getConfig: vi.fn().mockResolvedValue({ model: 'test-model' }) };
}
const request = {
  productId: 'p1',
  name: '이름 Darun',
  summary: '요약 42',
  description: '<p title="x > y">설명 &amp;</p>',
  features: [{ id: 'feature-1', name: '기능', summary: '요약' }],
};

describe('Actual LlmTranslationProvider', () => {
  it.each(['single', 'bundle'] as const)(
    '%s의 이미지 alt는 Writer와 Reviewer를 거쳐 최종 번역에 반영된다',
    async path => {
      const source =
        '<p>설명<img src="https://example.com/a.png" alt="편집 화면" title="고정"></p>\n\n![편집 화면][그림]\n\n[그림]: https://example.com/b.png';
      const prompts: string[] = [];
      const llm = client();
      const completion = llm.completion.getMockImplementation()!;
      llm.completion.mockImplementation(async (model, messages) => {
        const prompt = messages[1].content as string;
        prompts.push(prompt);
        const response = await completion(model, messages);
        return {
          content: response.content.replaceAll('편집 화면', prompts.length === 1 ? 'Editor draft' : 'Document editor'),
        };
      });
      const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
      const english =
        path === 'single'
          ? (
              await provider.translateSingle({
                entityType: 'Product',
                entityId: 'p1',
                field: 'description',
                koreanText: source,
                mode: 'product_copy',
              })
            ).translatedText
          : (
              await provider.translateProductBundle({
                ...request,
                description: source,
              })
            ).product.description;
      expect(prompts).toHaveLength(2);
      for (const prompt of prompts) {
        expect(prompt).toContain('편집 화면');
        expect(prompt).not.toContain('https://example.com/');
        expect(prompt).not.toContain('고정');
      }
      expect(english).toBe(
        '<p>Description<img src="https://example.com/a.png" alt="Document editor" title="고정"></p>\n\n![Document editor][그림]\n\n[그림]: https://example.com/b.png'
      );
    }
  );

  it.each([
    ['    고정 코드\n\n설명  \n', '    고정 코드\n\nDescription  \n'],
    ['    고정 코드만  \n', '    고정 코드만  \n'],
    ['설명  \n다음 줄  ', 'Description  \n다음 줄  '],
  ])('bundle의 최종 본문 바이트와 구조를 보존한다: %j', async (description, expected) => {
    const llm = client();
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateProductBundle({
      ...request,
      description,
    });
    expect(result.product.description).toBe(expected);
    expect(() => assertDocumentStructure(description, result.product.description)).not.toThrow();
    expect(result.product.descriptionSourceHash).toBe(
      `document:v1:${createHash('sha256').update(description).digest('hex')}`
    );
    expect(llm.completion).toHaveBeenCalledTimes(2);
  });

  it.each([' \n\t', '    \u00a0\n', '\t\u00a0\n'])(
    '빈 optional 문서 %j는 bundle의 다른 필드를 막지 않고 정규화한다',
    async description => {
      const llm = client();
      const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateProductBundle({
        ...request,
        description,
      });
      expect(result.product).toMatchObject({
        name: 'Name Darun',
        summary: 'Summary 42',
        description: '',
        descriptionSourceHash: `document:v1:${createHash('sha256').update(description).digest('hex')}`,
      });
      expect(result.features).toMatchObject([{ id: 'feature-1', name: 'Feature', summary: 'Summary' }]);
      expect(llm.completion).toHaveBeenCalledTimes(2);
    }
  );

  describe('한국어 그대로인 답', () => {
    const korean = {
      productId: 'p1',
      name: '배민',
      summary: '동네 맛집 음식을 배달합니다.',
      description: '<p>가까운 가게의 <code>음식</code>을 <strong>집까지</strong> 배달합니다.</p>',
      features: [{ id: 'feature-1', name: '지도', summary: '가까운 가게를 찾습니다.' }],
    };
    const english = {
      name: 'Baemin',
      summary: 'Delivers food from local restaurants.',
      description: '<p>Delivers <code>food</code> from nearby shops <strong>to your home</strong>.</p>',
      features: [{ id: 'feature-1', name: 'Map', summary: 'Finds nearby shops.' }],
    };
    const wireOf = (prompt: string) =>
      JSON.parse(prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!);
    const answering = (answer: (wire: typeof korean, call: number) => object) => {
      const llm = client();
      llm.completion.mockImplementation(async (_model, messages) => ({
        content: JSON.stringify(answer(wireOf(messages[1].content), llm.completion.mock.calls.length)),
      }));
      return { llm, provider: new LlmTranslationProvider(llm as unknown as LlmClient) };
    };
    const inEnglish = (wire: typeof korean) => ({
      ...wire,
      ...english,
      description: wire.description
        .replace('가까운 가게의 ', 'Delivers ')
        .replace('음식', 'food')
        .replace('을 ', ' from nearby shops ')
        .replace('집까지', 'to your home')
        .replace(' 배달합니다.', '.'),
    });

    it.each([
      ['소개', (wire: typeof korean) => ({ description: wire.description })],
      ['요약', () => ({ summary: korean.summary })],
      ['요약의 띄어쓰기만 다른 답', () => ({ summary: ` ${korean.summary.replaceAll(' ', '  ')} ` })],
      ['기능 설명', () => ({ features: korean.features })],
    ])('%s가 원문 그대로면 저장하지 않고 다시 시도하게 한다', async (_name, keep) => {
      const { provider } = answering(wire => ({ ...inEnglish(wire), ...keep(wire) }));
      await expect(provider.translateProductBundle(korean)).rejects.toMatchObject({
        name: 'RetryableError',
        message: expect.stringContaining('한국어 원문 그대로'),
      });
    });

    it('검토를 거쳐 영어가 된 답은 그대로 받는다', async () => {
      const { llm, provider } = answering((wire, call) => (call === 1 ? wire : inEnglish(wire)));
      await expect(provider.translateProductBundle(korean)).resolves.toMatchObject({
        product: { summary: english.summary, description: english.description },
        features: english.features,
      });
      expect(llm.completion).toHaveBeenCalledTimes(2);
    });

    it('이름은 원문과 같아도 받는다', async () => {
      const { provider } = answering(wire => ({
        ...inEnglish(wire),
        name: korean.name,
        features: [{ ...english.features[0], name: '지도' }],
      }));
      await expect(provider.translateProductBundle(korean)).resolves.toMatchObject({
        product: { name: '배민' },
        features: [{ name: '지도' }],
      });
    });

    it('한글 문장이 없는 원문은 같은 답을 받는다', async () => {
      const source = {
        ...korean,
        summary: 'AltStore PAL',
        description: '<p>토스 <code>toss.im</code></p>\n\n    npm install 토스 증권 앱',
        features: [{ id: 'feature-1', name: '지도', summary: '토스' }],
      };
      const { provider } = answering(wire => wire);
      await expect(provider.translateProductBundle(source)).resolves.toMatchObject({
        product: { summary: source.summary, description: source.description },
        features: [{ summary: '토스' }],
      });
    });

    it.each([
      ['Product', 'summary', korean.summary],
      ['Product', 'description', korean.description],
      ['ProductFeature', 'summary', korean.features[0]!.summary],
    ] as const)('%s %s 하나만 번역할 때도 원문 그대로면 다시 시도하게 한다', async (entityType, field, koreanText) => {
      const llm = client();
      const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
      await expect(
        provider.translateSingle({ entityType, entityId: 'p1', field, koreanText, mode: 'product_copy' })
      ).rejects.toMatchObject({ name: 'RetryableError', message: expect.stringContaining('한국어 원문 그대로') });
    });

    it('이름 하나만 번역할 때는 원문과 같은 답을 받는다', async () => {
      const llm = client();
      const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
      await expect(
        provider.translateSingle({
          entityType: 'Product',
          entityId: 'p1',
          field: 'name',
          koreanText: '국립 중앙 박물관',
          mode: 'label',
        })
      ).resolves.toMatchObject({ translatedText: '국립 중앙 박물관' });
    });
  });

  it('writer/reviewer 모두 검증하고 원문 provenance와 보호된 문서 바이트를 반환한다', async () => {
    const llm = client();
    const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
    const result = await provider.translateProductBundle(request);
    expect(llm.completion).toHaveBeenCalledTimes(2);
    expect(result.product).toMatchObject({
      name: 'Name Darun',
      summary: 'Summary 42',
      description: '<p title="x > y">Description &amp;</p>',
    });
    expect(result.features).toMatchObject([{ id: 'feature-1', name: 'Feature', summary: 'Summary' }]);
    expect(result.model).toBe('test-model');
    expect(result.promptVersion).toBe('v2.1.0');
    expect(result.product.descriptionSourceHash).toMatch(/^document:v1:[a-f0-9]{64}$/);
  });

  it.each([
    ['writer', 'tokens'],
    ['writer', 'structure'],
    ['reviewer', 'tokens'],
    ['reviewer', 'structure'],
  ])('bundle %s의 손상된 %s는 거절한다', async (stage, failure) => {
    const llm = client();
    const complete = llm.completion.getMockImplementation()!;
    llm.completion.mockImplementation(async (model, messages) => {
      const response = await complete(model, messages);
      const reviewer = messages[1].content.includes('검토할 번역 초안:');
      if (reviewer === (stage === 'reviewer')) {
        const wire = JSON.parse(response.content);
        wire.description =
          failure === 'tokens'
            ? wire.description.replace(/⟦HTML_[^⟧]*⟧/, '')
            : wire.description.replace('Description', '**Description**');
        return { content: JSON.stringify(wire) };
      }
      return response;
    });
    await expect(
      new LlmTranslationProvider(llm as unknown as LlmClient).translateProductBundle({
        ...request,
        description: '    고정 코드\n\n설명  \n',
      })
    ).rejects.toThrow(/placeholder|structure/);
    expect(llm.completion).toHaveBeenCalledTimes(stage === 'writer' ? 1 : 2);
  });

  describe.each(['single', 'bundle'] as const)('%s 번역의 영어 어순', path => {
    const source = '<p>2024년 8월에 Google Drive에 Slack 파일 10개를 저장합니다.</p>';
    async function translate(rewrite: (year: string, drive: string, slack: string, count: string) => string) {
      const answer = (prompt: string) => {
        const encoded = prompt.match(
          /(⟦HTML_[^⟧]*⟧)(⟦HTML_[^⟧]*⟧)년 8월에 (\S+)에 (\S+) 파일 (\S+)개를 저장합니다\.(⟦HTML_[^⟧]*⟧)/
        );
        const [, open, year, drive, slack, count, close] = encoded as unknown as string[];
        return open + rewrite(year!, drive!, slack!, count!) + close;
      };
      const provider = new LlmTranslationProvider({
        getConfig: vi.fn().mockResolvedValue({ model: 'test-model' }),
        completion: vi.fn().mockImplementation(async (_model, messages) => {
          const description = answer(messages[1].content as string);
          return {
            content:
              path === 'single'
                ? description
                : JSON.stringify({
                    name: 'Name Darun',
                    summary: 'Summary 42',
                    description,
                    features: [{ id: 'feature-1', name: 'Feature', summary: 'Summary' }],
                  }),
          };
        }),
      } as unknown as LlmClient);
      if (path === 'bundle')
        return (await provider.translateProductBundle({ ...request, description: source })).product.description;
      return (
        await provider.translateSingle({
          entityType: 'Product',
          entityId: 'p1',
          field: 'description',
          koreanText: source,
          mode: 'product_copy',
        })
      ).translatedText;
    }

    it('날짜와 영문 이름의 자리를 바꾼 답을 원문 값 그대로 받는다', async () => {
      expect(
        await translate(
          (year, drive, slack, count) => `In August ${year}, it saves ${count} ${slack} files to ${drive}.`
        )
      ).toBe('<p>In August 2024, it saves 10 Slack files to Google Drive.</p>');
    });

    it.each([
      [
        '숫자를 바꾼',
        (year: string, drive: string, slack: string) => `In August ${year}, it saves 12 ${slack} files to ${drive}.`,
      ],
      [
        '숫자를 뺀',
        (year: string, drive: string, slack: string) => `In August ${year}, it saves ${slack} files to ${drive}.`,
      ],
      [
        '달을 바꾼',
        (year: string, drive: string, slack: string, count: string) =>
          `In July ${year}, it saves ${count} ${slack} files to ${drive}.`,
      ],
    ])('%s 답은 거절한다', async (_kind, rewrite) => {
      await expect(translate(rewrite)).rejects.toThrow(/mismatch|month/);
    });
  });

  const referenceSource = '[안내][] [안내] [본문][안내]\n\n[안내]: <https://example.com/guide?x=1&amp;y=2>';
  const referenceEnglish =
    '[Final guide][안내] [Final guide][안내] [Final article][안내]\n\n[안내]: <https://example.com/guide?x=1&amp;y=2>';
  function referenceClient(
    failure?: 'writer structure' | 'reviewer structure' | 'reviewer tokens' | 'reviewer failure'
  ) {
    return {
      getConfig: vi.fn().mockResolvedValue({ model: 'reference-model' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const prompt = messages[1].content as string;
        const reviewer = prompt.includes('검토할 번역 초안:') || prompt.includes('[영어 번역 초안]');
        if (reviewer && failure === 'reviewer failure') throw new Error('reference review failed');
        const text = prompt.includes('번역할 원본 데이터 (JSON):')
          ? prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!
          : reviewer
            ? prompt.split('[영어 번역 초안]\n')[1]!
            : prompt.split('번역할 원문:\n')[1]!;
        let content = text
          .replaceAll('안내', reviewer ? 'Final guide' : 'Writer guide')
          .replaceAll('본문', reviewer ? 'Final article' : 'Writer article')
          .replaceAll('Writer guide', reviewer ? 'Final guide' : 'Writer guide')
          .replaceAll('Writer article', reviewer ? 'Final article' : 'Writer article')
          .replaceAll('이름', 'Name')
          .replaceAll('요약', 'Summary')
          .replaceAll('기능', 'Feature');
        if (failure === (reviewer ? 'reviewer structure' : 'writer structure'))
          content = content.replace(reviewer ? 'Final guide' : 'Writer guide', '**Broken guide**');
        if (reviewer && failure === 'reviewer tokens') content = content.replace(/⟦HTML_[^⟧]*⟧/, '');
        return { content };
      }),
    };
  }

  it.each([
    ['Product', 'description'],
    ['Magazine', 'content'],
  ])('%s %s의 실제 Writer/Reviewer가 implicit 표시 문구를 번역하고 원문 hash를 반환한다', async (entityType, field) => {
    const llm = referenceClient();
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateSingle({
      entityType,
      entityId: 'reference-entity',
      field,
      koreanText: referenceSource,
      mode: 'editorial',
    });
    expect(result).toMatchObject({
      translatedText: referenceEnglish,
      sourceHash: `document:v1:${createHash('sha256').update(referenceSource).digest('hex')}`,
      model: 'reference-model',
      promptVersion: 'v2.1.0',
    });
    expect(llm.completion.mock.calls[0]![1][1].content).toContain('안내');
    expect(llm.completion.mock.calls[1]![1][1].content).toContain('Writer guide');
  });

  it('bundle도 같은 definition을 공유하는 collapsed·shortcut·full 표시 문구를 최종 영어로 저장한다', async () => {
    const llm = referenceClient();
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateProductBundle({
      ...request,
      description: referenceSource,
    });
    expect(result.product).toMatchObject({
      name: 'Name Darun',
      summary: 'Summary 42',
      description: referenceEnglish,
      descriptionSourceHash: `document:v1:${createHash('sha256').update(referenceSource).digest('hex')}`,
    });
    expect(result.features).toMatchObject([{ id: 'feature-1', name: 'Feature', summary: 'Summary' }]);
  });

  it.each(['writer structure', 'reviewer structure', 'reviewer tokens', 'reviewer failure'] as const)(
    '%s는 implicit 참조 번역도 거절하고 Writer fallback하지 않는다',
    async failure => {
      const llm = referenceClient(failure);
      await expect(
        new LlmTranslationProvider(llm as unknown as LlmClient).translateSingle({
          entityType: 'Magazine',
          entityId: 'm1',
          field: 'content',
          koreanText: referenceSource,
          mode: 'editorial',
        })
      ).rejects.toThrow(failure === 'reviewer failure' ? /reference review failed/ : /structure|placeholder/);
      if (failure === 'writer structure') expect(llm.completion).toHaveBeenCalledTimes(1);
    }
  );

  it.each(['title', 'summary', 'content'])(
    'Magazine %s도 editorial reviewer 실패를 성공으로 처리하지 않는다',
    async field => {
      const llm = client();
      llm.completion.mockResolvedValueOnce({ content: 'Writer' }).mockRejectedValueOnce(new Error('reviewer failed'));
      const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
      await expect(
        provider.translateSingle({ entityType: 'Magazine', entityId: 'm1', field, koreanText: '설명', mode: 'label' })
      ).rejects.toThrow('reviewer failed');
      expect(llm.completion).toHaveBeenCalledTimes(2);
    }
  );

  it('빈 optional source는 LLM 없이 빈 번역과 provenance를 반환한다', async () => {
    const llm = client();
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateSingle({
      entityType: 'Magazine',
      entityId: 'm1',
      field: 'summary',
      koreanText: '',
      mode: 'editorial',
    });
    expect(result.translatedText).toBe('');
    expect(llm.completion).not.toHaveBeenCalled();
  });

  it('reviewer가 토큰을 지우면 writer로 fallback하지 않는다', async () => {
    const llm = client();
    const original = llm.completion.getMockImplementation()!;
    llm.completion.mockImplementationOnce(original).mockResolvedValueOnce({ content: 'No protected tokens' });
    await expect(
      new LlmTranslationProvider(llm as unknown as LlmClient).translateSingle({
        entityType: 'Product',
        entityId: 'p1',
        field: 'description',
        koreanText: '<p>설명</p>',
        mode: 'editorial',
      })
    ).rejects.toThrow(/placeholder/);
  });

  const plainCases: Array<{
    entityType: string;
    field: string;
    mode: 'label' | 'product_copy' | 'editorial';
    source: string;
    english: string;
  }> = [
    {
      entityType: 'Product',
      field: 'name',
      mode: 'label',
      source: '    들여쓰기 제품명',
      english: 'Indented product name',
    },
    {
      entityType: 'ProductFeature',
      field: 'summary',
      mode: 'product_copy',
      source: '`백틱 기능 요약` 정상 문장',
      english: '`Backtick feature summary` normal sentence',
    },
    {
      entityType: 'Magazine',
      field: 'title',
      mode: 'editorial',
      source: '```\n펜스 잡지 제목\n```',
      english: '```\nFenced magazine title\n```',
    },
    {
      entityType: 'Magazine',
      field: 'summary',
      mode: 'editorial',
      source: '일반 잡지 요약',
      english: 'Normal magazine summary',
    },
  ];

  it.each(plainCases)(
    '$entityType $field의 들여쓰기·backtick·fence 원문도 placeholder 없이 번역한다',
    async ({ entityType, field, mode, source, english }) => {
      const prompts: string[] = [];
      const llm = {
        getConfig: vi.fn().mockResolvedValue({ model: 'plain-model' }),
        completion: vi.fn().mockImplementation(async (_model, messages) => {
          const prompt = messages[1].content as string;
          prompts.push(prompt);
          const text = prompt.includes('[영어 번역 초안]\n')
            ? prompt.split('[영어 번역 초안]\n')[1]!
            : prompt.split('번역할 원문:\n')[1]!;
          return { content: text.replaceAll(source, english) };
        }),
      };
      const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateSingle({
        entityType,
        entityId: 'entity-1',
        field,
        koreanText: source,
        mode,
      });
      // The Writer must receive the Korean itself, never a document placeholder.
      expect(prompts[0]).toContain(source);
      expect(prompts[0]).not.toContain('⟦HTML_');
      expect(result.translatedText).toBe(english);
      expect(result.translatedText).not.toBe(source);
      if (prompts.length > 1) {
        expect(prompts[1]).toContain(source);
        expect(prompts[1]).toContain(english);
      }
    }
  );

  it('bundle name/summary/features의 literal 표기는 번역되고 description의 code literal은 보존한다', async () => {
    const bundle = {
      productId: 'p1',
      name: '    들여쓰기 제품명',
      summary: '`백틱 요약` 정상 문장',
      description: '<p>설명 <code>literal-code</code> 한국어</p>',
      features: [{ id: 'f-1', name: '```펜스 기능명```', summary: '    들여쓰기 기능 요약' }],
    };
    const prompts: string[] = [];
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'bundle-model' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const prompt = messages[1].content as string;
        prompts.push(prompt);
        const json = prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!;
        return {
          content: json
            .replaceAll('    들여쓰기 제품명', 'Indented product name')
            .replaceAll('`백틱 요약` 정상 문장', '`Backtick summary` normal sentence')
            .replaceAll('설명', 'Description')
            .replaceAll('한국어', 'Korean')
            .replaceAll('```펜스 기능명```', '```Fenced feature name```')
            .replaceAll('    들여쓰기 기능 요약', 'Indented feature summary'),
        };
      }),
    };
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateProductBundle(bundle);
    expect(prompts[0]).toContain('    들여쓰기 제품명');
    expect(prompts[0]).toContain('```펜스 기능명```');
    // The reverse case: a real code literal inside the document description stays hidden and preserved.
    expect(prompts[0]).not.toContain('literal-code');
    expect(result.product).toMatchObject({
      name: 'Indented product name',
      summary: '`Backtick summary` normal sentence',
      description: '<p>Description <code>literal-code</code> Korean</p>',
    });
    expect(result.features).toMatchObject([
      { id: 'f-1', name: '```Fenced feature name```', summary: 'Indented feature summary' },
    ]);
  });

  it('문서 필드의 literal backtick과 들여쓰기 code block 내용은 반대로 번역되지 않는다', async () => {
    const source = '본문 설명 `literal-code` 더보기\n\n    들여쓰기 코드 블록';
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'document-model' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const prompt = messages[1].content as string;
        const text = prompt.includes('[영어 번역 초안]\n')
          ? prompt.split('[영어 번역 초안]\n')[1]!
          : prompt.split('번역할 원문:\n')[1]!;
        return { content: text.replaceAll('본문 설명', 'Body text').replaceAll('더보기', 'See more') };
      }),
    };
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateSingle({
      entityType: 'Product',
      entityId: 'p1',
      field: 'description',
      koreanText: source,
      mode: 'editorial',
    });
    expect(result.translatedText).toBe('Body text `literal-code` See more\n\n    들여쓰기 코드 블록');
  });

  it.each([
    ['매거진은 code와 pre를 모두 숨기고', 'magazine'],
    ['상품 소개는 pre만 숨기고 한글이 든 code를 번역해', 'single'],
    ['묶음 번역도 pre만 숨기고 한글이 든 code를 번역해', 'bundle'],
  ] as const)('%s 나머지 바이트를 유지한다', async (_policy, path) => {
    const source =
      '본문 <code>  안내<span>중첩</span>\n\t리터럴 </code>\n\n<pre>  고정값\n<span>하위</span> </pre>\n\n더보기';
    const prompts: string[] = [];
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'document-model' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const prompt = messages[1].content as string;
        prompts.push(prompt);
        const text =
          path === 'bundle'
            ? prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!
            : prompt.includes('[한국어 원문]')
              ? prompt.split('[한국어 원문]\n')[1]!.split('\n\n[영어 번역 초안]')[0]!
              : prompt.split('번역할 원문:\n')[1]!;
        return { content: text.replaceAll('본문', 'Body').replaceAll('더보기', 'More').replaceAll('안내', 'Guide') };
      }),
    };
    const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
    const result =
      path === 'bundle'
        ? (await provider.translateProductBundle({ ...request, description: source })).product
        : await provider.translateSingle({
            entityType: path === 'magazine' ? 'Magazine' : 'Product',
            entityId: 'p1',
            field: path === 'magazine' ? 'content' : 'description',
            koreanText: source,
            mode: 'editorial',
          });
    expect(prompts).toHaveLength(2);
    for (const prompt of prompts) {
      expect(prompt).toContain('본문');
      for (const text of ['안내', '중첩', '리터럴']) expect(prompt.includes(text)).toBe(path !== 'magazine');
      for (const literal of ['고정값', '하위']) expect(prompt).not.toContain(literal);
    }
    const expected = `Body <code>  ${path === 'magazine' ? '안내' : 'Guide'}<span>중첩</span>\n\t리터럴 </code>\n\n<pre>  고정값\n<span>하위</span> </pre>\n\nMore`;
    const hash = `document:v1:${createHash('sha256').update(source).digest('hex')}`;
    if ('description' in result) {
      expect(result.description).toBe(expected);
      expect(result.descriptionSourceHash).toBe(hash);
    } else {
      expect(result.translatedText).toBe(expected);
      expect(result.sourceHash).toBe(hash);
    }
  });

  it.each([
    ['Product', 'description'],
    ['Magazine', 'content'],
    ['bundle', 'description'],
  ])('%s %s는 escaped HTML 본문을 두 단계로 번역하고 실제 literal과 목적지를 보존한다', async (entityType, field) => {
    const source =
      '\\<code> **본문** [안내][] \\</code> <code>  고정<span>하위</span>\r\n\t값 </code>\n\n\\<pre> [안내] 본문 \\</pre>\n\n<pre>  보존전용\n<span>리터럴</span> </pre>\n\n[안내]: <https://example.com/docs?x=1&amp;y=2>';
    const expected =
      '\\<code> **Final article** [Final guide][안내] \\</code> <code>  고정<span>하위</span>\r\n\t값 </code>\n\n\\<pre> [Final guide][안내] Final article \\</pre>\n\n<pre>  보존전용\n<span>리터럴</span> </pre>\n\n[안내]: <https://example.com/docs?x=1&amp;y=2>';
    const llm = referenceClient();
    const provider = new LlmTranslationProvider(llm as unknown as LlmClient);
    const result =
      entityType === 'bundle'
        ? (await provider.translateProductBundle({ ...request, description: source })).product
        : await provider.translateSingle({
            entityType,
            entityId: 'escaped-html-entity',
            field,
            koreanText: source,
            mode: 'editorial',
          });
    expect(llm.completion).toHaveBeenCalledTimes(2);
    const writer = llm.completion.mock.calls[0]![1][1].content as string;
    const reviewer = llm.completion.mock.calls[1]![1][1].content as string;
    for (const prompt of [writer, reviewer]) {
      expect(prompt).toContain('본문');
      expect(prompt).toContain('안내');
      for (const text of ['고정', '하위', '값']) expect(prompt.includes(text)).toBe(entityType !== 'Magazine');
      for (const literal of ['보존전용', '리터럴']) expect(prompt).not.toContain(literal);
    }
    expect(reviewer).toContain('Writer article');
    expect(reviewer).toContain('Writer guide');
    const hash = `document:v1:${createHash('sha256').update(source.replace(/\r\n/g, '\n')).digest('hex')}`;
    if ('description' in result) {
      expect(result.description).toBe(expected);
      expect(result.descriptionSourceHash).toBe(hash);
    } else {
      expect(result.translatedText).toBe(expected);
      expect(result.sourceHash).toBe(hash);
    }
  });

  it('응답을 감싼 ```json 안의 literal fence 값도 잘리지 않고 bundle로 저장한다', async () => {
    const bundle = {
      productId: 'p1',
      name: '이름',
      summary: '요약',
      description: '설명',
      features: [{ id: 'f-1', name: '```펜스 기능명```', summary: '조건' }],
    };
    const llm = {
      getConfig: vi.fn().mockResolvedValue({ model: 'fence-wrap-model' }),
      completion: vi.fn().mockImplementation(async (_model, messages) => {
        const prompt = messages[1].content as string;
        const json = prompt.split('번역할 원본 데이터 (JSON):\n')[1]!.split('\n\n검토할 번역 초안:')[0]!;
        const mapped = json
          .replaceAll('이름', 'Name')
          .replaceAll('요약', 'Summary')
          .replaceAll('설명', 'Description')
          .replaceAll('조건', 'Condition')
          .replaceAll('```펜스 기능명```', '```Fenced feature name```');
        return { content: '```json\n' + mapped + '\n```' };
      }),
    };
    const result = await new LlmTranslationProvider(llm as unknown as LlmClient).translateProductBundle(bundle);
    expect(result.features).toMatchObject([{ id: 'f-1', name: '```Fenced feature name```', summary: 'Condition' }]);
    expect(result.product.name).toBe('Name');
  });
});
