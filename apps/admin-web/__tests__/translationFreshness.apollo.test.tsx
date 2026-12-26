// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { EditProductInfo } from '@darun/products-feature';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { TranslationRecovery } from '../features/llm-jobs/TranslationRecovery';
import { ProductDetailDescriptionSection } from '../features/products/ProductDetailDescriptionSection/ProductDetailDescriptionSection';
import { ProductDetailFeatureSection } from '../features/products/ProductDetailFeatureSection/ProductDetailFeatureSection';
import {
  ProductDetailHeaderActions,
  ProductDetailStatus,
} from '../features/products/ProductDetailInfoSection/ProductDetailInfoSection';
import { answerDiscard, closeWindow } from './fixtures/discardPrompt';
import { installPreviewDialog, openDraftPreview } from './fixtures/draftPreview';

vi.stubGlobal('crypto', webcrypto);

vi.mock('@darun/products-feature', async () => ({
  ...(await import('../../../libs/products/feature/src/EditProductInfo/EditProductInfo')),
  ...(await import('../../../libs/products/feature/src/EditProductDescription/EditProductDescription')),
  ...(await import('../../../libs/products/feature/src/EditProductFeatureItem/EditProductFeatureItem')),
  ...(await import('../../../libs/products/feature/src/ProductFeatureTable/ProductFeatureTable')),
  ...(await import('../../../libs/products/feature/src/GenerateProductDescriptionButton/GenerateProductDescriptionButton')),
  ...(await import('../../../libs/products/feature/src/ProductContentDraft')),
  ProductInfo: () => null,
  ProductDescription: () => null,
  IndexProductButton: () => null,
  PublishProductButton: () => null,
  ProductContentReviewPanel: () => null,
  contentReviewAnchor: 'product-content-review',
}));
vi.mock('@darun/ui-admin', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/ui-admin')>()),
  Editor: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="설명" value={value} onChange={event => onChange(event.target.value)} />
  ),
}));
vi.mock('@darun/utils-router', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/products/sample',
  useSearchParams: () => searchParams,
  useReplaceSearchParams: () => vi.fn(),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('@emoji-mart/react', () => ({ default: () => null }));

let searchParams = new URLSearchParams();
const clients: ApolloClient[] = [];
afterEach(() => {
  searchParams = new URLSearchParams();
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function mount({ deferDraftStates = false } = {}) {
  const otherProduct = {
    __typename: 'Product',
    id: 'product-b',
    name: 'Other service',
    summary: 'Other summary',
  };
  const product = {
    __typename: 'Product',
    id: 'product-a',
    name: 'Sample',
    summary: 'Summary',
    publishedAt: '2026-11-01T00:00:00Z',
    slug: 'sample',
    logoUrl: null,
    description: '<p>Original introduction</p>',
    features: [
      {
        __typename: 'Feature',
        id: 'feature-a',
        emoji: '🔎',
        name: 'Lookup',
        summary: 'Original summary',
        revision: 0,
        archivedAt: null,
        archiveNote: null,
      },
      {
        __typename: 'Feature',
        id: 'feature-b',
        emoji: '🔔',
        name: 'Alerts',
        summary: 'Original summary',
        revision: 0,
        archivedAt: null,
        archiveNote: null,
      },
    ],
  };
  const staleFields = new Set<string>();
  const reads: string[] = [];
  const writes: string[] = [];
  let deferReads = false;
  const pendingDraftStates: ((enabled: boolean | null) => void)[] = [];
  let completeJob = false;
  const candidate = {
    __typename: 'ProductDescriptionJob',
    id: 'candidate-a',
    productId: product.id,
    status: 'completed',
    candidateHtml: '<p>Accepted candidate</p>',
    appliedAt: null,
    message: null,
    error: null,
  };
  const pendingReads: ((success: boolean) => void)[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const response = (data: object) => {
            observer.next({ data });
            observer.complete();
          };
          const { operationName, variables } = operation;
          if (operationName === 'TranslationFreshnessOnAdminRecovery') {
            const { entityType, entityId, fields } = variables;
            reads.push(entityId);
            const rows = (type: string, id: string, names: string[]) =>
              names.map(field => ({
                __typename: 'TranslationFreshness',
                entityType: type,
                entityId: id,
                field,
                status: staleFields.has(`${id}:${field}`) ? 'stale' : 'current',
              }));
            const data = rows(
              entityType,
              entityId,
              fields.filter((field: string) => field !== 'features')
            );
            if (fields.includes('features')) {
              data.push(
                ...product.features.flatMap(feature => rows('ProductFeature', feature.id, ['name', 'summary']))
              );
            }
            if (deferReads) {
              pendingReads.push(success => {
                if (success) response({ translationFreshness: data });
                else observer.error(new Error('Freshness unavailable'));
              });
            } else response({ translationFreshness: data });
          } else if (operationName === 'AdminProductContentDraftState') {
            const answer = (enabled: boolean | null) => {
              if (enabled === null) observer.error(new Error('Draft state unavailable'));
              else
                response({
                  adminProductContentDraft: {
                    productId: product.id,
                    enabled,
                    revision: '0',
                    draft: null,
                    current: {
                      name: product.name,
                      summary: product.summary,
                      description: product.description,
                      usageConditionsHtml: '',
                    },
                  },
                });
            };
            if (deferDraftStates) pendingDraftStates.push(answer);
            else answer(false);
          } else if (operationName === 'SaveProductContentDraft') {
            writes.push(operationName);
            const { name, summary, description } = variables.input;
            response({
              saveAdminProductContentDraft: {
                draftVersion: '1',
                baseRevision: '0',
                name,
                summary,
                description,
                usageConditionsHtml: '',
                usageConditionsChanged: false,
              },
            });
          } else if (operationName?.startsWith('EditProductOn')) {
            writes.push(operationName);
            for (const [field, value] of Object.entries(variables.input)) {
              if (product[field as keyof typeof product] !== value) staleFields.add(`${product.id}:${field}`);
            }
            Object.assign(product, variables.input);
            response({ editProduct: { product: { ...product } } });
          } else if (operationName === 'UpdateProductFeatureOnEditProductFeatureItem') {
            writes.push(operationName);
            const feature = product.features.find(feature => feature.id === variables.featureId)!;
            for (const field of ['name', 'summary'] as const) {
              if (feature[field] !== variables.input[field]) staleFields.add(`${feature.id}:${field}`);
            }
            Object.assign(feature, variables.input);
            response({ updateProductFeature: { feature: { ...feature } } });
          } else if (operationName === 'FeatureOnEditProductFeatureItem') {
            response({ feature: { ...product.features.find(feature => feature.id === variables.id) } });
          } else if (operationName === 'GetProductDescriptionJob') {
            response({ tempProductBySlug: { ...product }, productDescriptionJob: candidate });
          } else if (operationName === 'ApplyProductDescriptionCandidate') {
            writes.push(operationName);
            product.description = candidate.candidateHtml;
            staleFields.add(`${product.id}:description`);
            response({
              applyProductDescriptionCandidate: {
                alreadyApplied: false,
                product: { ...product },
                job: { ...candidate, appliedAt: '2026-11-13T22:00:00Z' },
              },
            });
          } else if (operationName === 'RequestProductTranslationOnAdminRecovery') {
            writes.push(operationName);
            response({ requestProductTranslation: { id: 'job-a', status: 'pending' } });
          } else if (operationName === 'TranslationJobOnAdminRecovery') {
            response({ translationJob: { id: 'job-a', status: completeJob ? 'completed' : 'pending', error: null } });
          } else if (operationName?.includes('Product')) {
            response({
              tempProductBySlug:
                variables.slug === 'other'
                  ? { ...otherProduct }
                  : { ...product, features: product.features.map(feature => ({ ...feature })) },
            });
          } else observer.error(new Error(`Unexpected operation: ${operationName}`));
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <section aria-label="상품 A">
        <ProductDetailHeaderActions slug="sample" />
        <ProductDetailStatus slug="sample" />
        <ProductDetailDescriptionSection slug="sample" />
        <ProductDetailFeatureSection slug="sample" />
      </section>
      <section aria-label="다른 상품">
        <TranslationRecovery entityType="Product" entityId="product-b" fields={['name']} />
        <EditProductInfo slug="other" />
      </section>
    </ApolloProvider>
  );
  return {
    reads,
    writes,
    pendingReads,
    pendingDraftStates,
    defer: (value: boolean) => (deferReads = value),
    finishAutomaticTranslation: () => staleFields.clear(),
    finishRequestedTranslation: () => {
      completeJob = true;
      staleFields.clear();
    },
  };
}

const productSection = () => within(screen.getByRole('region', { name: '상품 A' }));
const productStatuses = () => productSection().getAllByRole('group', { name: '영어 번역' })[0];
const save = () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));

async function start(options?: Parameters<typeof mount>[0]) {
  const fixture = mount(options);
  await waitFor(() => expect(productStatuses().textContent).toContain('본문 최신'));
  await waitFor(() => expect(fixture.reads).toEqual(expect.arrayContaining(['product-a', 'product-b'])));
  fixture.reads.length = 0;
  return fixture;
}

it('opens the introduction editor when the page address asks for it', async () => {
  searchParams = new URLSearchParams({ edit: 'description' });
  await start();
  expect(await screen.findByRole('dialog', { name: '설명 수정' })).toBeDefined();
});

it('opens the revision of a published service only after its state is known', async () => {
  searchParams = new URLSearchParams({ edit: 'description' });
  const { pendingDraftStates } = await start({ deferDraftStates: true });
  expect(screen.queryByRole('dialog')).toBeNull();

  await act(async () => pendingDraftStates[0](null));
  const failed = within(await screen.findByRole('dialog', { name: '소개 수정' }));
  expect(failed.getByRole('alert').textContent).toContain('수정본 상태를 불러오지 못했습니다.');
  expect(failed.queryByRole('button', { name: '저장' })).toBeNull();

  fireEvent.click(failed.getByRole('button', { name: '다시 불러오기' }));
  await waitFor(() => expect(pendingDraftStates).toHaveLength(2));
  await act(async () => pendingDraftStates[1](true));
  expect(await screen.findByRole('dialog', { name: '공개 소개 수정본' })).toBeDefined();
  expect(screen.queryByRole('dialog', { name: '설명 수정' })).toBeNull();
});

it.each(['닫기 버튼', 'Escape', '창 바깥'] as const)(
  '공개 소개 수정본의 본문을 고친 뒤 %s(으)로 닫으면 버릴지 묻고, 고치지 않았거나 저장했으면 그냥 닫는다',
  async method => {
    const title = '공개 소개 수정본';
    const fixture = await start({ deferDraftStates: true });
    await act(async () => fixture.pendingDraftStates[0](true));
    const openEditor = () => fireEvent.click(productSection().getByRole('button', { name: title }));
    const body = () => screen.getByLabelText<HTMLTextAreaElement>('설명');

    openEditor();
    closeWindow(title, method);
    expect(screen.queryByRole('dialog')).toBeNull();

    openEditor();
    fireEvent.change(body(), { target: { value: '<p>길게 고친 본문</p>' } });
    closeWindow(title, method);
    answerDiscard('계속 수정');
    expect(body().value).toBe('<p>길게 고친 본문</p>');
    closeWindow(title, method);
    answerDiscard('변경 내용 버리기');
    expect(screen.queryByRole('dialog')).toBeNull();

    openEditor();
    expect(body().value).toBe('<p>Original introduction</p>');
    fireEvent.change(body(), { target: { value: '<p>저장할 본문</p>' } });
    fireEvent.click(screen.getByRole('button', { name: '수정본 저장' }));
    await screen.findByText('수정본을 저장했습니다.');
    closeWindow(title, method);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fixture.writes).toEqual(['SaveProductContentDraft']);
  }
);

