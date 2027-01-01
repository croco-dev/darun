// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductDetailCompanionSection } from '../features/products/ProductDetailCompanionSection';

const apollo = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock('@apollo/client/react', () => ({
  useQuery: (...args: unknown[]) => apollo.useQuery(...args),
  useMutation: (document: unknown) => apollo.useMutation(document),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function setQueries(products: { id: string; name: string; slug: string }[] = []) {
  apollo.useQuery.mockImplementation((document: { definitions?: { name?: { value?: string } }[] }, options) => {
    const operation = document.definitions?.[0]?.name?.value;
    if (operation === 'AdminCompanionProductsOnProductDetail')
      return {
        data: { adminCompanionProducts: { productId: 'base-id', items: [] } },
        loading: false,
        error: undefined,
        refetch: apollo.refetch,
      };
    const { query, after } = options.variables as { query: string; after?: string };
    const paginated = query === '녹취';
    if (after && (!paginated || after !== 'after-first')) {
      return { loading: false, error: new Error('Invalid search cursor'), refetch: apollo.refetch };
    }
    const first = paginated && !after;
    const matches = !paginated ? products : first ? products.slice(0, 1) : products.slice(1);
    return {
      data: {
        adminProducts: {
          edges: matches.map(node => ({ node })),
          pageInfo: { hasNextPage: first, endCursor: first ? 'after-first' : null },
        },
      },
      loading: false,
      error: undefined,
      refetch: apollo.refetch,
    };
  });
  apollo.useMutation.mockImplementation((document: { definitions?: { name?: { value?: string } }[] }) => [
    document.definitions?.[0]?.name?.value === 'AddCompanionProductOnProductDetail' ? apollo.add : apollo.remove,
  ]);
}

it('connects a draft returned by the admin search without allowing self-connection', async () => {
  setQueries([
    { id: 'base-id', name: '기준 서비스', slug: 'base' },
    { id: 'other-id', name: '공개 전 서비스', slug: 'other' },
  ]);
  apollo.add.mockResolvedValue({ data: { addCompanionProduct: true } });
  render(<ProductDetailCompanionSection slug="base" />);
  fireEvent.change(screen.getByRole('searchbox', { name: '서비스 검색' }), { target: { value: '서비스' } });
  const choices = await screen.findByRole('list', { name: '서비스 검색 결과' });
  expect(within(choices).queryByText(/기준 서비스/)).toBeNull();
  fireEvent.click(within(choices).getByRole('button', { name: /공개 전 서비스/ }));
  const save = screen.getByRole('button', { name: '함께 쓰는 서비스 연결' });
  expect(save).toHaveProperty('disabled', true);
  fireEvent.change(screen.getByRole('textbox', { name: '사용 맥락' }), { target: { value: '  함께 사용  ' } });
  fireEvent.change(screen.getByRole('textbox', { name: '연동 설명 (확인된 경우에만)' }), { target: { value: '' } });
  fireEvent.click(save);
  await waitFor(() =>
    expect(apollo.add).toHaveBeenCalledWith({
      variables: {
        input: { productId: 'base-id', companionProductId: 'other-id', context: '함께 사용', integrationDetails: null },
      },
    })
  );
  await waitFor(() => expect(apollo.refetch).toHaveBeenCalled());
  expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain('함께 쓰는 서비스를 연결했습니다.');
});

it('continues past a page with no selectable services and resets the cursor when the query changes', async () => {
  setQueries([
    { id: 'base-id', name: '기준 서비스', slug: 'base' },
    { id: 'draft-id', name: '공개 전 회의록', slug: 'draft-notes' },
  ]);
  render(<ProductDetailCompanionSection slug="base" />);
  const search = screen.getByRole('searchbox', { name: '서비스 검색' });
  fireEvent.change(search, { target: { value: '녹취' } });
  expect(await screen.findByText('이 페이지에 연결할 수 있는 서비스가 없습니다.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '다음 검색 결과' }));
  expect(await screen.findByRole('button', { name: /공개 전 회의록/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '이전 검색 결과' }));
  expect(screen.queryByRole('button', { name: /공개 전 회의록/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다음 검색 결과' }));
  fireEvent.change(search, { target: { value: '회의록' } });
  await screen.findByRole('button', { name: /공개 전 회의록/ });
  expect(screen.queryByRole('button', { name: '이전 검색 결과' })).toBeNull();
});

it('does not carry context or integration details to another target', async () => {
  setQueries([
    { id: 'draft-a', name: '회의록', slug: 'notes' },
    { id: 'draft-b', name: '작업 목록', slug: 'tasks' },
  ]);
  render(<ProductDetailCompanionSection slug="base" />);
  fireEvent.change(screen.getByRole('searchbox', { name: '서비스 검색' }), { target: { value: '서비스' } });
  fireEvent.click(await screen.findByRole('button', { name: /회의록/ }));
  fireEvent.change(screen.getByRole('textbox', { name: '사용 맥락' }), { target: { value: '녹취 후 회의록 정리' } });
  fireEvent.change(screen.getByRole('textbox', { name: /연동 설명/ }), { target: { value: '녹취를 보냅니다.' } });
  fireEvent.click(screen.getByRole('button', { name: /작업 목록/ }));
  expect(screen.getByRole('textbox', { name: '사용 맥락' })).toHaveProperty('value', '');
  expect(screen.getByRole('textbox', { name: /연동 설명/ })).toHaveProperty('value', '');
  expect(screen.getByRole('button', { name: '함께 쓰는 서비스 연결' })).toHaveProperty('disabled', true);
});

it('keeps the selected service, both descriptions, and the result page when only surrounding spaces change', async () => {
  setQueries([
    { id: 'first-id', name: '첫 페이지 서비스', slug: 'first' },
    { id: 'second-id', name: '다음 페이지 서비스', slug: 'second' },
  ]);
  apollo.add.mockResolvedValue({ data: { addCompanionProduct: true } });
  render(<ProductDetailCompanionSection slug="base" />);
  const search = screen.getByRole('searchbox', { name: '서비스 검색' });
  fireEvent.change(search, { target: { value: '녹취' } });
  fireEvent.click(await screen.findByRole('button', { name: '다음 검색 결과' }));
  fireEvent.click(await screen.findByRole('button', { name: /다음 페이지 서비스/ }));
  fireEvent.change(screen.getByRole('textbox', { name: '사용 맥락' }), { target: { value: '회의 뒤 정리' } });
  fireEvent.change(screen.getByRole('textbox', { name: /연동 설명/ }), { target: { value: '녹취를 보냅니다.' } });

  for (const value of ['녹취 ', '  녹취 ', '녹취']) {
    fireEvent.change(search, { target: { value } });
    expect(search).toHaveProperty('value', value);
    expect(screen.getByRole('textbox', { name: '사용 맥락' })).toHaveProperty('value', '회의 뒤 정리');
    expect(screen.getByRole('textbox', { name: /연동 설명/ })).toHaveProperty('value', '녹취를 보냅니다.');
    expect(screen.getByRole('button', { name: /다음 페이지 서비스/ }).getAttribute('aria-pressed')).toBe('true');
  }
  fireEvent.click(screen.getByRole('button', { name: '함께 쓰는 서비스 연결' }));
  await waitFor(() =>
    expect(apollo.add).toHaveBeenCalledWith({
      variables: {
        input: {
          productId: 'base-id',
          companionProductId: 'second-id',
          context: '회의 뒤 정리',
          integrationDetails: '녹취를 보냅니다.',
        },
      },
    })
  );
});

it('retains entered context after a failed connection', async () => {
  setQueries([{ id: 'other-id', name: '함께 쓰는 서비스', slug: 'other' }]);
  apollo.add.mockRejectedValue(new Error('offline'));
  render(<ProductDetailCompanionSection slug="base" />);
  fireEvent.change(screen.getByRole('searchbox', { name: '서비스 검색' }), { target: { value: '서비스' } });
  fireEvent.click(await screen.findByRole('button', { name: /함께 쓰는 서비스/ }));
  const context = screen.getByRole('textbox', { name: '사용 맥락' });
  fireEvent.change(context, { target: { value: '저장 실패 후에도 유지' } });
  fireEvent.click(screen.getByRole('button', { name: '함께 쓰는 서비스 연결' }));
  expect((await screen.findByRole('alert')).textContent).toContain('연결을 저장하지 못했습니다.');
  expect(context).toHaveProperty('value', '저장 실패 후에도 유지');
});

it('allows removing an unpublished existing companion', async () => {
  apollo.useQuery.mockImplementation((document: { definitions?: { name?: { value?: string } }[] }) =>
    document.definitions?.[0]?.name?.value === 'AdminCompanionProductsOnProductDetail'
      ? {
          data: {
            adminCompanionProducts: {
              productId: 'base-id',
              items: [
                {
                  productId: 'hidden-id',
                  name: '비공개 서비스',
                  slug: 'hidden',
                  context: '나중에 함께',
                  integrationDetails: null,
                  isPublished: false,
                },
              ],
            },
          },
          loading: false,
          error: undefined,
          refetch: apollo.refetch,
        }
      : {
          data: { adminProducts: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } },
          loading: false,
          error: undefined,
          refetch: apollo.refetch,
        }
  );
  apollo.useMutation.mockImplementation((document: { definitions?: { name?: { value?: string } }[] }) => [
    document.definitions?.[0]?.name?.value === 'AddCompanionProductOnProductDetail' ? apollo.add : apollo.remove,
  ]);
  apollo.remove.mockResolvedValue({ data: { removeCompanionProduct: true } });
  render(<ProductDetailCompanionSection slug="base" />);
  expect(screen.getByText('비공개')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '비공개 서비스 연결 해제' }));
  await waitFor(() =>
    expect(apollo.remove).toHaveBeenCalledWith({ variables: { productId: 'base-id', companionProductId: 'hidden-id' } })
  );
  await waitFor(() => expect(apollo.refetch).toHaveBeenCalled());
});

it('사용 맥락과 연동 설명이 길이 제한을 넘으면 저장하기 전에 몇 자까지인지 알린다', async () => {
  setQueries([{ id: 'other-id', name: '함께 쓰는 서비스', slug: 'other' }]);
  apollo.add.mockResolvedValue({ data: { addCompanionProduct: true } });
  render(<ProductDetailCompanionSection slug="base" />);
  fireEvent.change(screen.getByRole('searchbox', { name: '서비스 검색' }), { target: { value: '서비스' } });
  fireEvent.click(await screen.findByRole('button', { name: /함께 쓰는 서비스 \(other\)/ }));
  const context = screen.getByRole('textbox', { name: '사용 맥락' });
  const integration = screen.getByRole('textbox', { name: /연동 설명/ });
  const save = screen.getByRole<HTMLButtonElement>('button', { name: '함께 쓰는 서비스 연결' });
  const write = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

  write(context, '맥'.repeat(256));
  expect(screen.getByRole('alert').textContent).toBe('사용 맥락은 255자 이내로 입력해 주세요.');
  expect(context.getAttribute('aria-invalid')).toBe('true');
  expect(save.disabled).toBe(true);

  write(context, ` 🙂${'맥'.repeat(254)} `);
  expect(screen.queryByRole('alert')).toBeNull();
  write(integration, '연'.repeat(5001));
  expect(screen.getByRole('alert').textContent).toBe('연동 설명은 5000자 이내로 입력해 주세요.');
  expect(save.disabled).toBe(true);

  write(integration, `🙂${'연'.repeat(4999)}`);
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(save);
  await waitFor(() => expect(apollo.add).toHaveBeenCalledOnce());
  expect(apollo.add.mock.calls[0]![0].variables.input).toMatchObject({
    context: `🙂${'맥'.repeat(254)}`,
    integrationDetails: `🙂${'연'.repeat(4999)}`,
  });
});
