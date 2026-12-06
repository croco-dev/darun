// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { NewProductFormSection } from '../features/products/NewProductFormSection';
import { ProductResearchSection } from '../features/products/ProductResearchSection';

const { upload, navigate, searchParams } = vi.hoisted(() => ({
  upload: vi.fn(),
  navigate: vi.fn(),
  searchParams: new URLSearchParams(),
}));
vi.mock('@darun/utils-router', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
  useNavigate: () => navigate,
  useSearchParams: () => searchParams,
}));
vi.mock('@darun/utils-image-upload', () => ({ useImageUpload: () => ({ upload }) }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn(), update: vi.fn() } }));

const candidate = {
  id: 'matched-product',
  name: '앱 A',
  slug: 'old-slug',
  published: true,
  companyName: '운영사 A',
  matchesName: true,
  matchesUrl: false,
  links: [{ id: 'link-1', title: '공식 사이트', url: 'https://known.example' }],
};

let client: ApolloClient | undefined;
afterEach(() => {
  cleanup();
  client?.stop();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('shows a failed lookup, retries current inputs, and uploads only when registration continues', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:chosen-logo';
      static revokeObjectURL = () => {};
    }
  );
  upload.mockResolvedValue('https://assets.example/logo.png');
  type LookupResponse = 'graphql-error' | 'missing-result' | 'matches';
  const responses = {
    'graphql-error': { errors: [{ message: 'catalog unavailable' }] },
    'missing-result': { data: { productCount: 2 } },
    matches: { data: { existingProductCandidates: { items: [candidate], hasMore: false } } },
  };
  const lookups: { respond: (response: LookupResponse) => void; variables: unknown }[] = [];
  const created: unknown[] = [];
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'ExistingProductCandidates') {
            lookups.push({
              variables: operation.variables,
              respond(response) {
                observer.next(responses[response]);
                observer.complete();
              },
            });
          } else {
            created.push(operation.variables);
            observer.next({ data: { createProduct: { product: { id: 'created-app', slug: 'new-slug' } } } });
            observer.complete();
          }
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <NewProductFormSection />
    </ApolloProvider>
  );
  fireEvent.change(screen.getByRole('textbox', { name: '이름' }), { target: { value: '앱 A' } });
  fireEvent.change(screen.getByRole('textbox', { name: '공식 사이트 URL (선택)' }), {
    target: { value: 'https://other.example#overview' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'slug' }), { target: { value: 'new-slug' } });
  fireEvent.change(screen.getByRole('textbox', { name: '짧은 설명' }), { target: { value: '별개 서비스' } });
  fireEvent.change(screen.getByLabelText('로고'), {
    target: { files: [new File(['logo'], 'logo.png', { type: 'image/png' })] },
  });

  const register = screen.getByRole<HTMLButtonElement>('button', { name: '등록' });
  expect(register.disabled).toBe(true);
  await waitFor(() => expect(lookups).toHaveLength(1));
  lookups[0]?.respond('graphql-error');
  expect((await screen.findByRole('alert')).textContent).toContain('기존 서비스를 확인하지 못했습니다.');
  expect(screen.queryByText('이름이나 주소가 일치하는 서비스가 없습니다.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 확인' }));
  await waitFor(() => expect(lookups).toHaveLength(2));
  lookups[1]?.respond('missing-result');
  expect((await screen.findByRole('alert')).textContent).toContain('기존 서비스를 확인하지 못했습니다.');
  expect(screen.queryByText('이름이나 주소가 일치하는 서비스가 없습니다.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 확인' }));
  await waitFor(() => expect(lookups).toHaveLength(3));
  expect(lookups.map(request => request.variables)).toEqual([
    { name: '앱 A', officialUrl: 'https://other.example' },
    { name: '앱 A', officialUrl: 'https://other.example' },
    { name: '앱 A', officialUrl: 'https://other.example' },
  ]);
  lookups[2]?.respond('matches');
  const existing = await screen.findByRole('link', { name: '앱 A (old-slug) 상세' });
  expect(existing.getAttribute('href')).toBe('/products/old-slug');
  expect(screen.getByText('공개 · 운영사 A · 이름 일치')).toBeTruthy();
  expect(upload).not.toHaveBeenCalled();
  expect(created).toEqual([]);

  fireEvent.click(register);
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/products/new-slug'));
  expect(upload).toHaveBeenCalledTimes(1);
  expect(created).toEqual([
    {
      input: {
        name: '앱 A',
        officialUrl: 'https://other.example#overview',
        slug: 'new-slug',
        summary: '별개 서비스',
        logoUrl: 'https://assets.example/logo.png',
      },
    },
  ]);
});

