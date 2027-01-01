// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { notifications } from '@mantine/notifications';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductDetailFeatureSection } from '../features/products/ProductDetailFeatureSection/ProductDetailFeatureSection';
import { answerDiscard, closeMethods, closeWindow } from './fixtures/discardPrompt';

vi.mock('@darun/products-feature', async () => ({
  ...(await import('../../../libs/products/feature/src/EditProductFeatureItem/EditProductFeatureItem')),
  ...(await import('../../../libs/products/feature/src/ProductFeatureTable/ProductFeatureTable')),
}));
vi.mock('@darun/utils-router', () => ({
  Link: (props: React.ComponentProps<'a'>) => <a {...props} />,
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('@emoji-mart/react', () => ({ default: () => null }));
vi.mock('../features/llm-jobs/TranslationRecovery', () => ({
  TranslationRecovery: () => null,
}));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.clearAllMocks();
});

function mountSection() {
  const features = ['A', 'B'].map(id => ({
    __typename: 'Feature',
    id,
    name: `Name ${id}`,
    emoji: '🔎',
    summary: `Summary ${id}`,
    archivedAt: null,
    archiveNote: null,
    revision: 0,
  }));
  const pending: ((success: boolean) => void)[] = [];
  let listUnavailable = false;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'TempProductBySlugOnProductFeatureTable') {
            if (listUnavailable) {
              observer.next({
                data: { tempProductBySlug: null },
                errors: [{ message: 'Internal server error', path: ['tempProductBySlug', 'features'] }],
              });
              observer.complete();
              return;
            }
            observer.next({
              data: {
                tempProductBySlug: {
                  __typename: 'Product',
                  id: 'product',
                  features: features.map(feature => ({ ...feature })),
                },
              },
            });
            observer.complete();
          } else if (operation.operationName === 'FeatureOnEditProductFeatureItem') {
            observer.next({
              data: {
                feature: {
                  ...features.find(feature => feature.id === operation.variables.id),
                },
              },
            });
            observer.complete();
          } else if (operation.operationName === 'UpdateProductFeatureOnEditProductFeatureItem') {
            pending.push(success => {
              if (!success) return observer.error(new Error('Save A failed'));
              const feature = features.find(feature => feature.id === operation.variables.featureId)!;
              Object.assign(feature, operation.variables.input);
              observer.next({
                data: {
                  updateProductFeature: {
                    feature: { __typename: 'Feature', id: feature.id },
                  },
                },
              });
              observer.complete();
            });
          } else observer.error(new Error(`Unexpected operation: ${operation.operationName}`));
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductDetailFeatureSection slug="fixture-app" />
    </ApolloProvider>
  );
  return {
    client,
    pending,
    setListUnavailable: (unavailable: boolean) => {
      listUnavailable = unavailable;
    },
  };
}

