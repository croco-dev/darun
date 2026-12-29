// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable, type OperationVariables } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CompanyDetail } from '../features/companies/CompanyDetail';
import { answerDiscard, blocksLeaving } from './fixtures/discardPrompt';

vi.mock('@darun/utils-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@darun/utils-router')>()),
  useRouter: () => ({ refresh: () => {} }),
}));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function mountCompany() {
  const facts = { name: '예시', type: '주식회사', address: '서울', startAt: null };
  const company = { __typename: 'Company', id: 'source', ...facts };
  const target = { __typename: 'Company', id: 'target', ...facts, name: '대표 예시' };
  let version = 0;
  const merges: Record<string, unknown>[] = [];
  const saves: (() => void)[] = [];
  const finishMerges: (() => void)[] = [];
  const answers: Record<string, (variables: OperationVariables) => object> = {
    AdminCompanyDetailOnCompanyDetail: () => ({
      adminCompanyDetail: {
        __typename: 'AdminCompanyDetail',
        company,
        version,
        linkedProductRevision: 'products-1',
        linkedProducts: [],
        corrections: [],
      },
    }),
    AdminCompanyMergeReceiptOnCompanyDetail: () => ({ adminCompanyMergeReceipt: null }),
    SearchCompanyMergeTargets: () => ({ searchCompanies: [target] }),
    AdminCompanyMergePreview: () => ({
      adminCompanyMergePreview: {
        __typename: 'AdminCompanyMergePreview',
        source: company,
        target,
        sourceProducts: [],
        targetProducts: [],
        revision: `revision-${version}`,
      },
    }),
    CorrectAdminCompanyOnCompanyDetail: ({ ['input']: input }) => {
      const previous = { __typename: 'AdminCompanyCorrectionValues', ...facts, address: company.address };
      company.address = input.address;
      version += 1;
      return {
        correctAdminCompany: {
          __typename: 'AdminCompanyCorrectionPayload',
          company,
          version,
          correction: {
            __typename: 'AdminCompanyCorrection',
            version,
            actorId: 'admin',
            memo: null,
            referenceUrl: null,
            correctedAt: '2026-12-01T00:00:00.000Z',
            previous,
            current: { ...previous, address: company.address },
          },
        },
      };
    },
    MergeAdminCompanies: ({ ['input']: input }) => {
      merges.push(input);
      return {
        mergeAdminCompanies: {
          __typename: 'AdminCompanyMergeReceipt',
          sourceId: 'source',
          targetId: 'target',
          sourceFacts: { __typename: 'AdminCompanyCorrectionValues', ...facts },
          movedProducts: [],
          actorId: 'admin',
          mergedAt: '2026-12-01T00:00:00.000Z',
        },
      };
    },
  };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      ({ operationName, variables }) =>
        new Observable(observer => {
          const respond = () => {
            observer.next({ data: structuredClone(answers[operationName!]!(variables)) });
            observer.complete();
          };
          if (operationName === 'CorrectAdminCompanyOnCompanyDetail') saves.push(respond);
          else if (operationName === 'MergeAdminCompanies') finishMerges.push(respond);
          else respond();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <CompanyDetail id="source" />
    </ApolloProvider>
  );
  return { merges, saves, finishMerges };
}

const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const target = () => screen.getByRole<HTMLSelectElement>('combobox', { name: '대표 회사 선택' });

async function previewMerge() {
  fireEvent.change(await screen.findByRole('searchbox', { name: '대표 회사 이름' }), { target: { value: '예시' } });
  fireEvent.click(button('검색'));
  await screen.findByRole('combobox', { name: '대표 회사 선택' });
  fireEvent.change(target(), { target: { value: 'target' } });
  fireEvent.click(button('통합 미리보기'));
  await screen.findByRole('button', { name: '확인한 내용으로 통합' });
}

it.each([
  ['수정 메모 선택', '등기 변경'],
  ['수정 근거 URL 선택', 'https://example.com/notice'],
])('저장하지 않은 %s이 있으면 통합 전에 묻고, 버리기로 한 뒤에만 통합한다', async (label, value) => {
  const { merges, finishMerges } = mountCompany();
  await previewMerge();
  fireEvent.change(field(label), { target: { value } });

  fireEvent.click(button('확인한 내용으로 통합'));
  answerDiscard('계속 수정', '저장하지 않고 통합할까요?');
  expect(finishMerges).toHaveLength(0);
  expect(field(label).value).toBe(value);
  expect(target().value).toBe('target');

  fireEvent.click(button('확인한 내용으로 통합'));
  answerDiscard('변경 내용 버리기', '저장하지 않고 통합할까요?');
  await waitFor(() => expect(finishMerges).toHaveLength(1));
  expect(field(label).closest('fieldset')!.disabled).toBe(true);
  finishMerges[0]!();
  await screen.findByRole('heading', { name: '회사 통합 이력' });
  expect(merges).toEqual([
    { sourceId: 'source', targetId: 'target', expectedRevision: 'revision-0', requestId: expect.any(String) },
  ]);
  expect(blocksLeaving()).toBe(false);
});

it('정정을 저장하는 동안에는 통합하지 않고, 저장한 뒤에는 바뀐 정보로 다시 미리 본 내용만 통합한다', async () => {
  const { merges, saves, finishMerges } = mountCompany();
  await previewMerge();
  fireEvent.change(field('주소'), { target: { value: '부산' } });
  fireEvent.click(button('저장'));
  await waitFor(() => expect(saves).toHaveLength(1));
  expect(button('확인한 내용으로 통합').disabled).toBe(true);

  saves[0]!();
  await screen.findByText('회사 정보를 수정했습니다.');
  expect(screen.queryByRole('button', { name: '확인한 내용으로 통합' })).toBeNull();
  await screen.findByText('회사 정보가 바뀌었습니다. 통합 미리보기를 다시 확인해 주세요.');
  expect(target().value).toBe('target');

  fireEvent.click(button('통합 미리보기'));
  fireEvent.click(await screen.findByRole('button', { name: '확인한 내용으로 통합' }));
  await waitFor(() => expect(finishMerges).toHaveLength(1));
  finishMerges[0]!();
  await screen.findByRole('heading', { name: '회사 통합 이력' });
  expect(merges).toMatchObject([{ expectedRevision: 'revision-1' }]);
});
