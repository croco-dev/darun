// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ScreenshotComparisonEditor } from '../features/products/ProductDetailScreenshotSection/ScreenshotComparisonEditor';
import { answerDiscard, blocksLeaving } from './fixtures/discardPrompt';

const editor = {
  __typename: 'AdminScreenshotComparisonEditor',
  groups: [
    {
      __typename: 'AdminScreenshotComparisonGroup',
      id: 'group-1',
      title: '결제 화면 비교',
      purpose: '결제 단계 차이',
      revision: 1,
      items: [
        { __typename: 'AdminScreenshotComparisonItem', screenshotId: 'shot-1', imageRevision: 1, label: 'A' },
        { __typename: 'AdminScreenshotComparisonItem', screenshotId: 'shot-2', imageRevision: 1, label: 'B' },
      ],
    },
  ],
  screenshots: [],
};

afterEach(() => cleanup());

it('묶음 전체 해제는 지워질 묶음을 보여 주고, 확인 전에는 서버에서 지우지 않는다', async () => {
  const calls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          calls.push(operation.operationName ?? '');
          observer.next({
            data:
              operation.operationName === 'RemoveScreenshotComparison'
                ? { removeScreenshotComparison: true }
                : { adminScreenshotComparisonEditor: editor },
          });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ScreenshotComparisonEditor productId="product-1" />
    </ApolloProvider>
  );

  fireEvent.click(screen.getByRole('button', { name: '화면 비교 묶음' }));
  fireEvent.change(await screen.findByLabelText('비교 묶음 선택'), { target: { value: 'group-1' } });
  fireEvent.click(screen.getByRole('button', { name: '묶음 전체 해제' }));
  const dialog = screen.getByRole('dialog', { name: '비교 묶음을 해제할까요?' });
  expect(dialog.textContent).toContain('결제 화면 비교');
  fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
  expect(calls).not.toContain('RemoveScreenshotComparison');

  fireEvent.click(screen.getByRole('button', { name: '묶음 전체 해제' }));
  fireEvent.click(screen.getByRole('button', { name: '묶음 해제' }));
  await waitFor(() => expect(calls.filter(name => name === 'RemoveScreenshotComparison')).toHaveLength(1));
  client.stop();
});

it('고치던 묶음에서 다른 묶음을 고르면 버릴지 묻고, 취소하면 선택과 입력을 그대로 둔다', async () => {
  const saved = structuredClone(editor);
  saved.groups.push({ ...structuredClone(editor.groups[0]), id: 'group-2', title: '가입 화면 비교' });
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'SaveScreenshotComparison') {
            const { id, title } = operation.variables['draft'];
            const group = saved.groups.find(row => row.id === id)!;
            Object.assign(group, { title, revision: group.revision + 1 });
            observer.next({ data: { saveScreenshotComparison: id } });
          } else observer.next({ data: { adminScreenshotComparisonEditor: structuredClone(saved) } });
          observer.complete();
        })
    ),
  });
  render(
    <ApolloProvider client={client}>
      <ScreenshotComparisonEditor productId="product-1" />
    </ApolloProvider>
  );
  const prompt = '저장하지 않고 다른 묶음을 열까요?';
  fireEvent.click(screen.getByRole('button', { name: '화면 비교 묶음' }));
  const group = await screen.findByLabelText<HTMLSelectElement>('비교 묶음 선택');
  const select = (id: string) => fireEvent.change(group, { target: { value: id } });
  const title = () => screen.getByLabelText<HTMLInputElement>('묶음 제목');
  const changeTitle = (value: string) => fireEvent.change(title(), { target: { value } });

  select('group-1');
  select('group-2');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(title().value).toBe('가입 화면 비교');
  expect(blocksLeaving()).toBe(false);

  changeTitle('고치던 제목');
  expect(blocksLeaving()).toBe(true);
  select('group-1');
  answerDiscard('계속 수정', prompt);
  expect(group.value).toBe('group-2');
  expect(title().value).toBe('고치던 제목');
  select('group-1');
  answerDiscard('변경 내용 버리기', prompt);
  expect(group.value).toBe('group-1');
  expect(title().value).toBe('결제 화면 비교');

  changeTitle('저장한 제목');
  fireEvent.click(screen.getByRole('button', { name: '비교 묶음 저장' }));
  await screen.findByText('비교 묶음을 저장했습니다.');
  await waitFor(() => expect(title().value).toBe('저장한 제목'));
  select('group-2');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(title().value).toBe('가입 화면 비교');
  client.stop();
});
