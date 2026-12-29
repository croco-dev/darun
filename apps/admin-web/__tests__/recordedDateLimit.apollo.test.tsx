// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProductUsageConditionsModal } from '../features/products/ProductDetailDescriptionSection/ProductUsageConditionsModal';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const saves = vi.fn();
let client: ApolloClient;

beforeEach(() => {
  saves.mockReset();
  vi.useFakeTimers({ toFake: ['Date'] });
  // 한국은 2026-12-30 자정이고 UTC는 아직 2026-12-29다.
  vi.setSystemTime(new Date('2026-12-29T15:00:00.000Z'));
  client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationType === 'mutation') saves(operation.variables['input'].items[0].checkedOn);
          observer.next({
            data:
              operation.operationType === 'mutation'
                ? { saveAdminProductUsageConditions: { __typename: 'AdminProductUsageConditions', revision: '2' } }
                : {
                    adminProductUsageConditions: {
                      __typename: 'AdminProductUsageConditions',
                      productId: 'product-1',
                      revision: '1',
                      items: [
                        {
                          __typename: 'AdminProductUsageCondition',
                          statement: '무료 플랜은 문서 10개까지 만들 수 있습니다.',
                          sourceUrl: 'https://example.com/pricing',
                          excerpt: 'Up to 10 documents',
                          checkedOn: '2026-11-01',
                          freeExport: false,
                        },
                      ],
                    },
                  },
          });
          observer.complete();
        })
    ),
  });
});
afterEach(() => {
  cleanup();
  client.stop();
  vi.useRealTimers();
});

it('사용 조건의 확인 날짜는 한국 기준 오늘까지만 저장한다', async () => {
  const onClose = vi.fn();
  render(
    <ApolloProvider client={client}>
      <ProductUsageConditionsModal slug="sample" onClose={onClose} />
    </ApolloProvider>
  );
  const input = await screen.findByLabelText<HTMLInputElement>('확인 날짜');
  const save = screen.getByRole('button', { name: '사용 조건 저장' });

  fireEvent.change(input, { target: { value: '2026-12-31' } });
  fireEvent.click(save);
  expect(input.validity.rangeOverflow).toBe(true);
  expect(saves).not.toHaveBeenCalled();

  fireEvent.change(input, { target: { value: '2026-12-30' } });
  fireEvent.click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(saves).toHaveBeenCalledExactlyOnceWith('2026-12-30');
});
