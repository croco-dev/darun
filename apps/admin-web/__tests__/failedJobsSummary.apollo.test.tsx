// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { FailedJobsSummary } from '../features/dashboard/FailedJobsSummary';

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function job(id: string) {
  return {
    __typename: 'TranslationJob',
    id,
    entityType: 'product',
    entityId: 'p1',
    locale: 'en',
    status: 'failed',
    model: 'model',
    message: null,
    error: 'boom',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function descriptionJob(id: string) {
  return {
    __typename: 'ProductDescriptionJob',
    id,
    productId: 'p1',
    productSlug: 'p1',
    status: 'failed',
    writerModel: 'w',
    reviewerModel: 'r',
    message: null,
    error: 'boom',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

it('shows failure records as a neutral count and says retried jobs are still counted', async () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          observer.next({
            data:
              operation.operationName === 'GetTranslationJobsOnAdmin'
                ? {
                    translationJobPage: {
                      __typename: 'TranslationJobPage',
                      nextCursor: 'more',
                      jobs: Array.from({ length: 20 }, (_, index) => job(`t${index}`)),
                    },
                  }
                : {
                    productDescriptionJobPage: {
                      __typename: 'ProductDescriptionJobPage',
                      nextCursor: null,
                      jobs: [descriptionJob('d1')],
                    },
                  },
          });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <FailedJobsSummary />
    </ApolloProvider>
  );

  const translation = await screen.findByText('20+건');
  expect(translation.className).not.toContain('text-destructive');
  expect(await screen.findByText('1건')).toBeTruthy();
  expect(screen.getByRole('region', { name: 'LLM 작업 실패 기록' })).toBeTruthy();
  expect(screen.getByText(/재시도해 성공한 작업의 실패 기록도 함께 셉니다/)).toBeTruthy();
});
