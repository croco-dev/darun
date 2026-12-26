// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductDetailCompanySection } from '../features/products/ProductDetailCompanySection';
import { blocksLeaving, closeMethods, closeWindow } from './fixtures/discardPrompt';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@darun/utils-router', () => ({
  useNavigate: () => vi.fn(),
  Link: (props: ComponentProps<'a'>) => (
    <a
      {...props}
      onClick={event => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        navigate(props.href);
      }}
    />
  ),
}));
vi.mock('@darun/products-feature', async () => ({
  ...(await import('../../../libs/products/feature/src/EditProductCompany')),
  ...(await import('../../../libs/products/feature/src/ProductCompanyInfo')),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.clearAllMocks();
});

const company = (id: string) => ({
  __typename: 'Company',
  id,
  name: `회사 ${id}`,
  type: null,
  address: null,
  startAt: null,
});

async function openEditor() {
  let connected = 'X';
  let finishSave: ((succeeds: boolean) => void) | undefined;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const reply = (data: Record<string, unknown>) => {
            observer.next({ data });
            observer.complete();
          };
          if (operation.operationName === 'TempProductBySlugOnProductCompanyInfo') {
            reply({ tempProductBySlug: { __typename: 'Product', id: 'product-1', ownedCompany: company(connected) } });
          } else if (operation.operationName === 'SearchCompaniesOnEditProductCompany') {
            reply({ searchCompanies: [company('Y')] });
          } else {
            finishSave = succeeds => {
              if (!succeeds) {
                observer.error(new Error('회사를 저장하지 못했습니다.'));
                return;
              }
              connected = operation.variables['input'].companyId;
              reply({ registerProductCompany: { product: { __typename: 'Product', id: 'product-1' } } });
            };
          }
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductDetailCompanySection slug="product-1" />
      <a
        href="/magazines"
        onClick={event => {
          if (event.defaultPrevented) return;
          event.preventDefault();
          navigate('/magazines');
        }}
      >
        매거진
      </a>
    </ApolloProvider>
  );
  await reopen('X');
  return {
    finishSave: (succeeds: boolean) => act(async () => finishSave?.(succeeds)),
  };
}

async function reopen(connected: string) {
  fireEvent.click(screen.getByRole('button', { name: '운영사 수정' }));
  await waitFor(() => expect(selectedCompany()).toBe(connected));
}

const selectedCompany = () => screen.getByRole<HTMLSelectElement>('combobox', { name: '연결할 운영사' }).value;
const editorIsOpen = () => screen.queryByRole('dialog', { name: '운영사 수정' }) !== null;
const leave = () => fireEvent.click(screen.getByRole('link', { name: '매거진' }));
const asksBeforeLeaving = () => screen.queryByRole('dialog', { name: '저장하지 않고 나갈까요?' }) !== null;

async function chooseY() {
  await act(async () => {
    fireEvent.change(screen.getByPlaceholderText('회사 이름을 검색하세요'), { target: { value: '회사 Y' } });
  });
  await screen.findByRole('option', { name: '회사 Y' });
  fireEvent.change(screen.getByRole('combobox', { name: '연결할 운영사' }), { target: { value: 'Y' } });
}

describe('운영사 수정 창과 화면 이탈', () => {
  it('바꾼 운영사를 저장한 뒤에는 묻지 않고 이동하고 다시 열면 저장한 회사가 선택돼 있다', async () => {
    const editor = await openEditor();
    await chooseY();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await editor.finishSave(true);
    await waitFor(() => expect(editorIsOpen()).toBe(false));

    expect(blocksLeaving()).toBe(false);
    leave();
    expect(asksBeforeLeaving()).toBe(false);
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/magazines');
    await reopen('Y');
  });

  it.each(closeMethods)('%s: 닫으면 고르던 회사와 검색어를 버리고 이동할 때 묻지 않는다', async method => {
    await openEditor();
    await chooseY();
    closeWindow('운영사 수정', method);
    expect(editorIsOpen()).toBe(false);

    expect(blocksLeaving()).toBe(false);
    leave();
    expect(asksBeforeLeaving()).toBe(false);
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/magazines');

    await reopen('X');
    expect(screen.getByPlaceholderText<HTMLInputElement>('회사 이름을 검색하세요').value).toBe('');
  });

  it('고른 회사를 저장하지 않은 채 떠나려 하면 묻는다', async () => {
    await openEditor();
    expect(blocksLeaving()).toBe(false);
    await chooseY();
    expect(blocksLeaving()).toBe(true);
    leave();
    expect(asksBeforeLeaving()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each(['닫기 버튼', 'Escape', '창 바깥'] as const)(
    '%s: 저장하는 동안에는 닫지 않고, 저장에 실패하면 고른 회사를 남기고 떠나기 전에 묻는다',
    async method => {
      const editor = await openEditor();
      await chooseY();
      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      await screen.findByRole('button', { name: '저장 중...' });
      closeWindow('운영사 수정', method);
      expect(editorIsOpen()).toBe(true);

      await editor.finishSave(false);
      expect(await screen.findByText('회사를 저장하지 못했습니다.')).toBeTruthy();
      expect(selectedCompany()).toBe('Y');
      expect(blocksLeaving()).toBe(true);
      leave();
      expect(asksBeforeLeaving()).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
    }
  );
});
