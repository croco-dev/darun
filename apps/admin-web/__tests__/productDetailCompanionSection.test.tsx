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
  apollo.useQuery.mockImplementation((document: { definitions?: { name?: { value?: string } }[] }) => {
    const operation = document.definitions?.[0]?.name?.value;
    if (operation === 'AdminCompanionProductsOnProductDetail')
      return {
        data: { adminCompanionProducts: { productId: 'base-id', items: [] } },
        loading: false,
        error: undefined,
        refetch: apollo.refetch,
      };
    return {
      data: { adminProducts: { edges: products.map(node => ({ node })) } },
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
      : { data: { adminProducts: { edges: [] } }, loading: false, error: undefined, refetch: apollo.refetch }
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
