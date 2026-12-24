// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shortlist } from '../app/shortlist/[locale]/Shortlist';
import ko from '../messages/ko.json';

const text = ko.Shortlist;
let failing = false;
const requests: string[] = [];

beforeEach(() => {
  failing = false;
  requests.length = 0;
  window.location.hash = '#fixture';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: { body: string }) => {
      const { operationName } = JSON.parse(init.body) as { operationName: string };
      requests.push(operationName);
      if (failing) throw new TypeError('network is down');
      const data =
        operationName === 'AddShortlistItem'
          ? { addShortlistItem: true }
          : {
              shortlist: {
                __typename: 'Shortlist',
                canAdd: true,
                viewToken: 'view',
                items: [{ __typename: 'ShortlistItem', slug: 'figma', name: 'Figma', reason: null }],
              },
            };
      return new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json' } });
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

async function openList() {
  render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <Shortlist candidates={null} startRequested={false} />
    </NextIntlClientProvider>
  );
  await screen.findByText('Figma');
}

it('창으로 돌아왔을 때 다시 읽지 못해도 목록과 입력하던 내용을 유지한다', async () => {
  await openList();
  fireEvent.change(screen.getByLabelText(text.reason), { target: { value: '댓글 권한이 필요하다' } });
  failing = true;

  await act(async () => void window.dispatchEvent(new Event('focus')));

  expect((await screen.findByRole('alert')).textContent).toBe(text.error);
  expect(screen.getByText('Figma')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>(text.reason).value).toBe('댓글 권한이 필요하다');
});

it('URL.parse가 없는 브라우저에서도 서비스 주소로 후보를 더한다', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static parse = undefined;
    }
  );
  await openList();
  fireEvent.change(screen.getByLabelText(text.product), {
    target: { value: 'https://www.darun.io/ko/products/notion' },
  });
  fireEvent.change(screen.getByLabelText(text.reason), { target: { value: '문서 공유' } });

  await act(async () => void fireEvent.click(screen.getByRole('button', { name: text.add })));

  await screen.findByText(text.added);
  expect(requests).toContain('AddShortlistItem');
});
