// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ComparisonDictionaryDialog } from '../features/products/ProductDetailFeatureSection/FeatureComparisonEditor';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

it('비교 기준에 공백만 넣으면 글자 수가 아니라 빈 칸을 채우라고 알린다', async () => {
  const inputs: Record<string, string>[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'AdminComparisonCriteria') {
            observer.next({ data: { adminComparisonCriteria: [] } });
          } else {
            const input: Record<string, string> = operation.variables['input'];
            inputs.push(input);
            const rejected = Object.values(input).some(value => !value.trim() || value.length > 500);
            observer.next(
              rejected
                ? { errors: [{ message: 'invalid', extensions: { code: 'product-comparison/invalid-criterion' } }] }
                : {
                    data: { adminCreateComparisonCriterion: { __typename: 'ComparisonCriterion', id: 'criterion-1' } },
                  }
            );
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);
  const onClose = vi.fn();
  render(
    <ApolloProvider client={client}>
      <ComparisonDictionaryDialog onClose={onClose} />
    </ApolloProvider>
  );
  const write = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => fireEvent.submit(screen.getByRole('button', { name: '저장' }).closest('form')!);
  const tooLong = '이름은 100자, 정의는 500자까지 입력해 주세요.';

  await screen.findByLabelText('한국어 이름');
  write('한국어 이름', '오프라인 사용');
  write('영어 이름', 'Offline use');
  write('한국어 정의', ' ');
  write('영어 정의', 'Works without a connection');
  save();
  expect((await screen.findByRole('alert')).textContent).toBe(
    '이름과 정의를 모두 입력해 주세요. 공백만 넣을 수는 없습니다.'
  );
  expect(onClose).not.toHaveBeenCalled();

  write('한국어 정의', '가'.repeat(501));
  save();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(tooLong));

  write('한국어 정의', '연결 없이 쓸 수 있다');
  save();
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(inputs.at(-1)).toMatchObject({ labelKo: '오프라인 사용', definitionKo: '연결 없이 쓸 수 있다' });
});