it('refreshes only the edited product after saving its name and summary, and retries a failed read without saving again', async () => {
  const fixture = await start();
  fixture.defer(true);
  const otherSection = within(screen.getByRole('region', { name: '다른 상품' }));
  const otherName = () => otherSection.getByLabelText('서비스 이름') as HTMLInputElement;
  await waitFor(() => expect(otherName().value).toBe('Other service'));
  fireEvent.change(otherName(), { target: { value: '다른 상품의 미저장 입력' } });
  fireEvent.click(productSection().getByRole('button', { name: '기본 정보 수정' }));
  await waitFor(() =>
    expect((within(screen.getByRole('dialog')).getByLabelText('서비스 이름') as HTMLInputElement).value).toBe('Sample')
  );
  fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('서비스 이름'), { target: { value: 'Changed' } });
  fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('서비스 요약'), {
    target: { value: 'Changed summary' },
  });
  save();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(fixture.reads).toEqual(['product-a']));
  expect(productSection().getByText('번역 최신 여부 확인 중...')).toBeDefined();
  expect(productSection().queryByText(/본문 최신/)).toBeNull();
  await act(async () => fixture.pendingReads[0](false));
  expect(productSection().getByRole('alert').textContent).toContain('번역 상태를 확인하지 못했습니다.');
  expect(productSection().queryByText(/본문 최신/)).toBeNull();

  fixture.defer(false);
  fireEvent.click(
    within(productSection().getByText('번역 상태를 확인하지 못했습니다.').parentElement!).getByRole('button', {
      name: '번역 상태 새로고침',
    })
  );
  await waitFor(() => expect(productStatuses().textContent).toContain('이름 이전 원문 · 요약 이전 원문'));
  fixture.finishAutomaticTranslation();
  fireEvent.click(within(productStatuses()).getByRole('button', { name: '번역 상태 새로고침' }));
  await waitFor(() => expect(productStatuses().textContent).toContain('이름 최신 · 요약 최신'));
  expect(fixture.reads).toEqual(['product-a', 'product-a', 'product-a']);
  expect(fixture.writes).toEqual(['EditProductOnEditProductInfo']);
  expect(otherName().value).toBe('다른 상품의 미저장 입력');
});

