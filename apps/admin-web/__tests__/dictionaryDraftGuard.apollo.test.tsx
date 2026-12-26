// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps, ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { CategoryDictionary } from '../features/products/CategoryDictionary';
import { SearchSynonymDictionary } from '../features/settings/SearchSynonymDictionary';
import { answerDiscard, blocksLeaving, closeMethods, closeWindow } from './fixtures/discardPrompt';

vi.mock('@darun/utils-router', () => ({ Link: (props: ComponentProps<'a'>) => <a {...props} /> }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function mount(ui: ReactElement, answer: (operation: ApolloLink.Operation) => object) {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          observer.next({ data: structuredClone(answer(operation)) });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <a href="/products">서비스 관리</a>
      {ui}
    </ApolloProvider>
  );
}

const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('고치던 동의어 그룹이 있을 때만 다른 그룹을 열거나 화면을 떠나기 전에 묻는다', async () => {
  const group = (id: string, terms: string[], previousTerms: string[] | null = null) => ({
    __typename: 'AdminSearchSynonymGroup',
    id,
    version: 1,
    terms,
    previousTerms,
  });
  const dictionary = {
    __typename: 'AdminSearchSynonymDictionary',
    revision: 1,
    groups: [
      group('group-1', ['노션', 'Notion']),
      group('group-2', ['피그마', 'Figma']),
      group('group-3', [], ['슬랙', 'Slack']),
    ],
  };
  mount(<SearchSynonymDictionary />, ({ operationName, variables }) => {
    if (operationName !== 'SaveAdminSearchSynonymGroup') return { adminSearchSynonymDictionary: dictionary };
    dictionary.revision = 2;
    Object.assign(
      dictionary.groups.find(({ id }) => id === variables['draft'].id)!,
      {
        terms: variables['draft'].terms,
        version: 2,
      }
    );
    return { saveAdminSearchSynonymGroup: dictionary };
  });
  const prompt = '저장하지 않고 다른 그룹을 열까요?';
  const terms = () => screen.getByLabelText<HTMLTextAreaElement>('동의어');
  const open = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  await screen.findByRole('button', { name: '노션 · Notion' });
  open('노션 · Notion');
  open('슬랙 · Slack');
  open('피그마 · Figma');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(blocksLeaving()).toBe(false);

  change('동의어', '피그마\nFigma\n피그');
  for (const name of ['노션 · Notion', '슬랙 · Slack', '새 그룹']) {
    open(name);
    answerDiscard('계속 수정', prompt);
    expect(terms().value).toBe('피그마\nFigma\n피그');
  }
  expect(blocksLeaving()).toBe(true);
  fireEvent.click(screen.getByRole('link', { name: '서비스 관리' }));
  answerDiscard('계속 수정', '저장하지 않고 나갈까요?');

  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('저장했습니다. 다음 검색부터 새 사전을 사용합니다.');
  expect(blocksLeaving()).toBe(false);
  open('노션 · Notion');
  expect(screen.queryByRole('dialog')).toBeNull();

  change('동의어', '버릴 표현');
  open('피그마 · Figma · 피그');
  answerDiscard('변경 내용 버리기', prompt);
  expect(terms().value).toBe('피그마\nFigma\n피그');
  expect(document.activeElement).toBe(terms());
});

it.each(closeMethods)('입력한 카테고리 창을 %s(으)로 닫을 때만 버릴지 묻는다', async method => {
  const category = {
    __typename: 'AdminCategoryDictionaryEntry',
    id: 'category-1',
    slug: 'design',
    labelKo: '디자인',
    labelEn: 'Design',
    version: 1,
    productCount: 3,
  };
  mount(<CategoryDictionary />, ({ operationName, variables }) => {
    if (operationName !== 'RenameCategoryOnCategoryDictionary') return { adminCategoryDictionary: [category] };
    Object.assign(category, { labelKo: variables['input'].labelKo, version: 2 });
    return { adminRenameCategory: { __typename: 'AdminCategoryDictionaryEntry', id: category.id } };
  });
  const title = '카테고리 이름 수정';
  const open = async () => fireEvent.click(await screen.findByRole('button', { name: '디자인 이름 수정' }));

  await open();
  expect(blocksLeaving()).toBe(false);
  closeWindow(title, method);
  expect(screen.queryByRole('dialog')).toBeNull();

  await open();
  change('한국어 이름', '디자인 도구');
  expect(blocksLeaving()).toBe(true);
  closeWindow(title, method);
  answerDiscard('계속 수정');
  expect(screen.getByLabelText<HTMLInputElement>('한국어 이름').value).toBe('디자인 도구');
  closeWindow(title, method);
  answerDiscard('변경 내용 버리기');
  expect(screen.queryByRole('dialog')).toBeNull();

  await open();
  change('한국어 이름', '디자인 도구');
  fireEvent.submit(screen.getByRole('form', { name: title }));
  await screen.findByText('카테고리 이름을 저장했습니다.');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(blocksLeaving()).toBe(false);
});
