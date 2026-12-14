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