it('상품 소개 초안을 공개 형식으로 보고 편집 창으로 돌아와도 저장하거나 번역을 요청하지 않는다', async () => {
  const restoreDialog = installPreviewDialog();
  const originalOverflow = document.body.style.overflow;
  try {
    const fixture = await start();
    fireEvent.click(productSection().getByRole('button', { name: '수정' }));
    const editor = await screen.findByLabelText<HTMLTextAreaElement>('설명');
    await waitFor(() => expect(editor.value).toContain('Original introduction'));
    const draft = '<h2>추천한다면</h2><ul><li><strong>미저장 소개</strong><ol><li>하위 항목</li></ol></li></ul>';
    fireEvent.change(editor, { target: { value: draft } });

    const { body } = openDraftPreview();
    const highlight = body.getByRole('heading', { name: '추천한다면' }).closest('[data-highlight="recommend"]');
    expect(highlight?.querySelector('strong')?.textContent).toBe('미저장 소개');
    expect(highlight?.querySelector('ul > li > ol > li')?.textContent).toBe('하위 항목');
    fireEvent.keyDown(body.getByRole('heading', { name: '추천한다면' }), { key: 'Escape' });

    expect(screen.queryByTitle('공개 화면')).toBeNull();
    expect(screen.getByRole('dialog', { name: '설명 수정' })).toBeDefined();
    openDraftPreview();
    fireEvent(screen.getByRole('dialog', { name: '공개 미리보기' }), new Event('cancel', { cancelable: true }));
    expect(screen.queryByTitle('공개 화면')).toBeNull();
    expect(screen.getByRole('dialog', { name: '설명 수정' })).toBeDefined();
    expect(editor.value).toBe(draft);
    fireEvent.change(editor, { target: { value: '<p></p>' } });
    expect(openDraftPreview().body.getByText('작성한 소개가 없습니다.')).toBeDefined();
    expect(editor.value).toBe('<p></p>');
    expect(fixture.writes).toEqual([]);
    expect(document.body.style.overflow).toBe('hidden');
    cleanup();
    expect(document.body.style.overflow).toBe(originalOverflow);
  } finally {
    restoreDialog();
  }
});

