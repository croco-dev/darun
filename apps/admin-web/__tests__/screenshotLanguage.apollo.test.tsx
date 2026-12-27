// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NewProductScreenshotFormSection } from '../features/products/NewProductScreenshotFormSection/NewProductScreenshotFormSection';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('@darun/utils-image-upload', () => ({
  useImageUpload: () => ({ upload: async () => 'https://fixture.invalid/new.png' }),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const inputs: Record<string, unknown>[] = [];
let client: ApolloClient;

beforeEach(() => {
  inputs.length = 0;
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:fixture';
      static revokeObjectURL = () => {};
    }
  );
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.variables['input']) inputs.push(operation.variables['input']);
          observer.error(new Error('저장하지 못했습니다.'));
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <NewProductScreenshotFormSection productSlug="fixture-app" />
    </ApolloProvider>
  );
  fireEvent.change(screen.getByLabelText('이미지'), {
    target: { files: [new File(['image'], 'screen.png', { type: 'image/png' })] },
  });
  fireEvent.change(screen.getByLabelText('이미지 alt'), { target: { value: '홈 화면' } });
});

afterEach(() => {
  cleanup();
  client.stop();
  vi.unstubAllGlobals();
});

const code = () => screen.getByLabelText<HTMLInputElement>('화면 언어 선택');
const names = () => screen.getByRole<HTMLSelectElement>('combobox', { name: '화면 언어 이름' });
const add = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: '추가' })));

it.each([
  ['한국어', 'ko'],
  ['영어', 'en'],
  ['일본어', 'ja'],
  ['중국어', 'zh'],
])('등록할 때 %s를 고르면 %s로 저장한다', async (name, saved) => {
  const option = screen.getByRole<HTMLOptionElement>('option', { name });
  fireEvent.change(names(), { target: { value: option.value } });
  expect(code().value).toBe(saved);
  await add();
  await waitFor(() => expect(inputs).toMatchObject([{ screenLocale: saved }]));
});

it('지역이 붙은 코드는 적은 그대로 저장한다', async () => {
  fireEvent.change(code(), { target: { value: 'en-US' } });
  expect(names().selectedOptions[0]?.textContent).toBe('직접 입력');
  expect(screen.queryByText(/필터에 나오지 않습니다/)).toBeNull();
  await add();
  await waitFor(() => expect(inputs).toMatchObject([{ screenLocale: 'en-US' }]));
});

it('고른 언어를 미지정으로 되돌리면 언어 없이 저장한다', async () => {
  fireEvent.change(names(), { target: { value: 'ko' } });
  fireEvent.change(names(), { target: { value: '' } });
  expect(code().value).toBe('');
  await add();
  await waitFor(() => expect(inputs).toHaveLength(1));
  expect(inputs[0]).not.toHaveProperty('screenLocale');
});

it.each([
  ['kr', '한국어'],
  ['JP', '일본어'],
  [' cn ', '중국어'],
])('나라 코드 %s를 적으면 저장 전에 %s인지 알리고 입력과 저장은 막지 않는다', async (value, language) => {
  fireEvent.change(code(), { target: { value } });
  const notice = screen.getByText(new RegExp(`${language} 필터에 나오지 않습니다`));
  expect(notice.getAttribute('role')).toBe('status');
  expect(code().getAttribute('aria-describedby')?.split(' ')).toContain(notice.id);
  expect(code().getAttribute('aria-invalid')).toBeNull();
  expect(inputs).toEqual([]);

  await add();
  await waitFor(() => expect(inputs).toMatchObject([{ screenLocale: value.trim() }]));
  expect(code().value).toBe(value);

  fireEvent.change(code(), { target: { value: 'ko' } });
  expect(screen.queryByText(/필터에 나오지 않습니다/)).toBeNull();
});
