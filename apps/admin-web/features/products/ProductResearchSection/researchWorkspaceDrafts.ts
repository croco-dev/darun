import { normalizeReviewedResearchUrl } from '@darun/products-domain/research';
import {
  RESEARCH_WORKSPACE_STORAGE_KEY,
  parseWorkspaceState,
  type ResearchWorkspacePersistedState,
} from './researchWorkspaceState';

const DRAFT_PREFIX = 'darun:admin:product-research-drafts:v2:';
const ACTIVE_PREFIX = `${DRAFT_PREFIX}active:`;
const SHARED_PREFIX = `${DRAFT_PREFIX}shared:`;
const LAST_ACTIVE_KEY = `${DRAFT_PREFIX}last-active`;

export interface ResearchWorkspaceDraft {
  version: 2;
  id: string;
  updatedAt: string;
  workspace: ResearchWorkspacePersistedState;
}

function scope(jobId: string | null): string {
  return jobId === null ? 'new' : `job:${encodeURIComponent(jobId)}`;
}

function draftKey(jobId: string | null, id: string): string {
  return `${DRAFT_PREFIX}${scope(jobId)}:${id}`;
}

export function listWorkspaceDrafts(storage: Storage, jobId?: string | null): ResearchWorkspaceDraft[] {
  const drafts: ResearchWorkspaceDraft[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(DRAFT_PREFIX)) continue;
    try {
      const value = JSON.parse(storage.getItem(key) ?? 'null') as Partial<ResearchWorkspaceDraft> | null;
      if (
        value?.version !== 2 ||
        typeof value.id !== 'string' ||
        !value.id ||
        typeof value.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(value.updatedAt))
      ) {
        continue;
      }
      const workspace = parseWorkspaceState(JSON.stringify(value.workspace));
      if (!workspace || key !== draftKey(workspace.jobId, value.id)) continue;
      if (jobId !== undefined && workspace.jobId !== jobId) continue;
      drafts.push({
        version: 2,
        id: value.id,
        updatedAt: value.updatedAt,
        workspace,
      });
    } catch {
      // 다른 저장값이나 손상된 편집본을 현재 입력으로 복원하지 않는다.
    }
  }
  return drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}

export type ResearchWorkspaceContent = Pick<
  ResearchWorkspacePersistedState,
  'jobId' | 'officialUrl' | 'review' | 'logoFileName' | 'uploadedLogoUrl' | 'supplementQuestion'
>;

// 올린 로고는 다시 열면 파일 이름 대신 URL로 복원되므로 그 차이는 편집으로 보지 않는다.
function contentKey(content: ResearchWorkspaceContent): string {
  const { jobId, officialUrl, review, logoFileName, uploadedLogoUrl, supplementQuestion } = content;
  const pendingLogo = review.logoUrl.trim() ? null : logoFileName;
  return JSON.stringify([jobId, officialUrl, review, pendingLogo, uploadedLogoUrl, supplementQuestion]);
}

function listedContentKey(content: ResearchWorkspaceContent): string {
  const { review } = content;
  return contentKey({ ...content, review: { ...review, officialUrl: withScheme(review.officialUrl) } });
}

function withScheme(url: string): string {
  const trimmed = url.trim();
  if (!trimmed || /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)) return url;
  return normalizeReviewedResearchUrl(`https://${trimmed}`) ?? url;
}

// 결과가 채워지기 전에 저장된 초안은 복원해도 조사 제안이 그대로 다시 채워진다.
function isAwaitingResult(content: ResearchWorkspaceContent): boolean {
  const { jobId, review, logoFileName, uploadedLogoUrl, supplementQuestion } = content;
  const { officialUrl: _researchedUrl, ...reviewed } = review;
  return (
    jobId !== null &&
    !logoFileName &&
    !uploadedLogoUrl &&
    !supplementQuestion &&
    Object.values(reviewed).every(value => value.length === 0)
  );
}

export function selectOtherDrafts(
  drafts: readonly ResearchWorkspaceDraft[],
  current: ResearchWorkspaceContent
): ResearchWorkspaceDraft[] {
  const shown = new Set([listedContentKey(current)]);
  return drafts.filter(({ workspace }) => {
    const key = listedContentKey(workspace);
    if (shown.has(key) || isAwaitingResult(workspace)) return false;
    shown.add(key);
    return true;
  });
}

