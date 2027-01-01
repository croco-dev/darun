// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProductContentReviewPanel } from '../../../libs/products/feature/src/ProductContentReview/ProductContentReviewPanel';
import { answerDiscard, blocksLeaving } from './fixtures/discardPrompt';

const review = {
  __typename: 'AdminProductContentReviewDetail',
  id: 'product-1',
  name: '편집 도구',
  summary: '요약',
  description: '<p>소개</p>',
  features: [],
  status: 'UNREVIEWED',
  due: false,
};
const discardTitle = '저장하지 않고 닫을까요?';
const clients: ApolloClient[] = [];

afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function rejected(code: string, message: string) {
  return { data: null, errors: [{ message, extensions: { code } }] };
}

async function openForm(...saveReplies: ApolloLink.Result[]) {
  const saves: unknown[] = [];
  let detailReads = 0;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'AdminProductContentReviewDetail') {
            detailReads += 1;
            observer.next({ data: { adminProductContentReview: { ...review, revision: String(detailReads) } } });
          } else if (operation.operationName === 'AdminProductContentReviewRecords') {
            observer.next({
              data: {
                adminProductContentReviewHistory: {
                  __typename: 'AdminProductContentReviewHistory',
                  records: [],
                  nextCursor: null,
                },
              },
            });
          } else {
            observer.next(
              saveReplies[saves.push(operation.variables['input']) - 1] ?? {
                data: { recordAdminProductContentReview: { __typename: 'AdminProductContentReviewRecord', id: '1' } },
              }
            );
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <a href="/products/other">다른 서비스</a>
      <ProductContentReviewPanel slug="editor" />
    </ApolloProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: '검토 기록' }));
  await startReview();
  return saves;
}

async function startReview() {
  fireEvent.click(await screen.findByRole('button', { name: '검토 기록 남기기' }));
  return screen.findByLabelText<HTMLTextAreaElement>(/검토 메모/);
}

const memo = () => screen.getByLabelText<HTMLTextAreaElement>(/검토 메모/);
const write = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const cancel = () => fireEvent.click(screen.getByRole('button', { name: '취소' }));
const save = () => fireEvent.click(screen.getByRole('button', { name: '검토 저장' }));

describe('소개·기능 검토 기록 쓰기', () => {
  it.each([
    [/검토 메모/, '가격표와 대조했다'],
    [/참고 링크/, 'https://example.com/pricing'],
    [/다음 확인일/, '2027-03-01'],
  ])('%s 칸에 쓴 내용이 있으면 취소하기 전에 묻고, 버리면 빈 칸으로 다시 연다', async (label, value) => {
    await openForm();
    write(label, value);
    expect(blocksLeaving()).toBe(true);

    cancel();
    answerDiscard('계속 수정');
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe(value);

    cancel();
    answerDiscard('변경 내용 버리기');
    expect(screen.queryByLabelText(/검토 메모/)).toBeNull();
    expect(blocksLeaving()).toBe(false);
    await startReview();
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe('');
  });

  it('쓴 내용이 없으면 묻지 않고 취소한다', async () => {
    await openForm();
    expect(blocksLeaving()).toBe(false);
    cancel();
    expect(screen.queryByRole('dialog', { name: discardTitle })).toBeNull();
    expect(screen.queryByLabelText(/검토 메모/)).toBeNull();
  });

  it('창을 닫아도 쓰던 내용을 남기고, 다른 화면으로 가기 전에 묻는다', async () => {
    await openForm();
    write(/검토 메모/, '가격표와 대조했다');
    fireEvent.click(
      within(screen.getByRole('dialog', { name: '소개·기능 검토' })).getByRole('button', { name: '닫기' })
    );
    fireEvent.click(screen.getByText('다른 서비스'));
    answerDiscard('계속 수정', '저장하지 않고 나갈까요?');
    fireEvent.click(screen.getByRole('button', { name: '검토 기록' }));
    expect(memo().value).toBe('가격표와 대조했다');
  });

  it('검토 중 내용이 바뀌어 최신 내용을 불러와도 쓰던 메모를 남기고, 저장하면 더 묻지 않는다', async () => {
    const saves = await openForm(rejected('PRODUCT_CONTENT_REVIEW_STALE', '바뀌었습니다.'));
    write(/검토 메모/, '가격표와 대조했다');
    save();
    fireEvent.click(await screen.findByRole('button', { name: '최신 내용 불러오기' }));
    await screen.findByRole('button', { name: '검토 저장' });
    expect(memo().value).toBe('가격표와 대조했다');

    save();
    await screen.findByText('검토 기록을 저장했습니다.');
    expect(saves).toHaveLength(2);
    expect(blocksLeaving()).toBe(false);
    expect((await startReview()).value).toBe('');
  });

  it('서버가 입력을 거절하면 고칠 내용을 알리고, 고친 뒤 저장할 수 있다', async () => {
    const reason = '참고 링크는 띄어쓰기 없이 HTTP 또는 HTTPS 주소로 입력해 주세요.';
    const saves = await openForm(rejected('BAD_USER_INPUT', reason));
    write(/검토 메모/, '가격표와 대조했다');
    write(/참고 링크/, 'https://example.com/요금 안내');
    save();
    await screen.findByText(reason);

    write(/참고 링크/, 'https://example.com/요금안내');
    save();
    await screen.findByText('검토 기록을 저장했습니다.');
    expect(saves).toHaveLength(2);
  });

  it('서버 오류로 저장하지 못하면 내부 오류 문구 대신 다시 시도하라고 알린다', async () => {
    await openForm(rejected('INTERNAL_SERVER_ERROR', 'Internal server error'));
    write(/검토 메모/, '가격표와 대조했다');
    save();
    await screen.findByText('검토 기록을 저장하지 못했습니다. 다시 시도해 주세요.');
    expect(screen.queryByText('Internal server error')).toBeNull();
  });
});
