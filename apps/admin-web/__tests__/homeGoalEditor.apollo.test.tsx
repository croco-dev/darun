// @vitest-environment jsdom
import { ApolloLink, Observable } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import {
  AdminHomeGoalResourcesDocument,
  RemoveHomeGoalResourceDocument,
  SaveHomeGoalResourceDocument,
  type AdminHomeGoalResourcesQuery,
  type HomeDiscoveryGoal,
} from '@darun/provider-graphql';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import AdminHomeGoalsPage from '../app/home-goals/page';
import { answerDiscard, blocksLeaving } from './fixtures/discardPrompt';

afterEach(cleanup);

type Resource = AdminHomeGoalResourcesQuery['adminHomeGoalResources'][number] & {
  __typename: 'AdminHomeGoalResource';
};

const wiki: Resource = {
  __typename: 'AdminHomeGoalResource',
  kind: 'SERVICE',
  reference: 'service-1',
  slug: 'notion',
  reasonKo: '팀 문서를 모아 봐요.',
  reasonEn: 'Collect team documents in one place.',
};
const magazine: Resource = {
  __typename: 'AdminHomeGoalResource',
  kind: 'MAGAZINE',
  reference: 'magazine-1',
  slug: 'wiki-handbook',
  reasonKo: '팀 위키를 운영하는 방법을 알아봐요.',
  reasonEn: 'Learn how to maintain a team wiki.',
};

function list(goal: HomeDiscoveryGoal, ...resources: Resource[]) {
  return {
    request: { query: AdminHomeGoalResourcesDocument, variables: { goal } },
    result: { data: { adminHomeGoalResources: resources } },
    delay: 0,
  };
}

function input(label: string) {
  return screen.getByRole<HTMLInputElement>('textbox', { name: label });
}

function change(label: string, value: string) {
  fireEvent.change(input(label), { target: { value } });
}

function selectGoal(goal: HomeDiscoveryGoal) {
  fireEvent.change(screen.getByRole('combobox', { name: '목적' }), { target: { value: goal } });
}