const nameInput = () => screen.getByLabelText('기능 이름') as HTMLTextAreaElement;
async function open(id: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Name ${id} 정보 수정` }));
  await waitFor(() => expect(nameInput().value).toBe(`Name ${id}`));
}
function changeName(value: string) {
  fireEvent.change(nameInput(), { target: { value } });
}
function save() {
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
}
function close(method: string) {
  if (method === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
  else if (method === 'backdrop') {
    fireEvent.mouseDown(screen.getByRole('dialog'));
    fireEvent.click(screen.getByRole('dialog'));
  } else fireEvent.click(screen.getByRole('button', { name: '닫기' }));
}

it.each(['X', 'Escape', 'backdrop'])(
  'keeps B and its draft open after closing pending A with %s and A succeeds',
  async method => {
    const fixture = mountSection();
    await open('A');
    changeName('Saved A');
    save();
    await waitFor(() => expect(fixture.pending).toHaveLength(1));
    close(method);
    await open('B');
    changeName('Draft B');
    await act(async () => fixture.pending[0](true));
    await waitFor(() => expect(screen.getByText('Saved A', { selector: 'li span' })).toBeDefined());
    expect(screen.getByRole('dialog')).toBeDefined();
    expect(nameInput().value).toBe('Draft B');
    expect(nameInput().disabled).toBe(false);
    expect(notifications.show).not.toHaveBeenCalled();
    save();
    await waitFor(() => expect(fixture.pending).toHaveLength(2));
    await act(async () => fixture.pending[1](true));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Draft B', { selector: 'li span' })).toBeDefined();
    expect(notifications.show).toHaveBeenCalledExactlyOnceWith({
      message: '수정되었습니다.',
      color: 'teal',
    });
  }
);

it.each(['A', 'B'])('does not notify or close reopened %s when the old A request fails', async id => {
  const fixture = mountSection();
  await open('A');
  save();
  await waitFor(() => expect(fixture.pending).toHaveLength(1));
  close('Escape');
  await open(id);
  changeName(`Draft ${id}`);
  await act(async () => fixture.pending[0](false));
  expect(screen.getByRole('dialog')).toBeDefined();
  expect(nameInput().value).toBe(`Draft ${id}`);
  expect(nameInput().disabled).toBe(false);
  expect(notifications.show).not.toHaveBeenCalled();
});

it.each(['창을 닫은', '화면을 떠난'])('저장하는 중에 %s 뒤 저장이 실패하면 알린다', async left => {
  const fixture = mountSection();
  await open('A');
  changeName('Saved A');
  save();
  await waitFor(() => expect(fixture.pending).toHaveLength(1));
  if (left === '창을 닫은') {
    close('Escape');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  } else cleanup();
  expect(notifications.show).not.toHaveBeenCalled();

  await act(async () => fixture.pending[0](false));
  expect(notifications.show).toHaveBeenCalledExactlyOnceWith({
    title: '기능 정보를 저장하지 못했습니다.',
    message: 'Save A failed',
    color: 'red',
  });
});

it('keeps a new session of the same feature open when its old request succeeds', async () => {
  const fixture = mountSection();
  await open('A');
  changeName('Saved A');
  save();
  await waitFor(() => expect(fixture.pending).toHaveLength(1));
  close('X');
  await open('A');
  changeName('New A draft');
  await act(async () => fixture.pending[0](true));
  await waitFor(() => expect(screen.getByText('Saved A', { selector: 'li span' })).toBeDefined());
  expect(screen.getByRole('dialog')).toBeDefined();
  expect(nameInput().value).toBe('New A draft');
  expect(notifications.show).not.toHaveBeenCalled();
});

it('closes a saved feature edit and retries only the list after a GraphQL read failure', async () => {
  const fixture = mountSection();
  await open('A');
  changeName('Saved A');
  save();
  await waitFor(() => expect(fixture.pending).toHaveLength(1));
  fixture.setListUnavailable(true);
  await act(async () => fixture.pending[0](true));

  const retry = await screen.findByRole('button', { name: '다시 시도' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(notifications.show).toHaveBeenCalledExactlyOnceWith({ message: '수정되었습니다.', color: 'teal' });

  fixture.setListUnavailable(false);
  fireEvent.click(retry);
  await screen.findByText('Saved A', { selector: 'li span' });
  expect(fixture.pending).toHaveLength(1);
});

it('closes only the emoji picker on Escape and keeps the unsaved form', async () => {
  mountSection();
  await open('A');
  changeName('Draft A');
  const picker = screen.getByLabelText('이모지 선택기 열기').closest('details')!;
  picker.open = true;

  fireEvent.keyDown(picker, { key: 'Escape' });

  expect(picker.open).toBe(false);
  expect(nameInput().value).toBe('Draft A');
  expect(screen.queryByRole('dialog', { name: '저장하지 않고 닫을까요?' })).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
  answerDiscard('변경 내용 버리기');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each(closeMethods)('고친 기능 정보 창을 %s(으)로 닫으면 버릴지 묻고 계속 수정하면 입력을 남긴다', async method => {
  mountSection();
  await open('A');
  closeWindow('기능 정보 수정', method);
  expect(screen.queryByRole('dialog')).toBeNull();

  await open('A');
  changeName('Draft A');
  closeWindow('기능 정보 수정', method);
  answerDiscard('계속 수정');
  expect(nameInput().value).toBe('Draft A');

  closeWindow('기능 정보 수정', method);
  answerDiscard('변경 내용 버리기');
  expect(screen.queryByRole('dialog')).toBeNull();
});
