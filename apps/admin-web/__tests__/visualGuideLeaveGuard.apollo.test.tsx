// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VisualGuideEditor } from '../features/visual-guides/VisualGuideEditor';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('@darun/utils-router', () => ({ useRouter: () => router }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function blocksLeaving() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

it('새 자료집은 입력한 뒤에만 떠나기 전에 확인한다', () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(() => new Observable(observer => observer.complete())),
  });
  render(
    <ApolloProvider client={client}>
      <VisualGuideEditor />
    </ApolloProvider>
  );
  expect(blocksLeaving()).toBe(false);

  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '결제 화면 모음' } });
  expect(blocksLeaving()).toBe(true);

  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '' } });
  expect(blocksLeaving()).toBe(false);
  client.stop();
});

it('새 자료집을 저장하고 저장된 자료집을 여는 동안에는 입력을 받지 않는다', async () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({ data: { saveVisualGuide: 1 } });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <VisualGuideEditor />
    </ApolloProvider>
  );
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '결제 화면 모음' } });
  fireEvent.change(screen.getByLabelText(/^주소/), { target: { value: 'checkout' } });
  fireEvent.change(screen.getByLabelText('소개'), { target: { value: '결제 화면을 모았습니다.' } });
  fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));

  await screen.findByText('자료집을 저장했습니다.');
  expect(screen.getByLabelText<HTMLInputElement>('제목').readOnly).toBe(true);
  client.stop();
});

it('저장한 자료집은 제목이 바뀐 저장에서만 화면 머리말을 다시 읽고 입력을 그대로 둔다', async () => {
  let revision = 1;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          observer.next({
            data:
              operation.operationName === 'AdminVisualGuideEditor'
                ? {
                    adminVisualGuide: {
                      __typename: 'AdminVisualGuide',
                      slug: 'checkout',
                      title: '결제 화면 모음',
                      introduction: '결제 화면을 모았습니다.',
                      revision,
                      published: false,
                      items: [],
                    },
                  }
                : { saveVisualGuide: ++revision },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <VisualGuideEditor slug="checkout" />
    </ApolloProvider>
  );
  const type = async (label: string, value: string) =>
    fireEvent.change(await screen.findByLabelText(label), { target: { value } });
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
    await waitFor(() => expect(blocksLeaving()).toBe(false));
  };

  await type('소개', '새 소개입니다.');
  await save();
  expect(router.refresh).not.toHaveBeenCalled();

  await type('제목', '주문과 결제');
  await save();
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await type('소개', '다시 고친 소개입니다.');
  await save();
  expect(router.refresh).toHaveBeenCalledTimes(1);

  expect(screen.getByLabelText<HTMLInputElement>('제목').value).toBe('주문과 결제');
  expect(screen.getByLabelText<HTMLInputElement>('소개').value).toBe('다시 고친 소개입니다.');
  expect(router.replace).not.toHaveBeenCalled();
  client.stop();
});
