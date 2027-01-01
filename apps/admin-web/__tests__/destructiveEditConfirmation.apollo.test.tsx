// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pressEnter } from '../../../libs/products/feature/src/__tests__/fixtures/pressEnter';
import { ProductTranslationReview } from '../features/llm-jobs/ProductTranslationReview';
import { ScreenshotVisibleTextEditor } from '../features/products/ProductDetailScreenshotSection/ScreenshotVisibleTextEditor';
import { LlmSettingFormSection } from '../features/settings/LlmSettingFormSection';
import { ProductTagDictionary } from '../features/settings/ProductTagDictionary';
import { answerDiscard, blocksLeaving } from './fixtures/discardPrompt';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('@darun/utils-router', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
}));

function clientReplying(reply: (operationName: string, variables: Record<string, unknown>) => ApolloLink.Result) {
  const calls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push(operation.operationName ?? '');
          observer.next(reply(operation.operationName ?? '', operation.variables));
          observer.complete();
        })
    ),
  });
  return { client, calls };
}

function clientReplyingData(
  reply: (operationName: string, variables: Record<string, unknown>) => Record<string, unknown>
) {
  return clientReplying((name, variables) => ({ data: reply(name, variables) }));
}

const screenshotQuery = 'AdminScreenshotVisibleTextOnDetailSection';
const screenshotMutation = 'UpdateScreenshotVisibleTextOnDetailSection';
const deleteExample = { intent: 'DELETE_CONFIRMATION', excerpt: '삭제할까요?' };
const permissionExample = { intent: 'PERMISSION_RATIONALE', excerpt: '알림 권한이 필요합니다.' };

const screenshot = {
  __typename: 'AdminScreenshotVisibleText',
  id: 'shot-1',
  imageUrl: 'https://example.com/shot.png',
  imageAlt: '결제 화면',
  imageRevision: 1,
  visibleText: '공개 중인 결제 안내 문구\n삭제할까요?\n알림 권한이 필요합니다.',
  basedOnImageRevision: 1,
  textVersion: 1,
  writingExamples: [deleteExample, permissionExample],
};

function renderScreenshotEditor(client: ApolloClient) {
  render(
    <ApolloProvider client={client}>
      <ScreenshotVisibleTextEditor id="shot-1" productId="product-1" onClose={() => {}} />
    </ApolloProvider>
  );
}

const manualTranslation = {
  __typename: 'AdminProductTranslationField',
  field: 'summary',
  source: '편집 도구',
  sourceHash: 'hash',
  sourceRevision: '1',
  machineValue: 'Editing tool',
  machineStatus: 'current',
  manualValue: 'Hand-tuned editor summary',
  manualStatus: 'current',
  revision: '1',
  publishedValue: 'Hand-tuned editor summary',
  publishedOrigin: 'manual',
  fallbackReason: null,
};

afterEach(() => cleanup());

