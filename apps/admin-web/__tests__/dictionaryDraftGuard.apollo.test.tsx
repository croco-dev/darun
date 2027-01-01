// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
          const reply = answer(operation);
          observer.next(
            reply instanceof Error
              ? { errors: [{ message: reply.message, extensions: { code: reply.message } }] }
              : { data: structuredClone(reply) }
          );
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

it('저장하지 않은 표현이 있으면 이전 표현으로 되돌리기 전에 묻고, 계속 수정하면 입력을 남긴다', async () => {
  const group = {
    __typename: 'AdminSearchSynonymGroup',
    id: 'group-1',
    version: 2,
    terms: ['노션', 'Notion'],
    previousTerms: ['노션', '놋션'] as string[] | null,
  };
  const dictionary = { __typename: 'AdminSearchSynonymDictionary', revision: 2, groups: [group] };
  const restores: unknown[] = [];
  mount(<SearchSynonymDictionary />, ({ operationName, variables }) => {
    if (operationName !== 'RestoreAdminSearchSynonymGroup') return { adminSearchSynonymDictionary: dictionary };
    restores.push(variables);
    Object.assign(group, { terms: group.previousTerms, previousTerms: group.terms, version: group.version + 1 });
    return { restoreAdminSearchSynonymGroup: dictionary };
  });
  const prompt = '저장하지 않고 되돌릴까요?';
  const terms = () => screen.getByLabelText<HTMLTextAreaElement>('동의어').value;
  const restore = () => fireEvent.click(screen.getByRole('button', { name: '이전 표현으로 되돌리기' }));

  fireEvent.click(await screen.findByRole('button', { name: '노션 · Notion' }));
  change('동의어', '노션\nNotion\n노숀');
  restore();
  answerDiscard('계속 수정', prompt);
  expect(terms()).toBe('노션\nNotion\n노숀');
  expect(restores).toEqual([]);

  fireEvent.click(screen.getByRole('link', { name: '서비스 관리' }));
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  answerDiscard('계속 수정', '저장하지 않고 나갈까요?');

  restore();
  answerDiscard('변경 내용 버리기', prompt);
  await waitFor(() => expect(terms()).toBe('노션\n놋션'));
  expect(restores).toEqual([{ id: 'group-1', expectedVersion: 2 }]);

  restore();
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(terms()).toBe('노션\nNotion'));
});

it('다른 곳에서 삭제한 그룹을 되돌려 입력을 이어 쓸 때는 버릴지 묻지 않는다', async () => {
  const group = {
    __typename: 'AdminSearchSynonymGroup',
    id: 'group-1',
    version: 1,
    terms: ['노션', 'Notion'],
    previousTerms: null as string[] | null,
  };
  const dictionary = { __typename: 'AdminSearchSynonymDictionary', revision: 1, groups: [group] };
  mount(<SearchSynonymDictionary />, ({ operationName }) => {
    if (operationName === 'SaveAdminSearchSynonymGroup') {
      Object.assign(group, { terms: [], previousTerms: ['노션', 'Notion'], version: 2 });
      return new Error('CONFLICT');
    }
    if (operationName !== 'RestoreAdminSearchSynonymGroup') return { adminSearchSynonymDictionary: dictionary };
    Object.assign(group, { terms: ['노션', 'Notion'], previousTerms: [], version: 3 });
    return { restoreAdminSearchSynonymGroup: dictionary };
  });

  fireEvent.click(await screen.findByRole('button', { name: '노션 · Notion' }));
  change('동의어', '노션\nNotion\n노숀');
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  fireEvent.click(await screen.findByRole('button', { name: '최신 사전 불러오기' }));
  fireEvent.click(await screen.findByRole('button', { name: '이전 표현으로 되돌리기' }));

  expect(screen.queryByRole('dialog')).toBeNull();
  await screen.findByText('이전 표현을 새 버전으로 저장했습니다.');
  expect(screen.getByLabelText<HTMLTextAreaElement>('동의어').value).toBe('노션\nNotion\n노숀');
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

it('카테고리 이름이 충돌하면 고치지 않은 언어는 최신 값으로 채우고, 같은 언어는 고른 뒤에만 저장한다', async () => {
  const category = {
    __typename: 'AdminCategoryDictionaryEntry',
    id: 'category-1',
    slug: 'design',
    labelKo: '디자인',
    labelEn: 'Design',
    version: 1,
    productCount: 3,
  };
  const saves: unknown[] = [];
  mount(<CategoryDictionary />, ({ operationName, variables }) => {
    if (operationName !== 'RenameCategoryOnCategoryDictionary') return { adminCategoryDictionary: [category] };
    const { labelKo, labelEn, expectedVersion } = variables['input'];
    saves.push({ labelKo, labelEn, expectedVersion });
    if (expectedVersion !== category.version) {
      return new Error('product/category-version-conflict');
    }
    Object.assign(category, { labelKo, labelEn, version: category.version + 1 });
    return { adminRenameCategory: { __typename: 'AdminCategoryDictionaryEntry', id: category.id } };
  });
  const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
  const save = () => screen.getByRole<HTMLButtonElement>('button', { name: '저장' });
  const submit = () => fireEvent.submit(screen.getByRole('form', { name: '카테고리 이름 수정' }));
  const refresh = async () => fireEvent.click(await screen.findByRole('button', { name: '최신 이름 확인' }));

  fireEvent.click(await screen.findByRole('button', { name: '디자인 이름 수정' }));
  change('한국어 이름', '디자인 도구');
  Object.assign(category, { labelEn: 'Design apps', version: 2 });
  submit();
  await refresh();
  await waitFor(() => expect(value('영어 이름')).toBe('Design apps'));
  expect(value('한국어 이름')).toBe('디자인 도구');
  expect(save().disabled).toBe(false);

  Object.assign(category, { labelKo: '디자인·편집', labelEn: 'Design and editing', version: 3 });
  submit();
  await refresh();
  const choice = await screen.findByRole('group', { name: '한국어 이름 충돌' });
  expect(choice.textContent).toContain('디자인·편집');
  expect(choice.textContent).toContain('디자인 도구');
  expect(value('영어 이름')).toBe('Design and editing');
  expect(screen.queryByRole('group', { name: '영어 이름 충돌' })).toBeNull();
  expect(save().disabled).toBe(true);
  submit();
  expect(saves).toHaveLength(2);

  fireEvent.click(within(choice).getByRole('button', { name: '최신 값 사용' }));
  expect(value('한국어 이름')).toBe('디자인·편집');
  change('한국어 이름', '디자인 편집 도구');
  Object.assign(category, { labelKo: '편집', version: 4 });
  submit();
  await refresh();
  fireEvent.click(
    within(await screen.findByRole('group', { name: '한국어 이름 충돌' })).getByRole('button', {
      name: '내 입력 유지',
    })
  );
  submit();
  await screen.findByText('카테고리 이름을 저장했습니다.');
  expect(saves).toEqual([
    { labelKo: '디자인 도구', labelEn: 'Design', expectedVersion: 1 },
    { labelKo: '디자인 도구', labelEn: 'Design apps', expectedVersion: 2 },
    { labelKo: '디자인 편집 도구', labelEn: 'Design and editing', expectedVersion: 3 },
    { labelKo: '디자인 편집 도구', labelEn: 'Design and editing', expectedVersion: 4 },
  ]);
});
