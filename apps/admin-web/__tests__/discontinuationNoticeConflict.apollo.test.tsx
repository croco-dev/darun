// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ProductDiscontinuationNoticeControl } from '../features/products/ProductDetailInfoSection/ProductDiscontinuationNoticeControl';

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function mountControl(initial: object = {}) {
  const opened = {
    __typename: 'AdminDiscontinuationNoticeDetails',
    name: '예시 서비스',
    endedOn: '2026-11-01',
    officialUrl: 'https://example.com/notice',
    successorSlug: null as string | null,
  };
  const state = {
    __typename: 'AdminProductDiscontinuationNotice',
    productId: 'product-1',
    productName: '예시 서비스',
    version: '1:1',
    published: true,
    canPublish: true,
    canWithdraw: true,
    notice: opened,
    ...initial,
  };
  const submissions: Record<string, unknown>[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const { expectedVersion, notice } = operation.variables;
          if (operation.operationName === 'AdminProductDiscontinuationNotice') {
            observer.next({ data: { adminProductDiscontinuationNotice: structuredClone(state) } });
          } else {
            submissions.push({ expectedVersion, ...notice });
            if (expectedVersion === state.version) {
              Object.assign(state, {
                version: '1:9',
                published: true,
                canWithdraw: true,
                notice: { ...opened, ...notice },
              });
              observer.next({ data: { publishAdminProductDiscontinuationNotice: structuredClone(state) } });
            } else {
              observer.next({ errors: [{ message: '충돌', extensions: { code: 'DISCONTINUATION_NOTICE_STALE' } }] });
            }
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductDiscontinuationNoticeControl slug="sample" />
    </ApolloProvider>
  );
  const input = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);
  const change = (label: string | RegExp, value: string) => fireEvent.change(input(label), { target: { value } });
  const publish = () => screen.getByRole<HTMLButtonElement>('button', { name: '안내 공개' });
  const submit = () => fireEvent.submit(publish().closest('form')!);
  const refresh = async () => fireEvent.click(await screen.findByRole('button', { name: '최신 상태 확인' }));
  return { opened, state, submissions, input, change, publish, submit, refresh };
}

it('종료 안내가 충돌하면 고치지 않은 칸은 최신 값으로 채우고, 같은 칸은 고른 뒤에만 최신 버전으로 공개한다', async () => {
  const { opened, state, submissions, input, change, publish, submit, refresh } = mountControl();
  fireEvent.click(await screen.findByRole('button', { name: '종료 안내 수정' }));
  change(/후속 제품 주소/, 'notion');
  Object.assign(state, { version: '1:2', notice: { ...opened, endedOn: '2026-11-15' } });
  submit();
  await refresh();
  await waitFor(() => expect(input('종료일').value).toBe('2026-11-15'));
  expect(input(/후속 제품 주소/).value).toBe('notion');
  expect(publish().disabled).toBe(false);

  change('공식 공지 URL', 'https://example.com/mine');
  Object.assign(state, {
    version: '1:3',
    notice: { ...opened, endedOn: '2026-11-15', officialUrl: 'https://example.com/theirs' },
  });
  submit();
  await refresh();
  const choice = await screen.findByRole('group', { name: '공식 공지 URL 충돌' });
  expect(choice.textContent).toContain('https://example.com/theirs');
  expect(choice.textContent).toContain('https://example.com/mine');
  expect(screen.getAllByRole('group', { name: /충돌$/ })).toHaveLength(1);
  expect(publish().disabled).toBe(true);
  submit();
  expect(submissions).toHaveLength(2);

  fireEvent.click(within(choice).getByRole('button', { name: '최신 값 사용' }));
  expect(input('공식 공지 URL').value).toBe('https://example.com/theirs');
  submit();
  await screen.findByText('종료 안내를 공개했습니다.');
  expect(submissions.map(({ expectedVersion }) => expectedVersion)).toEqual(['1:1', '1:2', '1:3']);
  expect(submissions[2]).toEqual({
    expectedVersion: '1:3',
    name: '예시 서비스',
    endedOn: '2026-11-15',
    officialUrl: 'https://example.com/theirs',
    successorSlug: 'notion',
  });
});