describe('되돌릴 수 없는 관리자 편집의 확인', () => {
  it('화면 속 문구 지우기는 지워질 문구를 보여 주고, 확인 전에는 서버에 쓰지 않는다', async () => {
    const inputs: unknown[] = [];
    const { client, calls } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: screenshot } };
      inputs.push(variables['input']);
      return {
        data: {
          updateScreenshotVisibleText: {
            ...screenshot,
            visibleText: null,
            basedOnImageRevision: null,
            writingExamples: [],
            textVersion: 2,
          },
        },
      };
    });
    renderScreenshotEditor(client);

    fireEvent.click(await screen.findByRole('button', { name: '저장된 문구 지우기' }));
    const dialog = screen.getByRole('dialog', { name: '저장된 문구를 지울까요?' });
    expect(dialog.textContent).toContain('공개 중인 결제 안내 문구');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(calls).not.toContain(screenshotMutation);

    fireEvent.click(screen.getByRole('button', { name: '저장된 문구 지우기' }));
    fireEvent.click(screen.getByRole('button', { name: '문구 지우기' }));
    await screen.findByText('저장된 문구를 지웠습니다.');
    expect(inputs).toEqual([
      {
        id: 'shot-1',
        productId: 'product-1',
        expectedImageRevision: 1,
        expectedTextVersion: 1,
        visibleText: null,
        writingExamples: [],
      },
    ]);
    client.stop();
  });

  it.each([
    ['화면에서 확인한 문구', '새로 옮겨 적은 문구'],
    ['발췌 문구', '삭제할까요?'],
  ])('%s에 저장하지 않은 입력이 있을 때만 문구와 함께 버려진다고 알린다', async (label, value) => {
    const { client } = clientReplyingData(() => ({ adminScreenshotVisibleText: screenshot }));
    renderScreenshotEditor(client);
    const warning = '아직 저장하지 않은 편집도 함께 버려집니다.';

    fireEvent.click(await screen.findByRole('button', { name: '저장된 문구 지우기' }));
    expect(screen.getByRole('dialog').textContent).not.toContain(warning);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));

    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: '저장된 문구 지우기' }));
    expect(screen.getByRole('dialog').textContent).toContain(warning);
    client.stop();
  });

  it('영어 수동 교정 해제는 삭제될 교정본을 보여 주고, 확인 전에는 서버에서 지우지 않는다', async () => {
    const { client, calls } = clientReplying(name =>
      name === 'RemoveProductTranslationOverrideOnAdmin'
        ? { data: { removeAdminProductTranslationOverride: true } }
        : { data: { adminProductTranslationReview: [manualTranslation] } }
    );
    render(
      <ApolloProvider client={client}>
        <ProductTranslationReview productId="product-1" />
      </ApolloProvider>
    );

    fireEvent.click(screen.getByText('영어 번역 확인 및 교정'));
    fireEvent.click(await screen.findByRole('button', { name: '요약 수동 교정 해제' }));
    const dialog = screen.getByRole('dialog', { name: '요약 수동 교정을 해제할까요?' });
    expect(dialog.textContent).toContain('Hand-tuned editor summary');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(calls).not.toContain('RemoveProductTranslationOverrideOnAdmin');

    fireEvent.click(screen.getByRole('button', { name: '요약 수동 교정 해제' }));
    fireEvent.click(screen.getByRole('button', { name: '교정 해제' }));
    await waitFor(() => expect(calls).toContain('RemoveProductTranslationOverrideOnAdmin'));
    client.stop();
  });

  it.each([
    ['current', 'Editing tool', '자동 번역', '한국어 원문'],
    ['stale', 'Old editing tool', '한국어 원문', '자동 번역'],
    ['missing', null, '한국어 원문', '자동 번역'],
  ])(
    '자동 번역이 %s이면 영어 수동 교정을 해제한 뒤 영어 페이지에 나올 내용을 알린다',
    async (machineStatus, machineValue, shown, notShown) => {
      const { client } = clientReplyingData(() => ({
        adminProductTranslationReview: [{ ...manualTranslation, machineStatus, machineValue }],
      }));
      render(
        <ApolloProvider client={client}>
          <ProductTranslationReview productId="product-1" />
        </ApolloProvider>
      );
      fireEvent.click(screen.getByText('영어 번역 확인 및 교정'));
      fireEvent.click(await screen.findByRole('button', { name: '요약 수동 교정 해제' }));
      const dialog = screen.getByRole('dialog', { name: '요약 수동 교정을 해제할까요?' });
      expect(dialog.textContent).toContain(`공개 영어 페이지에 ${shown}이 나오고`);
      expect(dialog.textContent).not.toContain(`${notShown}이 나오고`);
      client.stop();
    }
  );

  it('영어 교정문을 실제로 고쳤을 때만 이동 전에 묻고, 저장에 실패하면 계속 보호하다가 성공하면 해제한다', async () => {
    const saves: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name !== 'SaveProductTranslationOverrideOnAdmin') {
        return { data: { adminProductTranslationReview: [manualTranslation] } };
      }
      saves.push(variables['input']);
      return saves.length === 1
        ? { errors: [{ message: '저장 실패' }] }
        : { data: { saveAdminProductTranslationOverride: true } };
    });
    render(
      <ApolloProvider client={client}>
        <a href="/products/other">다른 서비스</a>
        <ProductTranslationReview productId="product-1" />
      </ApolloProvider>
    );
    const editor = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: '요약 영어 교정문' });
    const leave = () => fireEvent.click(screen.getByText('다른 서비스'));
    const save = () => fireEvent.click(screen.getByRole('button', { name: '교정 저장' }));

    fireEvent.click(screen.getByRole('button', { name: '영어 번역 확인 및 교정' }));
    fireEvent.click(await screen.findByRole('button', { name: '요약 교정하기' }));
    expect(blocksLeaving()).toBe(false);
    fireEvent.change(editor(), { target: { value: 'Rewritten summary' } });
    expect(blocksLeaving()).toBe(true);
    fireEvent.change(editor(), { target: { value: manualTranslation.manualValue } });
    expect(blocksLeaving()).toBe(false);

    fireEvent.change(editor(), { target: { value: 'Rewritten summary' } });
    leave();
    answerDiscard('계속 수정', '저장하지 않고 나갈까요?');
    expect(editor().value).toBe('Rewritten summary');
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(blocksLeaving()).toBe(true);
    leave();
    answerDiscard('계속 수정', '저장하지 않고 나갈까요?');
    fireEvent.click(screen.getByRole('button', { name: '영어 번역 확인 및 교정' }));
    expect((await screen.findByRole<HTMLTextAreaElement>('textbox', { name: '요약 영어 교정문' })).value).toBe(
      'Rewritten summary'
    );

    await waitFor(() => expect(screen.getByRole('button', { name: '교정 저장' })).toHaveProperty('disabled', false));
    save();
    await screen.findByText('변경을 저장하지 못했습니다.');
    expect(blocksLeaving()).toBe(true);
    save();
    await screen.findByText('교정본을 저장했습니다.');
    expect(blocksLeaving()).toBe(false);
    expect(saves).toEqual([
      {
        productId: 'product-1',
        field: 'summary',
        sourceHash: 'hash',
        sourceRevision: '1',
        expectedRevision: '1',
        value: 'Rewritten summary',
      },
      expect.objectContaining({ sourceHash: 'hash', expectedRevision: '1', value: 'Rewritten summary' }),
    ]);
    client.stop();
  });

  it('고친 영어 교정문은 편집을 취소하기 전에 버릴지 묻고, 고치지 않았으면 바로 닫는다', async () => {
    const { client } = clientReplyingData(() => ({ adminProductTranslationReview: [manualTranslation] }));
    render(
      <ApolloProvider client={client}>
        <ProductTranslationReview productId="product-1" />
      </ApolloProvider>
    );
    const editor = () => screen.queryByRole<HTMLTextAreaElement>('textbox', { name: '요약 영어 교정문' });
    const edit = () => fireEvent.click(screen.getByRole('button', { name: '요약 교정하기' }));
    const cancel = () => fireEvent.click(screen.getByRole('button', { name: '편집 취소' }));

    fireEvent.click(screen.getByRole('button', { name: '영어 번역 확인 및 교정' }));
    await screen.findByRole('button', { name: '요약 교정하기' });
    edit();
    cancel();
    expect(editor()).toBeNull();

    edit();
    fireEvent.change(editor()!, { target: { value: 'Rewritten summary' } });
    cancel();
    answerDiscard('계속 수정');
    expect(editor()?.value).toBe('Rewritten summary');
    cancel();
    answerDiscard('변경 내용 버리기');
    expect(editor()).toBeNull();
    expect(blocksLeaving()).toBe(false);
    edit();
    expect(editor()?.value).toBe(manualTranslation.manualValue);
    client.stop();
  });

  it('교정본을 저장한 뒤 새 값을 읽기 전에는 이전 값으로 다시 교정할 수 없다', async () => {
    let releaseReview: (() => void) | undefined;
    let saved = false;
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            const reply = (data: Record<string, unknown>) => {
              observer.next({ data });
              observer.complete();
            };
            if (operation.operationName === 'SaveProductTranslationOverrideOnAdmin') {
              saved = true;
              reply({ saveAdminProductTranslationOverride: true });
            } else if (saved) {
              releaseReview = () =>
                reply({
                  adminProductTranslationReview: [
                    { ...manualTranslation, manualValue: 'Rewritten summary', revision: '2' },
                  ],
                });
            } else reply({ adminProductTranslationReview: [manualTranslation] });
          })
      ),
    });
    render(
      <ApolloProvider client={client}>
        <ProductTranslationReview productId="product-1" />
      </ApolloProvider>
    );
    const edit = () => screen.getByRole('button', { name: '요약 교정하기' });
    const editor = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: '요약 영어 교정문' });
    fireEvent.click(screen.getByRole('button', { name: '영어 번역 확인 및 교정' }));
    fireEvent.click(await screen.findByRole('button', { name: '요약 교정하기' }));
    fireEvent.change(editor(), { target: { value: 'Rewritten summary' } });
    fireEvent.click(screen.getByRole('button', { name: '교정 저장' }));

    await screen.findByText('교정본을 저장했습니다.');
    await waitFor(() => expect(releaseReview).toBeDefined());
    await act(async () => {});
    expect(edit()).toHaveProperty('disabled', true);
    await act(async () => releaseReview?.());
    expect(edit()).toHaveProperty('disabled', false);
    fireEvent.click(edit());
    expect(editor().value).toBe('Rewritten summary');
    client.stop();
  });

  describe('LLM 설정 저장으로 지워지는 키', () => {
    const llmSetting = {
      __typename: 'LlmSetting',
      id: 'setting-1',
      endpoint: 'https://openrouter.ai/api/v1',
      apiKeyMasked: 'sk-or-****abcd',
      braveApiKeyMasked: 'BSA****wxyz',
      model: 'google/gemini-2.5-flash',
      thinkingLevel: null,
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    function renderLlmSetting() {
      const saved: Record<string, unknown>[] = [];
      const { client, calls } = clientReplyingData((name, variables) => {
        if (name !== 'UpdateLlmSettingOnLlmSettingFormSection') return { llmSetting };
        saved.push(variables);
        return { updateLlmSetting: llmSetting };
      });
      render(
        <ApolloProvider client={client}>
          <LlmSettingFormSection />
        </ApolloProvider>
      );
      return { client, calls, saved };
    }

    it('엔드포인트를 바꾸며 키를 비우면 지워질 API 키를 보여 주고, 확인 전에는 저장하지 않는다', async () => {
      const { client, saved } = renderLlmSetting();
      fireEvent.change(await screen.findByLabelText('API 엔드포인트 URL'), {
        target: { value: 'https://api.openai.com/v1' },
      });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));

      const dialog = screen.getByRole('dialog', { name: '등록된 키를 지우고 저장할까요?' });
      expect(dialog.textContent).toContain('API 키 sk-or-****abcd');
      expect(dialog.textContent).toContain('엔드포인트를 바꾸면서 새 API 키를 입력하지 않았습니다.');
      expect(dialog.textContent).not.toContain('Brave Search 키');
      fireEvent.click(screen.getByRole('button', { name: '취소' }));
      expect(saved).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      fireEvent.click(screen.getByRole('button', { name: '키 지우고 저장' }));
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({ endpoint: 'https://api.openai.com/v1' });
      expect(saved[0]).not.toHaveProperty('apiKey');
      client.stop();
    });

    it('저장한 Brave Search 키가 없으면 등록됨 대신 환경변수를 쓴다고 알리고 삭제 버튼을 두지 않는다', async () => {
      const { client } = clientReplyingData(() => ({ llmSetting: { ...llmSetting, braveApiKeyMasked: null } }));
      render(
        <ApolloProvider client={client}>
          <LlmSettingFormSection />
        </ApolloProvider>
      );
      expect((await screen.findByLabelText<HTMLInputElement>('Brave Search 키')).placeholder).toBe(
        '비워두면 환경변수(BRAVE_API_KEY) 사용'
      );
      expect(screen.getAllByRole('button', { name: '등록된 키 삭제' })).toHaveLength(1);
      client.stop();
    });

    it('삭제를 선택한 Brave Search 키는 무엇이 지워지는지 확인한 뒤에만 지운다', async () => {
      const { client, saved } = renderLlmSetting();
      await screen.findByLabelText('Brave Search 키');
      fireEvent.click(screen.getAllByRole('button', { name: '등록된 키 삭제' })[1]!);
      fireEvent.click(screen.getByRole('button', { name: '저장' }));

      const dialog = screen.getByRole('dialog', { name: '등록된 키를 지우고 저장할까요?' });
      expect(dialog.textContent).toContain('Brave Search 키 BSA****wxyz');
      expect(dialog.textContent).not.toContain('sk-or-****abcd');
      expect(saved).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: '키 지우고 저장' }));
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({ braveApiKey: '' });
      client.stop();
    });

    it.each(['https://openrouter.ai/api/v1/', 'https://openrouter.ai/api/v1/models'])(
      '같은 엔드포인트(%s)로 저장하면 키가 남으므로 확인 없이 저장한다',
      async endpoint => {
        const { client, saved } = renderLlmSetting();
        fireEvent.change(await screen.findByLabelText('API 엔드포인트 URL'), { target: { value: endpoint } });
        fireEvent.click(screen.getByRole('button', { name: '저장' }));

        expect(screen.queryByRole('dialog')).toBeNull();
        await waitFor(() => expect(saved).toHaveLength(1));
        client.stop();
      }
    );

    it.each([
      ['추론 강도', 'high', { thinkingLevel: 'high' }],
      ['기본 모델', 'openai/gpt-4o-mini', { model: 'openai/gpt-4o-mini' }],
      ['API 엔드포인트 URL', 'https://openrouter.ai/api/v1/', { endpoint: 'https://openrouter.ai/api/v1/' }],
      ['Brave Search 키', 'fixture-search-key', { braveApiKey: 'fixture-search-key' }],
    ])('%s만 바꾸면 그 항목만 보낸다', async (label, value, expected) => {
      const { client, saved } = renderLlmSetting();
      fireEvent.change(await screen.findByLabelText(label), { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toEqual(expected);
      client.stop();
    });

    it('새 API 키는 화면에 보이는 엔드포인트와 함께 보낸다', async () => {
      const { client, saved } = renderLlmSetting();
      fireEvent.change(await screen.findByLabelText('API 키'), { target: { value: 'fixture-new-key' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(saved).toEqual([{ endpoint: llmSetting.endpoint, apiKey: 'fixture-new-key' }]));
      client.stop();
    });

    it('추론 강도를 비우면 모델 기본값으로 되돌리는 빈 값을 보낸다', async () => {
      const saved: Record<string, unknown>[] = [];
      const setting = { ...llmSetting, thinkingLevel: 'high' };
      const { client } = clientReplyingData((name, variables) => {
        if (name !== 'UpdateLlmSettingOnLlmSettingFormSection') return { llmSetting: setting };
        saved.push(variables);
        return { updateLlmSetting: setting };
      });
      render(
        <ApolloProvider client={client}>
          <LlmSettingFormSection />
        </ApolloProvider>
      );
      fireEvent.change(await screen.findByLabelText('추론 강도'), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(saved).toEqual([{ thinkingLevel: '' }]));
      client.stop();
    });

    it.each(['High', 'turbo'])(
      '지원하지 않는 추론 강도 %s는 저장하지 않고 쓸 수 있는 값을 그 칸에 알린다',
      async level => {
        const { client, saved } = renderLlmSetting();
        const field = await screen.findByLabelText('추론 강도');
        fireEvent.change(field, { target: { value: level } });
        fireEvent.change(screen.getByLabelText('기본 모델'), { target: { value: 'openai/gpt-4o-mini' } });
        fireEvent.click(screen.getByRole('button', { name: '저장' }));

        await waitFor(() =>
          expect(screen.getByRole('alert').textContent).toContain('none, minimal, low, medium, high, xhigh, max')
        );
        expect(field.getAttribute('aria-invalid')).toBe('true');
        expect(saved).toHaveLength(0);
        client.stop();
      }
    );

    it.each(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])(
      '추론 강도 %s는 버튼으로 골라 저장할 수 있다',
      async level => {
        const { client, saved } = renderLlmSetting();
        await screen.findByLabelText('추론 강도');
        fireEvent.click(screen.getByRole('button', { name: level }));
        fireEvent.click(screen.getByRole('button', { name: '저장' }));
        await waitFor(() => expect(saved).toEqual([{ thinkingLevel: level }]));
        client.stop();
      }
    );

    it('화면을 연 뒤 캐시의 설정이 바뀌어도 직접 바꾸지 않은 항목은 보내지 않는다', async () => {
      const { client, saved } = renderLlmSetting();
      const thinkingLevel = await screen.findByLabelText('추론 강도');
      act(() => {
        client.cache.modify({
          id: client.cache.identify(llmSetting),
          fields: { endpoint: () => 'https://custom.example/v1', model: () => 'custom/model' },
        });
      });
      fireEvent.change(thinkingLevel, { target: { value: 'high' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(saved).toEqual([{ thinkingLevel: 'high' }]));
      client.stop();
    });

    it('저장한 값을 다시 처음 값으로 돌려도 바꾼 항목으로 보낸다', async () => {
      let current = llmSetting;
      const saved: Record<string, unknown>[] = [];
      const { client } = clientReplyingData((name, variables) => {
        if (name !== 'UpdateLlmSettingOnLlmSettingFormSection') return { llmSetting: current };
        saved.push(variables);
        current = { ...current, ...variables, updatedAt: `2026-12-0${saved.length + 1}T00:00:00.000Z` };
        return { updateLlmSetting: current };
      });
      render(
        <ApolloProvider client={client}>
          <LlmSettingFormSection />
        </ApolloProvider>
      );
      for (const [index, model] of ['openai/gpt-4o-mini', llmSetting.model].entries()) {
        fireEvent.change(await screen.findByLabelText('기본 모델'), { target: { value: model } });
        fireEvent.click(screen.getByRole('button', { name: '저장' }));
        await waitFor(() => expect(saved).toHaveLength(index + 1));
        await waitFor(() => expect(blocksLeaving()).toBe(false));
      }
      expect(saved).toEqual([{ model: 'openai/gpt-4o-mini' }, { model: llmSetting.model }]);
      client.stop();
    });

    it('바꾼 설정이 있을 때만 떠나기 전에 확인하고, 저장한 뒤에는 묻지 않는다', async () => {
      let current = llmSetting;
      const saved: Record<string, unknown>[] = [];
      const { client } = clientReplyingData((name, variables) => {
        if (name !== 'UpdateLlmSettingOnLlmSettingFormSection') return { llmSetting: current };
        saved.push(variables);
        current = { ...llmSetting, ...variables };
        return { updateLlmSetting: current };
      });
      render(
        <ApolloProvider client={client}>
          <LlmSettingFormSection />
        </ApolloProvider>
      );
      await screen.findByLabelText('API 엔드포인트 URL');
      expect(blocksLeaving()).toBe(false);

      fireEvent.change(screen.getByLabelText('API 키'), { target: { value: 'sk-new' } });
      expect(blocksLeaving()).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(saved).toHaveLength(1));
      await waitFor(() => expect(blocksLeaving()).toBe(false));
      client.stop();
    });

    it('잘못된 엔드포인트는 그 칸에, 저장 실패는 버튼 위에 남긴다', async () => {
      const failing = new ApolloClient({
        cache: new InMemoryCache(),
        link: new ApolloLink(
          operation =>
            new Observable(observer => {
              if (operation.operationName === 'UpdateLlmSettingOnLlmSettingFormSection') {
                observer.error(new Error('설정 저장 거부'));
                return;
              }
              observer.next({ data: { llmSetting } });
              observer.complete();
            })
        ),
      });
      render(
        <ApolloProvider client={failing}>
          <LlmSettingFormSection />
        </ApolloProvider>
      );
      const endpoint = await screen.findByLabelText('API 엔드포인트 URL');
      fireEvent.change(endpoint, { target: { value: 'ftp://openrouter.ai/api/v1' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      expect(endpoint.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByRole('alert').textContent).toBe('API 엔드포인트는 http:// 또는 https:// 로 시작해야 합니다.');

      fireEvent.change(endpoint, { target: { value: 'https://openrouter.ai/api/v1' } });
      fireEvent.change(screen.getByLabelText('API 키'), { target: { value: 'sk-new' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('설정 저장 거부'));
      expect(endpoint.getAttribute('aria-invalid')).not.toBe('true');
      failing.stop();
    });

    it.each([
      ['Enter', { keyCode: 13 }],
      ['한글을 조합하는 중의 Enter', { isComposing: true, keyCode: 229 }],
      ['조합을 확정하는 Enter', { isComposing: false, keyCode: 229 }],
    ])('모델 검색칸에서 %s를 눌러도 저장하지 않고 창과 고치던 설정을 남긴다', async (_, key) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ data: [{ id: 'vendor/search-target' }, { id: 'vendor/other' }] }))
      );
      try {
        const { client, saved } = renderLlmSetting();
        const endpoint = await screen.findByLabelText<HTMLInputElement>('API 엔드포인트 URL');
        fireEvent.change(endpoint, { target: { value: 'https://openrouter.ai/api/v1/' } });
        fireEvent.change(screen.getByLabelText('추론 강도'), { target: { value: 'high' } });
        fireEvent.click(screen.getByRole('button', { name: '모델 목록' }));
        const search = await screen.findByRole('textbox', { name: '모델 검색' });
        await screen.findByRole('button', { name: /vendor\/other/ });
        fireEvent.change(search, { target: { value: 'search-target' } });

        await act(async () => pressEnter(search, key));
        expect(saved).toHaveLength(0);
        expect(screen.getByRole('dialog', { name: 'LLM 모델 선택' })).toBeDefined();
        expect(screen.getByRole('button', { name: /vendor\/search-target/ })).toBeDefined();
        expect(screen.queryByRole('button', { name: /vendor\/other/ })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: '닫기' }));
        expect(endpoint.value).toBe('https://openrouter.ai/api/v1/');
        expect(screen.getByLabelText<HTMLInputElement>('추론 강도').value).toBe('high');
        fireEvent.click(screen.getByRole('button', { name: '저장' }));
        await waitFor(() =>
          expect(saved).toEqual([{ endpoint: 'https://openrouter.ai/api/v1/', thinkingLevel: 'high' }])
        );
        client.stop();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it.each([
      ['API 엔드포인트 URL', 'API 엔드포인트를 입력해 주세요.', 'https://openrouter.ai/api/v1/', 'endpoint'],
      ['기본 모델', '기본 모델을 입력해 주세요.', 'openai/gpt-4o-mini', 'model'],
    ])('%s에 공백만 넣으면 다른 설정도 저장하지 않고 그 칸에 알린다', async (label, message, restored, variable) => {
      const { client, saved } = renderLlmSetting();
      const field = await screen.findByLabelText(label);
      fireEvent.change(field, { target: { value: '   ' } });
      fireEvent.change(screen.getByLabelText('추론 강도'), { target: { value: 'high' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));

      await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(message));
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(field.getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
      expect(saved).toHaveLength(0);

      fireEvent.change(field, { target: { value: `  ${restored}  ` } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await waitFor(() => expect(saved).toEqual([{ [variable]: restored, thinkingLevel: 'high' }]));
      expect(screen.queryByRole('alert')).toBeNull();
      client.stop();
    });

    it('등록된 키가 있는 주소에서 키 칸을 비운 채 모델 목록 조회가 실패할 때만 키를 다시 입력하라고 안내한다', async () => {
      const lookups: unknown[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, options: RequestInit) => {
          lookups.push(JSON.parse(options.body as string));
          return Response.json({ error: '모델 공급자가 API 키를 요구합니다.' }, { status: 502 });
        })
      );
      try {
        const { client } = renderLlmSetting();
        const endpoint = await screen.findByLabelText('API 엔드포인트 URL');
        const lookUp = async () => {
          fireEvent.click(screen.getByRole('button', { name: '모델 목록' }));
          await screen.findByText('모델 공급자가 API 키를 요구합니다.');
          const guided = screen.queryByText(/등록된 API 키는 이 목록을 조회할 때 쓰지 않습니다/) !== null;
          fireEvent.click(screen.getByRole('button', { name: '닫기' }));
          return guided;
        };

        expect(await lookUp()).toBe(true);
        fireEvent.change(endpoint, { target: { value: 'https://openrouter.ai/api/v1/models' } });
        expect(await lookUp()).toBe(true);
        fireEvent.change(endpoint, { target: { value: 'https://api.openai.com/v1' } });
        expect(await lookUp()).toBe(false);
        fireEvent.change(endpoint, { target: { value: llmSetting.endpoint } });
        fireEvent.change(screen.getByLabelText('API 키'), { target: { value: 'fixture-new-key' } });
        expect(await lookUp()).toBe(false);

        expect(lookups).toEqual([
          { endpoint: 'https://openrouter.ai/api/v1' },
          { endpoint: 'https://openrouter.ai/api/v1/models' },
          { endpoint: 'https://api.openai.com/v1' },
          { endpoint: 'https://openrouter.ai/api/v1', apiKey: 'fixture-new-key' },
        ]);
        client.stop();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('엔드포인트를 바꿔도 새 API 키를 입력하면 확인 없이 교체한다', async () => {
      const { client, saved } = renderLlmSetting();
      fireEvent.change(await screen.findByLabelText('API 엔드포인트 URL'), {
        target: { value: 'https://api.openai.com/v1' },
      });
      fireEvent.change(screen.getByLabelText('API 키'), { target: { value: 'sk-new' } });
      fireEvent.click(screen.getByRole('button', { name: '저장' }));

      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0]).toMatchObject({ apiKey: 'sk-new' });
      client.stop();
    });
  });

  it('상품 태그 통합은 통합 내용을 다시 보여 주고, 확인 전에는 서버에 쓰지 않는다', async () => {
    const tag = (id: string, name: string) => ({
      __typename: 'AdminProductTagSearchResult',
      id,
      name,
      representativeId: null,
      representativeName: null,
    });
    const product = (id: string, name: string) => ({
      __typename: 'AdminProductTagLinkedProduct',
      id,
      name,
      slug: id,
    });
    const { client, calls } = clientReplyingData(name => {
      if (name === 'MergeAdminProductTags') return { mergeAdminProductTags: 2 };
      if (name === 'AdminProductTagDictionaryPreview') {
        return {
          adminProductTagMergePreview: {
            __typename: 'AdminProductTagMergePreview',
            representativeName: '협업',
            sourceName: '콜라보',
            representativeCount: 3,
            sourceCount: 2,
            overlapCount: 1,
            overlappingProductIds: ['p-1'],
            aliases: ['콜라보'],
            previewKey: 'preview-1',
            representativeProducts: [product('p-1', '노션'), product('p-2', '슬랙')],
            sourceProducts: [product('p-1', '노션'), product('p-3', '피그마')],
          },
        };
      }
      return { adminProductTagSearch: [tag('tag-1', '협업'), tag('tag-2', '콜라보')] };
    });
    render(
      <ApolloProvider client={client}>
        <ProductTagDictionary />
      </ApolloProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: '협업 검색 결과의 대표 태그 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '콜라보을(를) 통합할 태그로 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '통합 미리보기' }));
    fireEvent.click(await screen.findByRole('button', { name: '태그 통합 확정' }));

    const dialog = screen.getByRole('dialog', { name: '태그를 통합할까요?' });
    expect(dialog.textContent).toContain('「콜라보」을(를) 「협업」의 별칭으로 합칩니다.');
    expect(dialog.textContent).toContain('연결 상품 2개가 대표 태그로 옮겨집니다.');
    expect(dialog.textContent).toContain('두 태그에 모두 연결된 상품 1개는 하나로 정리됩니다.');
    expect(dialog.textContent).toContain('관리 화면에서 되돌릴 수 없습니다.');
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(calls).not.toContain('MergeAdminProductTags');

    fireEvent.click(screen.getByRole('button', { name: '태그 통합 확정' }));
    fireEvent.click(screen.getByRole('button', { name: '태그 통합' }));
    await screen.findByText('콜라보을(를) 협업의 별칭으로 저장했습니다. 반영 상품 2개');
    expect(calls.filter(name => name === 'MergeAdminProductTags')).toHaveLength(1);
    client.stop();
  });
});

describe('화면 속 문구 사례 편집', () => {
  it('선택한 발췌를 추가하고 문구 정정으로 빠진 사례만 저장에서 제외한다', async () => {
    const retryExample = { intent: 'RETRY_AFTER_FAILURE', excerpt: '다시 시도해 주세요.' };
    const correctedText = '알림 권한이 필요합니다.\n저장에 실패했습니다. 다시 시도해 주세요.';
    const original = {
      ...screenshot,
      visibleText: `${screenshot.visibleText}\n저장에 실패했습니다. 다시 시도해 주세요.`,
      writingExamples: screenshot.writingExamples.map(example => ({
        __typename: 'ScreenshotWritingExample',
        ...example,
      })),
    };
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: original } };
      inputs.push(variables['input']);
      return {
        data: {
          updateScreenshotVisibleText: {
            ...screenshot,
            visibleText: correctedText,
            writingExamples: [permissionExample, retryExample],
            textVersion: 2,
          },
        },
      };
    });
    renderScreenshotEditor(client);

    const text = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: '화면에서 확인한 문구' });
    const start = original.visibleText.indexOf(retryExample.excerpt);
    text.setSelectionRange(start, start + retryExample.excerpt.length);
    fireEvent.click(screen.getByRole('button', { name: '선택한 문구 가져오기' }));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '발췌 문구' }).value).toBe(retryExample.excerpt);
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
    fireEvent.change(text, { target: { value: correctedText } });
    expect(screen.getByText(/수정한 문구에 없는 사례 1개/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs).toEqual([
      {
        id: 'shot-1',
        productId: 'product-1',
        expectedImageRevision: 1,
        expectedTextVersion: 1,
        visibleText: correctedText,
        writingExamples: [permissionExample, retryExample],
      },
    ]);
    expect(screen.queryByRole('button', { name: /삭제 전 확인 사례 제거/ })).toBeNull();
    client.stop();
  });

  it('사례를 모두 제거하면 문구를 지우지 않고 빈 목록을 저장한다', async () => {
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: screenshot } };
      inputs.push(variables['input']);
      return { data: { updateScreenshotVisibleText: { ...screenshot, writingExamples: [], textVersion: 2 } } };
    });
    renderScreenshotEditor(client);

    fireEvent.click(await screen.findByRole('button', { name: /삭제 전 확인 사례 제거/ }));
    fireEvent.click(screen.getByRole('button', { name: /권한 요청 이유 사례 제거/ }));
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs).toEqual([expect.objectContaining({ visibleText: screenshot.visibleText, writingExamples: [] })]);
    expect(screen.queryByRole('button', { name: /사례 제거/ })).toBeNull();
    client.stop();
  });

  it('정확한 발췌만 허용하며 유니코드 300자와 화면당 10개까지 추가할 수 있다', async () => {
    const atLimit = '😀'.repeat(300);
    const overLimit = `${atLimit}😀`;
    const existing = Array.from({ length: 9 }, (_, index) => ({
      intent: 'DELETE_CONFIRMATION',
      excerpt: `문구 ${index}`,
    }));
    const { client } = clientReplying(() => ({
      data: {
        adminScreenshotVisibleText: {
          ...screenshot,
          visibleText: [...existing.map(example => example.excerpt), overLimit, '다른 문구'].join('\n'),
          writingExamples: existing,
        },
      },
    }));
    renderScreenshotEditor(client);

    const excerpt = await screen.findByRole('textbox', { name: '발췌 문구' });
    const add = screen.getByRole<HTMLButtonElement>('button', { name: '사례 추가' });
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'DELETE_CONFIRMATION' } });
    for (const invalid of [' ', '문구 0', '이미지에 없는 단어', overLimit]) {
      fireEvent.change(excerpt, { target: { value: invalid } });
      expect(add.disabled).toBe(true);
    }
    fireEvent.change(excerpt, { target: { value: atLimit } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(screen.getByRole('button', { name: `삭제 전 확인 사례 제거: ${atLimit}` })).toBeTruthy();
    fireEvent.change(excerpt, { target: { value: '다른 문구' } });
    expect(add.disabled).toBe(true);
    client.stop();
  });

  it('사례만 편집하다 충돌하면 최신 문구와 다른 관리자가 추가한 사례를 덮어쓰지 않는다', async () => {
    const retryExample = { intent: 'RETRY_AFTER_FAILURE', excerpt: '결제 안내' };
    const remoteExample = { intent: 'PERMISSION_RATIONALE', excerpt: '연락처 접근 안내' };
    const refreshed = {
      ...screenshot,
      visibleText: `${screenshot.visibleText}\n연락처 접근 안내`,
      writingExamples: [...screenshot.writingExamples, remoteExample],
      textVersion: 2,
    };
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) {
        return { data: { adminScreenshotVisibleText: inputs.length ? refreshed : screenshot } };
      }
      inputs.push(variables['input']);
      return inputs.length === 1
        ? {
            errors: [
              {
                message: '다른 관리자가 문구를 변경했습니다.',
                extensions: { code: 'product-screenshot/text-changed' },
              },
            ],
          }
        : {
            data: {
              updateScreenshotVisibleText: {
                ...refreshed,
                writingExamples: [...refreshed.writingExamples, retryExample],
                textVersion: 3,
              },
            },
          };
    });
    renderScreenshotEditor(client);

    fireEvent.change(await screen.findByRole('textbox', { name: '발췌 문구' }), {
      target: { value: retryExample.excerpt },
    });
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    fireEvent.click(await screen.findByRole('button', { name: '최신 이미지와 문구 불러오기' }));
    await screen.findByRole('button', { name: /권한 요청 이유 사례 제거: 연락처 접근 안내/ });
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs[1]).toMatchObject({
      expectedTextVersion: 2,
      visibleText: refreshed.visibleText,
      writingExamples: [...refreshed.writingExamples, retryExample],
    });
    client.stop();
  });

  it('이미지 충돌 뒤에 미저장 발췌를 보여 주되 새 이미지에 자동 저장하지 않는다', async () => {
    const refreshed = { ...screenshot, imageRevision: 2, textVersion: 2, writingExamples: [] };
    const inputs: unknown[] = [];
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) {
        return { data: { adminScreenshotVisibleText: inputs.length ? refreshed : screenshot } };
      }
      inputs.push(variables['input']);
      return inputs.length === 1
        ? {
            errors: [{ message: '이미지가 변경되었습니다.', extensions: { code: 'product-screenshot/image-changed' } }],
          }
        : { data: { updateScreenshotVisibleText: { ...refreshed, basedOnImageRevision: 2, textVersion: 3 } } };
    });
    renderScreenshotEditor(client);

    const excerpt = await screen.findByRole('textbox', { name: '발췌 문구' });
    fireEvent.change(excerpt, { target: { value: '공개 중인 결제 안내 문구' } });
    fireEvent.change(screen.getByRole('combobox', { name: '의도' }), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
    fireEvent.change(excerpt, { target: { value: '알림 권한이 필요합니다.' } });
    fireEvent.click(screen.getByRole('button', { name: '문구 저장' }));
    fireEvent.click(await screen.findByRole('button', { name: '최신 이미지와 문구 불러오기' }));
    const save = await screen.findByRole('button', { name: '현재 이미지에서 확인하고 저장' });
    const previous = screen.getByText('이전 이미지에서 작성한 발췌').closest('details');
    expect(previous?.textContent).toContain('공개 중인 결제 안내 문구');
    expect(previous?.textContent).toContain('알림 권한이 필요합니다.');
    expect(screen.queryByRole('button', { name: /사례 제거/ })).toBeNull();
    fireEvent.click(save);
    await screen.findByText('화면 속 문구를 저장했습니다.');
    expect(inputs[1]).toEqual({
      id: 'shot-1',
      productId: 'product-1',
      expectedImageRevision: 2,
      expectedTextVersion: 2,
      visibleText: screenshot.visibleText,
    });
    client.stop();
  });
});

