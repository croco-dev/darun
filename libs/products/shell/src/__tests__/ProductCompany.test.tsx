import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { NextIntlClientProvider } from 'next-intl';
import React from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import { ProductCompany } from '../components/ProductCompany/ProductCompany';

afterEach(() => vi.unstubAllEnvs());

describe.each(['UTC', 'Asia/Seoul', 'America/Los_Angeles'])('%s 회사 개업일 표시', timeZone => {
  beforeEach(() => vi.stubEnv('TZ', timeZone));
  it.each([
    ['2026-01-01T00:00:00.000Z', '2026. 01. 01.', 'Jan 1, 2026'],
    ['2024-02-29T00:00:00.000Z', '2024. 02. 29.', 'Feb 29, 2024'],
    ['2010-08-10T00:00:00.000Z', '2010. 08. 10.', 'Aug 10, 2010'],
    ['2008-12-31T15:00:00.000Z', '2009. 01. 01.', 'Jan 1, 2009'],
    ['1988-05-08T14:00:00.000Z', '1988. 05. 09.', 'May 9, 1988'],
    ['2025-12-31T23:30:00.000Z', '2026. 01. 01.', 'Jan 1, 2026'],
  ])('%s에 저장된 설립일을 한영 회사 정보에 서울 날짜로 표시한다', async (startAt, ko, en) => {
    for (const locale of ['ko', 'en']) {
      const client = new ApolloClient({
        cache: new InMemoryCache(),
        link: new ApolloLink(
          operation =>
            new Observable(observer => {
              if (operation.operationName === 'OtherCompanyProducts') {
                observer.next({ data: { otherCompanyProducts: [] } });
                observer.complete();
                return;
              }
              observer.next({
                data: {
                  productBySlug: {
                    id: 'product-1',
                    ownedCompany: {
                      id: 'company-1',
                      name: 'Calendar Company',
                      type: '',
                      address: '',
                      startAt,
                    },
                  },
                },
              });
              observer.complete();
            })
        ),
      });
      try {
        const content = (
          <ApolloProvider client={client}>
            <NextIntlClientProvider
              locale={locale}
              timeZone="UTC"
              messages={{
                ProductDetail: {
                  company: {
                    field: { name: 'Name', foundedAt: 'Founded' },
                  },
                },
              }}
            >
              <ProductCompany slug="calendar-company" />
            </NextIntlClientProvider>
          </ApolloProvider>
        );
        const html = await new Promise<string>((resolve, reject) => {
          const stream = new PassThrough();
          let markup = '';
          stream.setEncoding('utf8');
          stream.on('data', chunk => (markup += chunk));
          stream.on('end', () => resolve(markup));
          stream.on('error', reject);
          const rendering = renderToPipeableStream(content, {
            onAllReady: () => rendering.pipe(stream),
            onError: reject,
          });
        });
        const host = document.createElement('div');
        host.innerHTML = html;
        expect(host.querySelector('time')?.textContent).toBe(locale === 'ko' ? ko : en);
        expect(host.querySelector('time')?.dateTime).toBe(ko.slice(0, -1).replaceAll('. ', '-'));
      } finally {
        client.stop();
      }
    }
  });
});
