import { gql, ApolloLink, Observable, type ApolloClient } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import { container } from '../app/container';

const query = gql`
  query LocaleCacheRegression($locale: String!) {
    productBySlug(slug: "locale-cache-regression", locale: $locale) {
      __typename
      id
      name
      summary
      description
      voteCount
      features {
        __typename
        id
        name
        description
      }
    }
  }
`;

function product(locale: string, voteCount = 3) {
  return {
    __typename: 'Product',
    id: 'locale-cache-regression',
    name: locale === 'ko' ? '한국어 상품' : 'English product',
    summary: locale === 'ko' ? '한국어 요약' : 'English summary',
    description: locale === 'ko' ? '<p>한국어 본문</p>' : '<p>English body</p>',
    voteCount,
    features: [
      {
        __typename: 'Feature',
        id: 'locale-cache-feature',
        name: locale === 'ko' ? '한국어 기능' : 'English feature',
        description: locale === 'ko' ? '기능 설명' : 'Feature description',
      },
    ],
  };
}

function write(client: ApolloClient, locale: string, voteCount = 3) {
  client.writeQuery({
    query,
    variables: { locale },
    data: { productBySlug: product(locale, voteCount) },
  });
}

function read(client: ApolloClient, locale: string) {
  return client.readQuery({ query, variables: { locale } });
}

describe('page-owned Apollo cache', () => {
  it('isolates normalized product and feature translations across rendered pages', () => {
    const ko = container.createApolloClient();
    const en = container.createApolloClient();
    write(ko, 'ko');
    write(en, 'en');
    expect(read(ko, 'ko')).toEqual({ productBySlug: product('ko') });
    expect(read(en, 'en')).toEqual({ productBySlug: product('en') });
  });

  it('notifies observers on the same page of vote updates', async () => {
    const client = container.createApolloClient();
    write(client, 'ko');
    const seen: unknown[] = [];
    const subscription = client.watchQuery({ query, variables: { locale: 'ko' } }).subscribe(result => {
      seen.push(result.data);
    });
    try {
      write(client, 'ko', 8);
      expect(read(client, 'ko')).toEqual({ productBySlug: product('ko', 8) });
      await new Promise<void>(resolve => {
        queueMicrotask(resolve);
      });
      expect(seen).toContainEqual({ productBySlug: product('ko', 8) });
    } finally {
      subscription.unsubscribe();
    }
    expect(seen).toContainEqual({ productBySlug: product('ko') });
  });

  it('keeps late responses on their original page even when a user returns to the same locale', async () => {
    const ko = container.createApolloClient();
    const activePage = container.createApolloClient();
    let respond: (() => void) | undefined;
    const originalLink = ko.link;
    ko.setLink(
      new ApolloLink(
        () =>
          new Observable(observer => {
            respond = () => {
              observer.next({ data: { productBySlug: product('ko', 5) } });
              observer.complete();
            };
          })
      )
    );
    try {
      const pending = ko.query({
        query,
        variables: { locale: 'ko' },
        fetchPolicy: 'network-only',
      });
      write(activePage, 'ko', 11);
      expect(respond).toBeDefined();
      respond!();
      await pending;
      expect(read(activePage, 'ko')).toEqual({ productBySlug: product('ko', 11) });
      expect(read(ko, 'ko')).toEqual({ productBySlug: product('ko', 5) });
    } finally {
      ko.setLink(originalLink);
    }
  });
});