it('refreshes the product after description save and again when a requested translation completes', async () => {
  const fixture = await start();
  fireEvent.click(productSection().getByRole('button', { name: '수정' }));
  const editor = await screen.findByLabelText('설명');
  await waitFor(() => expect((editor as HTMLTextAreaElement).value).toContain('Original introduction'));
  fireEvent.change(editor, { target: { value: '<p>Edited introduction</p>' } });
  save();
  await waitFor(() => expect(productStatuses().textContent).toContain('본문 이전 원문'));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await act(async () => {
      fireEvent.click(within(productStatuses()).getByRole('button', { name: '영어 번역 요청' }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(productSection().getByText(/영어 번역 작업 대기 중/)).toBeDefined();
    expect(productStatuses().textContent).toContain('본문 이전 원문');
    expect(fixture.reads).toEqual(['product-a']);
    fixture.finishRequestedTranslation();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
  } finally {
    vi.useRealTimers();
  }
  await productSection().findByText(/영어 번역 작업 완료/);
  await waitFor(() => expect(productStatuses().textContent).toContain('본문 최신'));
  expect(fixture.reads).toEqual(['product-a', 'product-a']);
  expect(fixture.writes).toEqual(['EditProductOnEditProductDescription', 'RequestProductTranslationOnAdminRecovery']);
});

it('refreshes the parent aggregate after a feature edit', async () => {
  const fixture = await start();
  fireEvent.click(screen.getByRole('button', { name: 'Lookup 정보 수정' }));
  const name = () => screen.getByLabelText('기능 이름') as HTMLTextAreaElement;
  await waitFor(() => expect(name().value).toBe('Lookup'));
  fireEvent.change(screen.getByLabelText('요약'), { target: { value: 'Updated feature summary' } });
  save();
  await screen.findByRole('listitem', { name: /Updated feature summary/ });
  await waitFor(() => expect(productStatuses().textContent).toContain('기능 2개 중 1개 확인 필요'));
  expect(fixture.reads).toEqual(['product-a']);
  expect(fixture.writes).toEqual(['UpdateProductFeatureOnEditProductFeatureItem']);
});

it('refreshes published source status after applying a description candidate', async () => {
  searchParams = new URLSearchParams({ descriptionJobId: 'candidate-a' });
  const fixture = await start();
  const dialog = within(await screen.findByRole('dialog', { name: 'AI 소개 초안 검토' }));
  fireEvent.click(dialog.getByRole('button', { name: '적용하기' }));
  await waitFor(() => expect(productStatuses().textContent).toContain('본문 이전 원문'));
  expect(fixture.reads).toEqual(['product-a']);
  expect(fixture.writes).toEqual(['ApplyProductDescriptionCandidate']);
});

it('ignores a freshness response started before the source save', async () => {
  const fixture = await start();
  fixture.defer(true);
  fireEvent.click(within(productStatuses()).getByRole('button', { name: '번역 상태 새로고침' }));
  await waitFor(() => expect(fixture.pendingReads).toHaveLength(1));

  fireEvent.click(productSection().getByRole('button', { name: '기본 정보 수정' }));
  const name = () => within(screen.getByRole('dialog')).getByLabelText('서비스 이름') as HTMLInputElement;
  await waitFor(() => expect(name().value).toBe('Sample'));
  fireEvent.change(name(), { target: { value: 'Changed while reading' } });
  save();
  await waitFor(() => expect(fixture.pendingReads).toHaveLength(2));
  await act(async () => fixture.pendingReads[1](true));
  await waitFor(() => expect(productStatuses().textContent).toContain('이름 이전 원문'));
  await act(async () => fixture.pendingReads[0](true));
  expect(productStatuses().textContent).toContain('이름 이전 원문');
});