it('checks the serialized research URL and the exact values that review materialization will store', async () => {
  const title = '프로젝트자동화업무흐름관리및팀협업서비스설정가이드';
  const url = `https://known.example/%EC%A0%9C%ED%92%88?title=${encodeURIComponent(title)}`;
  const reviewUrl = 'https://known.example/enterprise-workflow-configuration';
  const job = {
    __typename: 'ProductResearchJob',
    id: 'job-fixture',
    status: 'completed',
    errorCode: null,
    errorMessage: null,
    canReuseSearch: false,
    officialUrl: url,
    materializedProductId: null,
    result: {
      originalUrl: url,
      promptVersion: 'research-v2',
      name: { value: 'Suggested name', anchors: [], evidenceType: 'OFFICIAL' },
      suggestedSlug: 'new-slug',
      summary: { value: 'Summary', anchors: [], evidenceType: 'OFFICIAL' },
      warnings: [],
      features: [],
      tags: [],
      sources: [],
      companyCandidate: null,
      alternativeCandidates: [],
      categoryCandidates: [],
    },
  };
  const operations: string[] = [];
  const lookups: unknown[] = [];
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const { operationName, variables } = operation;
          operations.push(operationName ?? '');
          let data: Record<string, unknown>;
          if (operationName === 'ExistingProductCandidates') {
            lookups.push(variables);
            const matchesName = variables.name === '팀 도구';
            const matchesUrl = variables.officialUrl === url || variables.officialUrl === reviewUrl;
            data = {
              existingProductCandidates: {
                items: matchesName || matchesUrl ? [{ ...candidate, matchesName, matchesUrl }] : [],
                hasMore: false,
              },
            };
          } else if (operationName === 'CategoriesOnResearchWorkspace') {
            data = { categories: [] };
          } else if (operationName === 'RequestProductResearchWorkspace') {
            data = { requestProductResearch: job };
          } else if (operationName === 'ProductResearchJobWorkspace') {
            data = { productResearchJob: job };
          } else {
            observer.error(new Error(`Unexpected operation: ${operationName}`));
            return;
          }
          observer.next({ data });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ProductResearchSection />
    </ApolloProvider>
  );
  fireEvent.change(screen.getByRole('textbox', { name: '공식 사이트 URL' }), {
    target: { value: `https://known.example/제품?title=${title}#:~:text=${'selection'.repeat(40)}` },
  });
  expect(await screen.findByText('공개 · 운영사 A · 주소 일치')).toBeTruthy();
  expect(lookups).toContainEqual({ name: null, officialUrl: url });
  fireEvent.click(screen.getByRole('button', { name: '조사 요청' }));

  const nameField = await screen.findByRole('textbox', { name: '서비스 이름' });
  const reviewForm = nameField.closest('form')!;
  fireEvent.change(nameField, { target: { value: '팀    도구' } });
  fireEvent.change(within(reviewForm).getByRole('textbox', { name: '공식 URL' }), { target: { value: reviewUrl } });
  expect(await within(reviewForm).findByText('공개 · 운영사 A · 주소 일치 · 이름 일치')).toBeTruthy();
  expect(lookups).toContainEqual({ name: '팀 도구', officialUrl: reviewUrl });
  expect(operations).not.toContain('MaterializeResearchedProductWorkspace');
  expect(upload).not.toHaveBeenCalled();
});
