// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shortlist } from '../app/shortlist/[locale]/Shortlist';
import ko from '../messages/ko.json';

const text = ko.Shortlist;
let failing = false;
let added = true;
const requests: string[] = [];
const addedSlugs: string[] = [];

beforeEach(() => {
  failing = false;
  added = true;
  requests.length = 0;
  addedSlugs.length = 0;
  window.location.hash = '#fixture';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: { body: string }) => {
      const { operationName, variables } = JSON.parse(init.body) as {
        operationName: string;
        variables: { slug: string };
      };
      requests.push(operationName);
      if (operationName === 'AddShortlistItem') addedSlugs.push(variables.slug);
      if (failing) throw new TypeError('network is down');
      const data =
        operationName === 'AddShortlistItem'
          ? { addShortlistItem: added }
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
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { parse: undefined }));
  await openList();
  fireEvent.change(screen.getByLabelText(text.product), {
    target: { value: 'https://www.darun.io/ko/products/notion' },
  });
  fireEvent.change(screen.getByLabelText(text.reason), { target: { value: '문서 공유' } });

  await act(async () => void fireEvent.click(screen.getByRole('button', { name: text.add })));

  await screen.findByText(text.added);
  expect(requests).toContain('AddShortlistItem');
});

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const notion = 'https://www.darun.io/ko/products/notion';
const slack = 'https://www.darun.io/ko/products/slack';

async function submitCandidate(address: string, reason: string) {
  fireEvent.change(field(text.product), { target: { value: address } });
  fireEvent.change(field(text.reason), { target: { value: reason } });
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: text.add })));
}

it('팀원이 먼저 더한 후보이면 목록을 다시 읽고 작성한 주소와 이유를 남기며, 다른 후보를 더하면 비운다', async () => {
  await openList();
  added = false;
  await submitCandidate(notion, '댓글 권한이 필요하다');

  await screen.findByText(text.duplicate);
  expect(requests).toEqual(['TeamShortlist', 'AddShortlistItem', 'TeamShortlist']);
  expect([field(text.product).value, field(text.reason).value]).toEqual([notion, '댓글 권한이 필요하다']);

  added = true;
  await submitCandidate(slack, '댓글 권한이 필요하다');

  await screen.findByText(text.added);
  expect([field(text.product).value, field(text.reason).value]).toEqual(['', '']);
});

it('후보를 더하다 연결이 끊기면 작성한 주소와 이유를 남긴다', async () => {
  await openList();
  failing = true;
  await submitCandidate(notion, '문서 공유');

  await screen.findByText(text.addError);
  expect([field(text.product).value, field(text.reason).value]).toEqual([notion, '문서 공유']);
});

it.each([
  ['https://www.darun.io/ko/products/a.b', 'a.b'],
  ['https://www.darun.io/en/products/a.b/?from=search', 'a.b'],
  ['https://www.darun.io/ko/products/%ED%88%B4', '툴'],
])('상세 화면이 열리는 주소면 형식이 달라도 후보로 더한다: %s', async (address, slug) => {
  await openList();
  await submitCandidate(address, '예전부터 쓰던 주소');
  await screen.findByText(text.added);
  expect(addedSlugs).toEqual([slug]);
});

it.each([
  'https://example.com/ko/products/a.b',
  'https://www.darun.io/ko/products/a.b/alternatives',
  'https://www.darun.io/ko/products/%E0%A4%A',
])('서비스 상세 주소가 아니면 보내지 않는다: %s', async address => {
  await openList();
  await submitCandidate(address, '예전부터 쓰던 주소');
  await screen.findByText(text.addError);
  expect(addedSlugs).toEqual([]);
});