describe('저장하지 않은 화면 속 문구', () => {
  const closeTitle = '저장하지 않고 닫을까요?';
  const visibleText = () => screen.getByLabelText<HTMLTextAreaElement>('화면에서 확인한 문구');
  const close = () => fireEvent.click(screen.getByRole('button', { name: '닫기' }));

  async function openEditor() {
    const { client } = clientReplying((name, variables) => {
      if (name === screenshotQuery) return { data: { adminScreenshotVisibleText: screenshot } };
      const input = variables['input'] as { visibleText: string | null };
      return {
        data: { updateScreenshotVisibleText: { ...screenshot, visibleText: input.visibleText, textVersion: 2 } },
      };
    });
    const onClose = vi.fn();
    const onNavigate = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <ApolloProvider client={client}>
        <ScreenshotVisibleTextEditor id="shot-1" productId="product-1" onClose={onClose} />
        <a href="/magazines" onClick={event => !event.defaultPrevented && onNavigate(event)}>
          매거진
        </a>
      </ApolloProvider>
    );
    await screen.findByLabelText('화면에서 확인한 문구');
    return { client, onClose, onNavigate };
  }

  function addExample(excerpt: string) {
    fireEvent.change(screen.getByLabelText('발췌 문구'), { target: { value: excerpt } });
    fireEvent.change(screen.getByLabelText('의도'), { target: { value: 'RETRY_AFTER_FAILURE' } });
    fireEvent.click(screen.getByRole('button', { name: '사례 추가' }));
  }

  const removeExample = () =>
    fireEvent.click(screen.getByRole('button', { name: `삭제 전 확인 사례 제거: ${deleteExample.excerpt}` }));

  it.each([
    ['문구만 고치면', () => fireEvent.change(visibleText(), { target: { value: '새로 옮겨 적은 문구' } })],
    ['문구 사례만 추가하면', () => addExample('공개 중인 결제')],
    ['문구 사례만 빼면', removeExample],
  ])('%s 닫거나 떠나기 전에 묻고, 계속 수정하면 입력을 남긴다', async (_, edit) => {
    const { client, onClose, onNavigate } = await openEditor();
    expect(blocksLeaving()).toBe(false);
    edit();
    const edited = visibleText().value;
    const examples = screen
      .queryAllByRole('button', { name: /사례 제거/ })
      .map(button => button.getAttribute('aria-label'));

    close();
    answerDiscard('계속 수정');
    expect(onClose).not.toHaveBeenCalled();
    expect(visibleText().value).toBe(edited);
    expect(
      screen.queryAllByRole('button', { name: /사례 제거/ }).map(button => button.getAttribute('aria-label'))
    ).toEqual(examples);

    expect(blocksLeaving()).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: '매거진' }));
    expect(screen.getByRole('dialog', { name: '저장하지 않고 나갈까요?' })).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
    answerDiscard('계속 수정', '저장하지 않고 나갈까요?');

    close();
    answerDiscard('변경 내용 버리기');
    expect(onClose).toHaveBeenCalledOnce();
    client.stop();
  });

  it.each([
    ['고친 것이 없으면', () => {}],
    [
      '고친 문구를 되돌리면',
      () => {
        fireEvent.change(visibleText(), { target: { value: '새로 옮겨 적은 문구' } });
        fireEvent.change(visibleText(), { target: { value: screenshot.visibleText } });
      },
    ],
    [
      '추가한 사례를 다시 빼면',
      () => {
        addExample('공개 중인 결제');
        fireEvent.click(screen.getByRole('button', { name: '실패 후 재시도 사례 제거: 공개 중인 결제' }));
      },
    ],
  ])('%s 묻지 않고 닫는다', async (_, edit) => {
    const { client, onClose } = await openEditor();
    edit();
    expect(blocksLeaving()).toBe(false);
    close();
    expect(screen.queryByRole('dialog', { name: closeTitle })).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    client.stop();
  });
});
