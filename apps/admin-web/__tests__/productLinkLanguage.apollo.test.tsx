// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { EditProductLinkItem } from '@darun/products-feature';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { NewProductLinkSection } from '../features/products/NewProductLinkSection';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const savedLink = {
  __typename: 'Link' as const,
  id: 'link-1',
  title: 'Slack',
  link: 'https://example.com/',
  displayLink: 'slack.com',
  iconUrl: 'https://example.com/icon.svg',
  isPrimary: true,
  role: null,
};
const saves = vi.fn();
let client: ApolloClient;

function mount(ui: ReactElement) {
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          saves(operation.variables['input']);
          observer.error(new Error('저장하지 못했습니다.'));
        })
    ),
  });
  render(<ApolloProvider client={client}>{ui}</ApolloProvider>);
}

afterEach(() => {
  cleanup();
  client.stop();
  saves.mockReset();
});

const typeLink = (value: string) => fireEvent.change(screen.getByLabelText('링크'), { target: { value } });
const notice = () => screen.queryByText(/한국어로 고정된 주소/);

it.each([
  ['추가', <NewProductLinkSection productSlug="slack" />, '추가'],
  ['수정', <EditProductLinkItem slug="slack" link={savedLink} onCancel={vi.fn()} />, '저장'],
])('링크를 %s할 때 한국어로 고정된 주소를 알리고 저장은 막지 않는다', async (_kind, ui, submit) => {
  mount(ui);
  fireEvent.change(screen.getByLabelText('표시 링크'), { target: { value: 'Slack 공식' } });
  fireEvent.change(screen.getByLabelText(/^이름/), { target: { value: 'Slack' } });
  const icon = screen.getByLabelText<HTMLSelectElement>('아이콘');
  fireEvent.change(icon, { target: { value: icon.options[icon.options.length - 1]!.value } });

  typeLink('https://slack.com/');
  expect(notice()).toBeNull();
  typeLink('https://slack.com/intl/ko-kr/');
  expect(notice()).toBeTruthy();
  expect(screen.getByLabelText('링크').getAttribute('aria-describedby')).toBe(notice()!.id);

  fireEvent.click(screen.getByRole('button', { name: submit }));
  await waitFor(() =>
    expect(saves).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ link: 'https://slack.com/intl/ko-kr/' }))
  );
});
