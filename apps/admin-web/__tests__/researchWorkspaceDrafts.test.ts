// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  listWorkspaceDrafts,
  readWorkspaceDraft,
  saveWorkspaceDraft,
  selectOtherDrafts,
} from '../features/products/ProductResearchSection/researchWorkspaceDrafts';
import {
  RESEARCH_WORKSPACE_STORAGE_KEY,
  createInitialWorkspaceState,
} from '../features/products/ProductResearchSection/researchWorkspaceState';

function sessionStore(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: key => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
  };
}

const workspace = (jobId: string | null, name: string) => ({
  ...createInitialWorkspaceState('request-123'),
  jobId,
  prefilledJobId: jobId,
  review: {
    ...createInitialWorkspaceState('unused').review,
    name,
    summary: '원래 요약',
  },
});

beforeEach(() => localStorage.clear());

describe('research workspace draft persistence', () => {
  it('같은 job의 두 편집본과 같은 필드의 서로 다른 값을 별도 키로 보존한다', () => {
    const a = sessionStore();
    const b = sessionStore();
    saveWorkspaceDraft(localStorage, a, 'draft-a', workspace('job-1', 'A 이름'));
    saveWorkspaceDraft(localStorage, b, 'draft-b', workspace('job-1', 'B 이름'));
    expect(
      listWorkspaceDrafts(localStorage, 'job-1')
        .map(draft => draft.workspace.review.name)
        .sort()
    ).toEqual(['A 이름', 'B 이름']);
    expect(readWorkspaceDraft(localStorage, a, 'job-1')?.review.name).toBe('A 이름');
    expect(readWorkspaceDraft(localStorage, b, 'job-1')?.review.name).toBe('B 이름');
    saveWorkspaceDraft(localStorage, a, 'draft-a', workspace('job-1', 'A 두 번째 이름'));
    expect(readWorkspaceDraft(localStorage, b)?.review.name).toBe('B 이름');
  });

  it('job을 바꿔도 각 job의 선택과 마지막 작업을 구분한다', () => {
    const session = sessionStore();
    saveWorkspaceDraft(localStorage, session, 'same-editor', workspace('job-1', '첫 작업'));
    saveWorkspaceDraft(localStorage, session, 'same-editor', workspace('job-2', '다른 작업'));
    expect(readWorkspaceDraft(localStorage, session)?.review.name).toBe('다른 작업');
    expect(readWorkspaceDraft(localStorage, session, 'job-1')?.review.name).toBe('첫 작업');
    expect(listWorkspaceDrafts(localStorage, 'job-2').map(draft => draft.workspace.jobId)).toEqual(['job-2']);
    expect(readWorkspaceDraft(localStorage, session, 'missing-job')).toBeNull();
    saveWorkspaceDraft(localStorage, session, 'same-editor', workspace(null, '요청 전 입력'));
    expect(readWorkspaceDraft(localStorage, session)?.review.name).toBe('요청 전 입력');
    expect(listWorkspaceDrafts(localStorage, null).map(draft => draft.workspace.jobId)).toEqual([null]);
  });

  it('새 작업 공간은 저장된 편집값을 읽되 다른 세션의 재조사 키를 이어받지 않는다', () => {
    const activeSession = sessionStore();
    const otherSession = sessionStore();
    const pendingResearch = {
      kind: 'retry' as const,
      requestId: '3eb21f99-1766-43ba-8c75-6b6b7e0bb557',
      officialUrl: 'https://linear.app/',
      jobId: 'job-1',
    };
    saveWorkspaceDraft(localStorage, activeSession, 'active-draft', {
      ...workspace('job-1', '저장된 입력'),
      pendingResearch,
    });
    expect(readWorkspaceDraft(localStorage, activeSession, 'job-1')?.pendingResearch).toEqual(pendingResearch);
    expect(readWorkspaceDraft(localStorage, otherSession, 'job-1')).toEqual(workspace('job-1', '저장된 입력'));
  });

  it('기존 전역·job별 v1을 읽고 원본은 쓰거나 지우지 않는다', () => {
    const legacy = JSON.stringify(workspace('job-old', '이전 이름'));
    const otherLegacy = JSON.stringify(workspace('job-other', '다른 기존 작업'));
    localStorage.setItem(RESEARCH_WORKSPACE_STORAGE_KEY, legacy);
    localStorage.setItem(`${RESEARCH_WORKSPACE_STORAGE_KEY}:job-other`, otherLegacy);
    const session = sessionStore();
    expect(readWorkspaceDraft(localStorage, session)?.review.name).toBe('이전 이름');
    expect(readWorkspaceDraft(localStorage, session, 'job-other')?.review.name).toBe('다른 기존 작업');
    saveWorkspaceDraft(localStorage, session, 'fork', workspace('job-old', '새 편집본'));
    localStorage.setItem(RESEARCH_WORKSPACE_STORAGE_KEY, JSON.stringify(workspace('job-old', '오래된 탭의 쓰기')));
    expect(readWorkspaceDraft(localStorage, session, 'job-old')?.review.name).toBe('새 편집본');
    expect(localStorage.getItem(`${RESEARCH_WORKSPACE_STORAGE_KEY}:job-other`)).toBe(otherLegacy);
    expect(listWorkspaceDrafts(localStorage, 'job-old')).toHaveLength(1);
  });

  it('새 탭은 저장된 편집본을 찾고 손상·미지원 버전·다른 job에 놓인 값은 복원하지 않는다', () => {
    saveWorkspaceDraft(localStorage, sessionStore(), 'valid', workspace('job-good', '복구할 이름'));
    const validKey = localStorage.key(0)!;
    const valid = JSON.parse(localStorage.getItem(validKey)!);
    localStorage.setItem(`${validKey}-corrupt`, 'not json');
    localStorage.setItem(`${validKey}-future`, JSON.stringify({ ...valid, version: 3 }));
    localStorage.setItem(validKey.replace('job-good', 'job-wrong'), JSON.stringify(valid));
    localStorage.setItem('unrelated', JSON.stringify(valid));
    expect(listWorkspaceDrafts(localStorage)).toHaveLength(1);
    expect(readWorkspaceDraft(localStorage, sessionStore(), 'job-good')?.review.name).toBe('복구할 이름');
    expect(readWorkspaceDraft(localStorage, sessionStore(), 'job-wrong')).toBeNull();
  });

  it('고치지 않은 작업을 다시 열어도 같은 내용의 편집본을 더 저장하지 않는다', () => {
    const session = sessionStore();
    saveWorkspaceDraft(localStorage, session, 'first', workspace('job-1', '조사한 이름'));
    for (let visit = 1; visit <= 10; visit += 1) {
      const reopened = readWorkspaceDraft(localStorage, visit % 2 ? session : sessionStore(), 'job-1')!;
      saveWorkspaceDraft(localStorage, session, `visit-${visit}`, { ...reopened, requestId: `request-${visit}` });
    }
    expect(listWorkspaceDrafts(localStorage, 'job-1').map(draft => draft.id)).toEqual(['first']);

    saveWorkspaceDraft(localStorage, session, 'edited', workspace('job-1', '고친 이름'));
    expect(listWorkspaceDrafts(localStorage, 'job-1')).toHaveLength(2);
    expect(readWorkspaceDraft(localStorage, session, 'job-1')?.review.name).toBe('고친 이름');
  });

  it('이미 있는 편집본과 내용이 같아져도 자기 편집본에 저장한다', () => {
    const a = sessionStore();
    const b = sessionStore();
    saveWorkspaceDraft(localStorage, a, 'draft-a', workspace('job-1', '원래 이름'));
    saveWorkspaceDraft(localStorage, b, 'draft-b', workspace('job-1', 'B 이름'));
    saveWorkspaceDraft(localStorage, b, 'draft-b', workspace('job-1', '원래 이름'));
    saveWorkspaceDraft(localStorage, a, 'draft-a', workspace('job-1', 'A 이름'));
    expect(readWorkspaceDraft(localStorage, b, 'job-1')?.review.name).toBe('원래 이름');
  });

  it('올린 로고 파일은 다시 열 때 URL로 바뀌어도 고친 것으로 보지 않는다', () => {
    const saved = workspace('job-1', '조사한 이름');
    const logoUrl = 'https://res.cloudinary.com/demo/image/upload/v1/logo.png';
    const uploaded = {
      ...saved,
      review: { ...saved.review, logoUrl },
      logoFileName: 'logo.png',
      uploadedLogoUrl: logoUrl,
    };
    const reopened = { ...uploaded, logoFileName: null };
    saveWorkspaceDraft(localStorage, sessionStore(), 'first', uploaded);
    saveWorkspaceDraft(localStorage, sessionStore(), 'reopened', reopened);
    const drafts = listWorkspaceDrafts(localStorage, 'job-1');
    expect(drafts.map(draft => draft.id)).toEqual(['first']);
    expect(selectOtherDrafts(drafts, reopened)).toEqual([]);
    expect(selectOtherDrafts(drafts, { ...saved, logoFileName: 'logo.png' })).toHaveLength(1);
  });

  it('보내지 못한 질문이 있는 작업을 다시 열어도 사본을 늘리지 않고 보낸 기록을 남긴다', () => {
    const session = sessionStore();
    const typed = { ...workspace('job-1', '조사한 이름'), supplementQuestion: '보낼 질문' };
    const sent = { ...typed, supplementSentAfter: ['earlier'] };
    saveWorkspaceDraft(localStorage, session, 'first', typed);
    saveWorkspaceDraft(localStorage, session, 'sent', sent);
    saveWorkspaceDraft(localStorage, session, 'reopened', readWorkspaceDraft(localStorage, session, 'job-1')!);
    expect(listWorkspaceDrafts(localStorage, 'job-1')).toHaveLength(2);
    expect(readWorkspaceDraft(localStorage, session, 'job-1')?.supplementSentAfter).toEqual(['earlier']);
  });

  it('https://만 붙인 주소도 저장하고, 그 차이만 있는 편집본은 목록에 보이지 않는다', () => {
    const session = sessionStore();
    const saved = workspace('job-1', '조사한 이름');
    const withUrl = (officialUrl: string) => ({ ...saved, review: { ...saved.review, officialUrl } });
    saveWorkspaceDraft(localStorage, session, 'first', withUrl('other.com/ko'));
    saveWorkspaceDraft(localStorage, session, 'reopened', withUrl('other.com/ko'));
    saveWorkspaceDraft(localStorage, session, 'reopened', withUrl('https://other.com/ko'));

    expect(readWorkspaceDraft(localStorage, session, 'job-1')?.review.officialUrl).toBe('https://other.com/ko');
    const drafts = listWorkspaceDrafts(localStorage, 'job-1');
    expect(selectOtherDrafts(drafts, withUrl('https://other.com/ko'))).toEqual([]);
    expect(selectOtherDrafts(drafts, withUrl('https://other.com/en'))).toHaveLength(1);
  });

  it('다른 탭의 편집본을 고치지 않고 연 탭은 그 탭이 나중에 보낸 재조사 키를 이어받지 않는다', () => {
    const owner = sessionStore();
    const reader = sessionStore();
    const saved = workspace('job-1', '조사한 이름');
    saveWorkspaceDraft(localStorage, owner, 'owner', saved);
    saveWorkspaceDraft(localStorage, reader, 'reader', saved);
    const pendingResearch = {
      kind: 'retry' as const,
      requestId: '3eb21f99-1766-43ba-8c75-6b6b7e0bb557',
      officialUrl: 'https://linear.app/',
      jobId: 'job-1',
    };
    saveWorkspaceDraft(localStorage, owner, 'owner', { ...saved, pendingResearch });
    expect(readWorkspaceDraft(localStorage, reader, 'job-1')).toEqual(saved);
    expect(readWorkspaceDraft(localStorage, reader)).toEqual(saved);
    expect(readWorkspaceDraft(localStorage, owner, 'job-1')?.pendingResearch).toEqual(pendingResearch);
  });
});