it('고치는 동안 비공개로 바뀐 안내는 그 사실과 가능한 이유를 알리고, 다시 공개를 눌러야만 공개한다', async () => {
  const { opened, state, submissions, input, change, submit, refresh } = mountControl();
  fireEvent.click(await screen.findByRole('button', { name: '종료 안내 수정' }));
  change('종료일', '2026-12-01');
  Object.assign(state, { version: '1:2', published: false, canWithdraw: false });
  submit();
  await refresh();

  expect((await screen.findByText(/그사이 종료 안내가 비공개로 바뀌었습니다/)).getAttribute('role')).toBe('alert');
  expect(screen.queryByText(/최신 상태를 불러왔습니다/)).toBeNull();
  expect(input('종료일').value).toBe('2026-12-01');
  expect(screen.queryByRole('button', { name: '안내 공개' })).toBeNull();
  fireEvent.submit(input('종료일').closest('form')!);
  expect(submissions).toHaveLength(1);

  change('공식 공지 URL', '');
  fireEvent.click(screen.getByRole('button', { name: '다시 공개' }));
  expect(submissions).toHaveLength(1);
  change('공식 공지 URL', opened.officialUrl);
  fireEvent.click(screen.getByRole('button', { name: '다시 공개' }));
  await screen.findByText('종료 안내를 공개했습니다.');
  expect(submissions[1]).toMatchObject({ expectedVersion: '1:2', endedOn: '2026-12-01' });
});

it('새 안내를 작성하는 동안 다른 관리자가 공개했다가 철회했어도 비공개로 바뀐 사실을 알린다', async () => {
  const { opened, state, change, submit, refresh } = mountControl({
    published: false,
    canWithdraw: false,
    notice: null,
  });
  fireEvent.click(await screen.findByRole('button', { name: '종료 안내 작성' }));
  change('종료일', '2026-12-01');
  Object.assign(state, { version: '1:3', notice: opened });
  submit();
  await refresh();
  await screen.findByText(/그사이 종료 안내가 비공개로 바뀌었습니다/);
});

it('이미 비공개인 안내를 다시 작성할 때는 그사이 비공개로 바뀌었다고 하지 않는다', async () => {
  const { state, change, publish, submit, refresh } = mountControl({ published: false, canWithdraw: false });
  fireEvent.click(await screen.findByRole('button', { name: '종료 안내 작성' }));
  change('종료일', '2026-12-01');
  Object.assign(state, { version: '2:1' });
  submit();
  await refresh();
  await screen.findByText(/최신 상태를 불러왔습니다/);
  expect(screen.queryByText(/비공개로 바뀌었습니다/)).toBeNull();
  expect(publish().disabled).toBe(false);
});

it('서비스를 다시 공개했다가 중지해 안내가 내려갔으면 다른 관리자가 철회했다고 단정하지 않는다', async () => {
  const { state, submissions, change, submit, refresh } = mountControl();
  fireEvent.click(await screen.findByRole('button', { name: '종료 안내 수정' }));
  change('종료일', '2026-12-01');
  Object.assign(state, { version: '3:1', published: false, canWithdraw: false });
  submit();
  await refresh();

  const notice = await screen.findByText(/작성하던 내용은 남아 있습니다/);
  expect(notice.textContent).not.toContain('다른 관리자가 종료 안내를 철회했습니다');
  expect(notice.textContent).toContain('서비스를 다시 공개했다가 중지했을 수 있습니다');
  fireEvent.click(screen.getByRole('button', { name: '다시 공개' }));
  await screen.findByText('종료 안내를 공개했습니다.');
  expect(submissions[1]).toMatchObject({ expectedVersion: '3:1', endedOn: '2026-12-01' });
});