it('공개되지 않은 자료의 저장 오류와 입력을 유지하고, 다시 저장한 뒤에는 선택한 자료만 변경하거나 제거한다', async () => {
  const reasonKo = '팀 위키에서 문서 작성 규칙부터 정해요.';
  const reasonEn = 'Start by setting writing guidelines for the team wiki.';
  const updated = { ...magazine, reasonKo, reasonEn };
  const rejection = '공개된 화면 자료집만 등록할 수 있습니다.';
  const changeVariables = { goal: 'TEAM_WIKI', reasonKo, reasonEn } as const;
  render(
    <MockedProvider
      mocks={[
        list('TEAM_WIKI', wiki, magazine),
        {
          request: {
            query: SaveHomeGoalResourceDocument,
            variables: { input: { ...changeVariables, kind: 'VISUAL_GUIDE', slug: 'private-guide' } },
          },
          result: { errors: [{ message: rejection }] },
          delay: 0,
        },
        {
          request: {
            query: SaveHomeGoalResourceDocument,
            variables: {
              input: { ...changeVariables, kind: 'MAGAZINE', slug: 'wiki-handbook', reference: 'magazine-1' },
            },
          },
          result: { data: { saveHomeGoalResource: updated } },
          delay: 0,
        },
        list('TEAM_WIKI', wiki, updated),
        {
          request: {
            query: RemoveHomeGoalResourceDocument,
            variables: { goal: 'TEAM_WIKI', kind: 'MAGAZINE', reference: 'magazine-1' },
          },
          result: { data: { removeHomeGoalResource: true } },
          delay: 0,
        },
        list('TEAM_WIKI', wiki),
      ]}
    >
      <AdminHomeGoalsPage />
    </MockedProvider>
  );

  fireEvent.click(await screen.findByRole('button', { name: '매거진 wiki-handbook 수정' }));
  expect(document.activeElement).toBe(input('한국어 추천 이유'));
  expect(input('한국어 추천 이유').value).toBe(magazine.reasonKo);
  expect(input('영어 추천 이유').value).toBe(magazine.reasonEn);
  const kind = screen.getByRole<HTMLSelectElement>('combobox', { name: '자료 유형' });
  expect(kind.value).toBe('MAGAZINE');
  fireEvent.change(kind, { target: { value: 'VISUAL_GUIDE' } });
  change('공개 주소', 'private-guide');
  change('한국어 추천 이유', reasonKo);
  change('영어 추천 이유', reasonEn);
  expect(screen.getByRole('heading', { name: '자료 추가' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '추가' }));

  expect((await screen.findByRole('alert')).textContent).toBe(rejection);
  expect(kind.value).toBe('VISUAL_GUIDE');
  expect(input('공개 주소').value).toBe('private-guide');
  expect(input('한국어 추천 이유').value).toBe(reasonKo);
  expect(input('영어 추천 이유').value).toBe(reasonEn);
  expect(screen.getByText(magazine.reasonEn)).toBeTruthy();

  fireEvent.change(kind, { target: { value: 'MAGAZINE' } });
  change('공개 주소', 'wiki-handbook');
  expect(screen.getByRole('heading', { name: '자료 수정' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText(reasonEn);
  expect(screen.getByText(reasonKo)).toBeTruthy();
  expect(screen.queryByText(magazine.reasonEn)).toBeNull();
  expect(screen.getByText(wiki.reasonEn)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '매거진 wiki-handbook 제거' }));
  await screen.findByText('목록에서 자료를 제거했습니다.');
  await screen.findByText(wiki.reasonEn);
  expect(screen.queryByRole('button', { name: '매거진 wiki-handbook 수정' })).toBeNull();
});

it('다른 관리자가 홈에서 뺀 자료면 고친 문구를 남기고, 추가를 눌렀을 때만 다시 올린다', async () => {
  const variables = {
    goal: 'TEAM_WIKI',
    kind: 'MAGAZINE',
    slug: magazine.slug,
    reasonKo: '고친 추천 이유',
    reasonEn: 'Updated reason',
  } as const;
  const { goal: _goal, ...edits } = variables;
  const restored = { ...magazine, ...edits };
  render(
    <MockedProvider
      mocks={[
        list('TEAM_WIKI', wiki, magazine),
        {
          request: {
            query: SaveHomeGoalResourceDocument,
            variables: { input: { ...variables, reference: magazine.reference } },
          },
          result: { errors: [{ message: '홈에서 뺀 자료입니다.', extensions: { code: 'CONFLICT' } }] },
          delay: 0,
        },
        list('TEAM_WIKI', wiki),
        {
          request: { query: SaveHomeGoalResourceDocument, variables: { input: variables } },
          result: { data: { saveHomeGoalResource: restored } },
          delay: 0,
        },
        list('TEAM_WIKI', wiki, restored),
      ]}
    >
      <AdminHomeGoalsPage />
    </MockedProvider>
  );
  fireEvent.click(await screen.findByRole('button', { name: '매거진 wiki-handbook 수정' }));
  change('한국어 추천 이유', variables.reasonKo);
  change('영어 추천 이유', variables.reasonEn);
  fireEvent.click(screen.getByRole('button', { name: '저장' }));

  expect((await screen.findByRole('alert')).textContent).toContain('추가를 눌러');
  await screen.findByRole('button', { name: '서비스 notion 수정' });
  expect(screen.queryByRole('button', { name: '매거진 wiki-handbook 수정' })).toBeNull();
  expect(input('공개 주소').value).toBe(magazine.slug);
  expect(input('한국어 추천 이유').value).toBe(variables.reasonKo);
  expect(input('영어 추천 이유').value).toBe(variables.reasonEn);
  expect(blocksLeaving()).toBe(true);

  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: '추가' }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '추가' }));
  await screen.findByRole('button', { name: '매거진 wiki-handbook 수정' });
  expect(blocksLeaving()).toBe(false);
});

