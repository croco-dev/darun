// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  ProductDetailHeaderActions,
  ProductDetailPublishPrompt,
  ProductDetailStatus,
} from '../features/products/ProductDetailInfoSection/ProductDetailInfoSection';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useRouter: () => ({ refresh: vi.fn() }),
  useReplaceSearchParams: () => vi.fn(),
}));
vi.mock('@darun/products-feature', async () => ({
  ...(await import('../../../libs/products/feature/src/PublishProductButton/PublishProductButton')),
  useProductContentDraft: () => ({ state: { enabled: true }, refetch: () => Promise.resolve() }),
  EditProductInfo: () => null,
  IndexProductButton: () => null,
  ProductContentReviewPanel: () => null,
  contentReviewAnchor: 'product-content-review',
}));
vi.mock('../features/llm-jobs/TranslationRecovery', () => ({
  ProductTranslationRecovery: () => null,
  ProductTranslationReviewSection: () => null,
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

const publishedAt = '2026-01-01T00:00:00.000Z';

function mount(initial: { publishedAt?: string | null; paused?: boolean; notice?: boolean; unreadable?: string }) {
  const server = { publishedAt: null as string | null, paused: false, notice: false, unreadable: '', ...initial };
  let revision = 1;
  const visibility = () => ({
    __typename: 'AdminProductVisibility',
    productId: 'sample-id',
    revision: String(revision),
    publishedAt: server.publishedAt,
    paused: server.paused,
    canChange: Boolean(server.publishedAt),
    pauseReason: null,
    searchStatus: null,
  });
  const notice = () => ({
    __typename: 'AdminProductDiscontinuationNotice',
    productId: 'sample-id',
    productName: '샘플',
    version: `${revision}:0`,
    published: server.notice,
    canPublish: server.paused,
    canWithdraw: server.notice,
    notice: null,
  });
  const answer = (name: string | undefined): object | null => {
    const product = { __typename: 'Product', id: 'sample-id', publishedAt: server.publishedAt };
    switch (name) {
      case 'AdminProductVisibility':
        return { adminProductVisibility: visibility() };
      case 'AdminProductDiscontinuationNotice':
        return { adminProductDiscontinuationNotice: notice() };
      case 'SetAdminProductVisibility':
        server.paused = !server.paused;
        revision += 1;
        return { setAdminProductVisibility: visibility() };
      case 'WithdrawAdminProductDiscontinuationNotice':
        server.notice = false;
        return { withdrawAdminProductDiscontinuationNotice: notice() };
      case 'TempProductOnPublishProductButton':
        return { tempProductBySlug: product };
      case 'AdminProductPublishReviewOnProductPublishReview':
        return {
          adminProductPublishReview: {
            __typename: 'AdminProductPublishReview',
            id: 'sample-id',
            publishedAt: null,
            reviewToken: 'token',
            hasName: true,
            hasSummary: true,
            hasDescription: true,
            hasCategory: true,
            hasLogo: true,
            hasScreenshot: true,
            officialLinkStatus: 'READY',
            translation: null,
          },
        };
      case 'PublishProductOnPublishProductButton':
        server.publishedAt = publishedAt;
        revision += 1;
        return {
          publishProduct: { __typename: 'PublishProductPayload', product: { ...product, publishedAt } },
        };
      default:
        return null;
    }
  };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const data = operation.operationName === server.unreadable ? null : answer(operation.operationName);
          if (data) {
            observer.next({ data });
            observer.complete();
          } else observer.error(new Error(`Could not read ${operation.operationName}`));
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductDetailHeaderActions slug="sample" />
      <ProductDetailPublishPrompt slug="sample" />
      <ProductDetailStatus slug="sample" />
    </ApolloProvider>
  );
  return server;
}

const publicLink = () => screen.findByRole('link', { name: '공개 페이지' });

async function expectBlocked(reason: string) {
  const blocked = await screen.findByRole('button', { name: '공개 페이지' });
  expect(screen.queryByRole('link', { name: '공개 페이지' })).toBeNull();
  blocked.focus();
  expect(document.activeElement).toBe(blocked);
  expect(blocked.getAttribute('aria-disabled')).toBe('true');
  expect(document.getElementById(blocked.getAttribute('aria-describedby')!)?.textContent).toBe(reason);
}

async function publish() {
  fireEvent.click(await screen.findByRole('button', { name: '발행 전 확인' }));
  const button = await screen.findByRole('button', { name: '서비스 발행' });
  await waitFor(() => expect(button).toHaveProperty('disabled', false));
  fireEvent.click(button);
}

async function changeVisibility(name: '공개 중지' | '다시 공개') {
  fireEvent.click(await screen.findByRole('button', { name }));
  fireEvent.click(within(screen.getByRole('dialog', { name: `상품 ${name}` })).getByRole('button', { name }));
}

it('미발행 서비스는 공개 페이지를 막고 이유를 알리며, 발행하면 새로고침 없이 연다', async () => {
  mount({});
  await expectBlocked('발행하면 열립니다.');
  await publish();
  expect((await publicLink()).getAttribute('href')).toBe('https://darun.io/ko/products/sample');
  expect(await screen.findByText('공개 중', { exact: true })).toBeTruthy();
});

it('발행 뒤 공개 상태를 다시 읽지 못해도 미발행으로 남기지 않는다', async () => {
  const server = mount({});
  await expectBlocked('발행하면 열립니다.');
  server.unreadable = 'AdminProductVisibility';
  await publish();
  expect(await publicLink()).toBeTruthy();
});

it('공개를 중지하면 공개 페이지를 막고 다시 공개하면 연다', async () => {
  mount({ publishedAt });
  await screen.findByText('공개 중', { exact: true });
  expect(await publicLink()).toBeTruthy();
  await changeVisibility('공개 중지');
  await expectBlocked('공개를 중지해 열리지 않습니다.');
  await changeVisibility('다시 공개');
  expect(await publicLink()).toBeTruthy();
});

it('공개를 중지했어도 종료 안내가 공개돼 있으면 링크를 유지하고 철회하면 막는다', async () => {
  mount({ publishedAt, paused: true, notice: true });
  await screen.findByText('안내 공개 중');
  expect(await publicLink()).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '종료 안내 철회' }));
  fireEvent.click(screen.getByRole('button', { name: '안내 철회' }));
  await expectBlocked('공개를 중지해 열리지 않습니다.');
});

it('공개 상태를 읽지 못하면 링크를 막지 않고, 다시 읽은 상태를 따른다', async () => {
  const server = mount({ unreadable: 'AdminProductVisibility' });
  await screen.findByText(/공개 상태를 불러오지 못했습니다/);
  expect(await publicLink()).toBeTruthy();
  server.unreadable = '';
  fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
  await expectBlocked('발행하면 열립니다.');
});

it('종료 안내를 읽지 못하면 중지한 서비스의 링크를 막지 않는다', async () => {
  mount({ publishedAt, paused: true, unreadable: 'AdminProductDiscontinuationNotice' });
  await screen.findByText('종료 안내를 불러오지 못했습니다.');
  expect(await publicLink()).toBeTruthy();
});
