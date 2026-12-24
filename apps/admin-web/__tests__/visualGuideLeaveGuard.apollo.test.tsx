// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VisualGuideEditor } from '../features/visual-guides/VisualGuideEditor';

vi.mock('@darun/utils-router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(() => cleanup());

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