it('목적을 바꾸면 이전 목록과 초안을 섞지 않고, 늦게 온 응답이 있어도 선택한 목적의 목록만 다시 불러온다', async () => {
  let deliverPlanning: (() => void) | undefined;
  const planningLink = new ApolloLink((operation, forward) => {
    if (operation.variables['goal'] !== 'PROJECT_PLANNING') return forward(operation);
    return new Observable(observer => {
      deliverPlanning = () => {
        observer.next({
          data: {
            adminHomeGoalResources: [
              {
                __typename: 'AdminHomeGoalResource',
                kind: 'VISUAL_GUIDE',
                reference: 'guide-1',
                slug: 'plan-a-project',
                reasonKo: '계획을 화면으로 따라가요.',
                reasonEn: 'Walk through the project plan.',
              },
            ],
          },
        });
        observer.complete();
      };
    });
  });
  const responses = new MockLink([
    list('TEAM_WIKI', wiki),
    {
      request: { query: AdminHomeGoalResourcesDocument, variables: { goal: 'CUSTOMER_SUPPORT' } },
      error: new Error('연결 실패'),
      delay: 0,
    },
    list('CUSTOMER_SUPPORT'),
    list('TEAM_WIKI', wiki),
  ]);
  render(
    <MockedProvider link={planningLink.concat(responses)}>
      <AdminHomeGoalsPage />
    </MockedProvider>
  );
  await screen.findByRole('button', { name: '서비스 notion 제거' });
  change('한국어 추천 이유', '팀 위키 초안');

  selectGoal('PROJECT_PLANNING');
  expect(screen.getByText('자료 목록을 불러오는 중')).toBeTruthy();
  expect(input('한국어 추천 이유').value).toBe('');
  expect(screen.queryByRole('button', { name: '서비스 notion 제거' })).toBeNull();
  await waitFor(() => expect(deliverPlanning).toBeDefined());

  selectGoal('CUSTOMER_SUPPORT');
  fireEvent.click(await screen.findByRole('button', { name: '다시 불러오기' }));
  await screen.findByText('이 목적에 등록된 자료가 없습니다.');
  await act(async () => deliverPlanning?.());
  expect(screen.getByRole('heading', { name: '고객 지원 정리하기: 등록된 자료' })).toBeTruthy();
  expect(screen.getByText('이 목적에 등록된 자료가 없습니다.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '화면 자료집 plan-a-project 제거' })).toBeNull();

  selectGoal('TEAM_WIKI');
  await screen.findByRole('button', { name: '서비스 notion 제거' });
  expect(input('한국어 추천 이유').value).toBe('팀 위키 초안');
});

it('작성하던 자료가 있을 때만 다른 자료를 열거나 화면을 떠나기 전에 묻는다', async () => {
  const saved = { ...magazine, reasonKo: '고친 추천 이유' };
  const prompt = '저장하지 않고 다른 자료를 열까요?';
  render(
    <MockedProvider
      mocks={[
        list('TEAM_WIKI', wiki, magazine),
        {
          request: {
            query: SaveHomeGoalResourceDocument,
            variables: {
              input: {
                goal: 'TEAM_WIKI',
                kind: 'MAGAZINE',
                slug: magazine.slug,
                reasonKo: saved.reasonKo,
                reasonEn: magazine.reasonEn,
                reference: magazine.reference,
              },
            },
          },
          result: { data: { saveHomeGoalResource: saved } },
          delay: 0,
        },
        list('TEAM_WIKI', wiki, saved),
        list('PROJECT_PLANNING'),
      ]}
    >
      <>
        <a href="/products">서비스 관리</a>
        <AdminHomeGoalsPage />
      </>
    </MockedProvider>
  );
  const edit = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

  await edit('서비스 notion 수정');
  await edit('매거진 wiki-handbook 수정');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(blocksLeaving()).toBe(false);

  change('한국어 추천 이유', saved.reasonKo);
  await edit('서비스 notion 수정');
  answerDiscard('계속 수정', prompt);
  expect(input('공개 주소').value).toBe(magazine.slug);
  expect(input('한국어 추천 이유').value).toBe(saved.reasonKo);
  fireEvent.click(screen.getByRole('link', { name: '서비스 관리' }));
  answerDiscard('계속 수정', '저장하지 않고 나갈까요?');

  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('자료를 저장했습니다.');
  await screen.findByText(saved.reasonKo);
  expect(blocksLeaving()).toBe(false);
  await edit('서비스 notion 수정');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(input('공개 주소').value).toBe(wiki.slug);

  change('한국어 추천 이유', '버릴 추천 이유');
  await edit('매거진 wiki-handbook 수정');
  answerDiscard('변경 내용 버리기', prompt);
  expect(input('한국어 추천 이유').value).toBe(saved.reasonKo);
  expect(document.activeElement).toBe(input('한국어 추천 이유'));

  change('한국어 추천 이유', '남겨 둔 초안');
  selectGoal('PROJECT_PLANNING');
  await screen.findByText('이 목적에 등록된 자료가 없습니다.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(blocksLeaving()).toBe(true);
});