export function readWorkspaceDraft(
  storage: Storage,
  session: Storage,
  targetJobId?: string | null
): ResearchWorkspacePersistedState | null {
  const drafts = listWorkspaceDrafts(storage, targetJobId ?? undefined);
  const activeKey = targetJobId ? `${ACTIVE_PREFIX}${scope(targetJobId)}` : LAST_ACTIVE_KEY;
  const activeId = session.getItem(activeKey);
  const active = drafts.find(draft =>
    targetJobId ? draft.id === activeId : draftKey(draft.workspace.jobId, draft.id) === activeId
  );
  const shared = active && session.getItem(`${SHARED_PREFIX}${scope(active.workspace.jobId)}`) === active.id;
  if (active && !shared) return active.workspace;

  // v1은 읽기만 한다. 이전 탭이 같은 키를 계속 써도 새 편집본은 영향을 받지 않는다.
  const latest = parseWorkspaceState(storage.getItem(RESEARCH_WORKSPACE_STORAGE_KEY));
  const legacy =
    !targetJobId || latest?.jobId === targetJobId
      ? latest
      : parseWorkspaceState(storage.getItem(`${RESEARCH_WORKSPACE_STORAGE_KEY}:${targetJobId}`));
  const fallback = (active ?? drafts[0])?.workspace ?? legacy;
  if (!fallback) return null;
  // 편집값은 다른 탭에서도 복원할 수 있지만 재전송 키는 현재 세션의 활성 편집본에서만 복원한다.
  const workspace = { ...fallback };
  delete workspace.pendingResearch;
  return workspace;
}

export function saveWorkspaceDraft(
  storage: Storage,
  session: Storage,
  id: string,
  workspace: ResearchWorkspacePersistedState
): void {
  const key = draftKey(workspace.jobId, id);
  const same =
    storage.getItem(key) === null && !workspace.pendingResearch ? findSameDraft(storage, workspace) : undefined;
  if (same) {
    session.setItem(`${SHARED_PREFIX}${scope(workspace.jobId)}`, same.id);
  } else {
    const draft: ResearchWorkspaceDraft = { version: 2, id, updatedAt: new Date().toISOString(), workspace };
    storage.setItem(key, JSON.stringify(draft));
  }
  const activeId = same?.id ?? id;
  session.setItem(`${ACTIVE_PREFIX}${scope(workspace.jobId)}`, activeId);
  session.setItem(LAST_ACTIVE_KEY, draftKey(workspace.jobId, activeId));
}

// 같은 내용의 편집본을 가리키기만 한 화면은, 그 편집본을 다른 탭이 고치면 보여 주던 내용이 저장소에 남지 않는다.
export function hasUnsavedSharedDraft(storage: Storage, id: string, content: ResearchWorkspaceContent): boolean {
  return storage.getItem(draftKey(content.jobId, id)) === null && !isAwaitingResult(content);
}

function findSameDraft(storage: Storage, workspace: ResearchWorkspacePersistedState) {
  const key = contentKey(workspace);
  return listWorkspaceDrafts(storage, workspace.jobId).find(
    draft =>
      draft.workspace.materializedSlug === workspace.materializedSlug &&
      draft.workspace.supplementSentAfter?.join() === workspace.supplementSentAfter?.join() &&
      contentKey(draft.workspace) === key
  );
}

export function clearWorkspacePendingResearch(storage: Storage, id: string, jobId: string | null, requestId: string) {
  const key = draftKey(jobId, id);
  const raw = storage.getItem(key);
  if (!raw) return;
  const draft = JSON.parse(raw) as ResearchWorkspaceDraft;
  if (draft.workspace.pendingResearch?.requestId !== requestId) return;
  delete draft.workspace.pendingResearch;
  storage.setItem(key, JSON.stringify(draft));
}

export function clearSentSupplementQuestion(storage: Storage, jobId: string, question: string) {
  for (const draft of listWorkspaceDrafts(storage, jobId)) {
    if (draft.workspace.supplementQuestion?.trim() !== question) continue;
    const { supplementQuestion: _question, supplementSentAfter: _sentAfter, ...workspace } = draft.workspace;
    storage.setItem(draftKey(jobId, draft.id), JSON.stringify({ ...draft, workspace }));
  }
}
