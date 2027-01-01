// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MagazineEditSection } from '../features/magazines/MagazineEditSection/MagazineEditSection';
import { answerDiscard, blocksLeaving } from './fixtures/discardPrompt';
import { installPreviewDialog, openDraftPreview } from './fixtures/draftPreview';

function confirmPublish() {
  fireEvent.click(screen.getByRole('button', { name: '발행' }));
  const dialog = screen.getByRole('dialog', { name: /매거진을 발행할까요/ });
  fireEvent.click(within(dialog).getByRole('button', { name: '매거진 발행' }));
}

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('@darun/utils-image-upload', () => ({
  useImageUpload: () => ({ upload }),
}));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('@darun/ui-admin', async original => ({
  ...(await original<Record<string, unknown>>()),
  Editor: ({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) => (
    <textarea aria-label="본문" value={value} onChange={e => onChange(e.target.value)} disabled={disabled} />
  ),
}));
interface Request {
  name: string;
  variables: Record<string, unknown>;
  timeout: unknown;
  resolve: (data: Record<string, unknown>) => void;
  fail: () => void;
  conflict: () => void;
  reject: (message: string) => void;
}
const clients: ApolloClient[] = [];
const scrolledIntoView: Element[] = [];
beforeEach(() => {
  scrolledIntoView.length = 0;
  // jsdom does not implement scrollIntoView.
  Element.prototype.scrollIntoView = function () {
    scrolledIntoView.push(this);
  };
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  upload.mockReset();
});
const draft = {
  __typename: 'Magazine',
  citations: [],
  prerequisites: [],
  seriesSettings: { name: null, position: null },
  adminProductReferences: [],
  id: 'draft-a',
  revision: 0,
  slug: 'draft-a',
  title: '기존 제목',
  summary: '기존 요약',
  content: '<p>기존 본문</p>',
  usageRecord: null,
  backgroundImageUrl: 'https://fixture.invalid/original.png',
  publishedAt: null,
};
function setup() {
  const requests: Request[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          requests.push({
            name: operation.operationName ?? '',
            variables: operation.variables,
            timeout: operation.getContext()['timeout'],
            resolve(data) {
              observer.next({ data });
              observer.complete();
            },
            conflict() {
              observer.next({
                errors: [
                  {
                    message: 'changed',
                    extensions: { code: 'magazine/revision-conflict' },
                  },
                ],
              });
              observer.complete();
            },
            reject(message) {
              observer.next({ errors: [{ message, extensions: { code: 'magazine/invalid-args' } }] });
              observer.complete();
            },
            fail() {
              observer.error(new Error('synthetic failure'));
            },
          });
        })
    ),
  });
  clients.push(client);
  const view = render(
    <ApolloProvider client={client}>
      <MagazineEditSection slug="draft-a" />
    </ApolloProvider>
  );
  return {
    ...view,
    client,
    requests,
    async take(name: string) {
      await waitFor(() => expect(requests.some(r => r.name === name)).toBe(true));
      return requests.splice(
        requests.findIndex(r => r.name === name),
        1
      )[0]!;
    },
  };
}
const flush = async (fn: () => void) => {
  await act(async () => {
    fn();
  });
};

describe('magazine draft editor with real Apollo operations', () => {
  const usageRecord = {
    work: '외부 게스트 10명과 협업',
    plan: 'Pro',
    environment: '웹',
    scope: '문서 공유만 확인',
  };
  const original = '모든 소규모 팀에 적합하다.';
  const proposed = '웹 Pro에서 게스트와 문서를 공유하는 팀이 고려할 만하다.';
  const link = '<a href="https://fixture.invalid"><strong>도움말</strong></a>';
  const mention = `<a href="#darun-product-${'a'.repeat(64)}">제품 이름</a>`;
  const savedContent = `<h2>권장 대상</h2><p>${original}</p><p>${link}</p><p>${mention}</p>`;
  const suggestion = {
    start: '<h2>권장 대상</h2><p>'.length,
    sourceHtml: original,
    replacementHtml: proposed,
    original,
    proposed,
    rationale: '웹 Pro에서 문서 공유만 확인했으므로 모든 팀에 일반화할 수 없습니다.',
  };

  it('실사용 필드를 온전히 저장하고 모두 지우면 일반 기사로 되돌린다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const fields = [
      ['확인한 작업', usageRecord.work],
      ['플랜', usageRecord.plan],
      ['환경', usageRecord.environment],
      ['확인 범위', usageRecord.scope],
    ] as const;
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.change(screen.getByLabelText('플랜'), { target: { value: usageRecord.plan } });
    fireEvent.click(save);
    expect(screen.getByRole('alert').textContent).toContain('확인한 작업');
    for (const [label, value] of fields) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(save);
    const edit = await fixture.take('EditMagazineOnAdminEditor');
    expect(edit.variables.input).toEqual({ expectedRevision: 0, usageRecord });
    await flush(() => edit.resolve({ editMagazine: { magazine: { ...draft, revision: 1, usageRecord } } }));
    for (const [label] of fields) fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
    fireEvent.click(save);
    expect((await fixture.take('EditMagazineOnAdminEditor')).variables.input).toEqual({
      expectedRevision: 1,
      usageRecord: null,
    });
  });

  it('한 제안만 채택하면 연결 링크와 나머지 문단을 보존하고 저장하지 않는다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, content: savedContent, usageRecord } }));
    fireEvent.click(screen.getByRole('button', { name: '저장본 AI 검토' }));
    const request = await fixture.take('ReviewMagazineOnAdminEditor');
    expect(request.variables).toEqual({ id: draft.id, expectedRevision: draft.revision });
    expect(request.timeout).toBe(25_000);
    await flush(() =>
      request.resolve({
        reviewMagazine: {
          stale: false,
          suggestions: [
            suggestion,
            {
              start: savedContent.indexOf('<a '),
              sourceHtml: link,
              replacementHtml: '<a href="https://fixture.invalid"><strong>공식 도움말</strong></a>',
              original: '도움말',
              proposed: '공식 도움말',
              rationale: '문장을 명확하게 다듬습니다.',
            },
          ],
        },
      })
    );
    fireEvent.click(screen.getAllByRole('button', { name: '이 문단에 반영' })[1]!);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' }).value).toBe(
      savedContent.replace('>도움말<', '>공식 도움말<')
    );
    expect(screen.getByRole('button', { name: '저장' })).toHaveProperty('disabled', false);
    expect(fixture.requests).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: '이 문단에 반영' }));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' }).value).toBe(
      savedContent.replace(original, proposed).replace('>도움말<', '>공식 도움말<')
    );
  });

  it.each(['본문', '플랜'])('%s을 고치고 저장하지 않으면 검토를 요청하지 않고 먼저 저장하라고 알린다', async label => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, content: original, usageRecord } }));
    fireEvent.change(screen.getByLabelText('글 제목'), { target: { value: '새 제목' } });
    const review = () => screen.getByRole<HTMLButtonElement>('button', { name: '저장본 AI 검토' });
    expect(review().disabled).toBe(false);

    const field = screen.getByRole<HTMLInputElement>('textbox', { name: label });
    const saved = field.value;
    fireEvent.change(field, { target: { value: '편집자가 바꾼 내용' } });
    fireEvent.click(review());
    await flush(() => {});
    expect(fixture.requests).toEqual([]);
    expect(screen.getByText(/저장한 뒤 검토를 요청/)).toBeTruthy();

    fireEvent.change(field, { target: { value: saved } });
    expect(screen.queryByText(/저장한 뒤 검토를 요청/)).toBeNull();
    expect(review().disabled).toBe(false);
  });

  it('고친 본문을 저장하면 바로 검토를 요청하고 받은 제안을 반영한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), { target: { value: savedContent } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    await flush(() => save.resolve({ editMagazine: { magazine: { ...draft, revision: 1, content: savedContent } } }));
    fireEvent.click(screen.getByRole('button', { name: '저장본 AI 검토' }));
    const request = await fixture.take('ReviewMagazineOnAdminEditor');
    expect(request.variables).toEqual({ id: draft.id, expectedRevision: 1 });
    await flush(() => request.resolve({ reviewMagazine: { stale: false, suggestions: [suggestion] } }));
    fireEvent.click(screen.getByRole('button', { name: '이 문단에 반영' }));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' }).value).toBe(
      savedContent.replace(original, proposed)
    );
  });

  it.each(['본문', '플랜'])('검토 중 %s 변경 뒤 도착한 제안은 적용할 수 없다', async label => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, content: savedContent, usageRecord } }));
    fireEvent.click(screen.getByRole('button', { name: '저장본 AI 검토' }));
    const request = await fixture.take('ReviewMagazineOnAdminEditor');
    const field = screen.getByRole('textbox', { name: label });
    fireEvent.change(field, { target: { value: '편집자가 바꾼 내용' } });
    await flush(() => request.resolve({ reviewMagazine: { stale: false, suggestions: [suggestion] } }));
    expect(screen.getByText(/이전 검토본/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '이 문단에 반영' })).toHaveProperty('disabled', true);
    expect(field).toHaveProperty('value', '편집자가 바꾼 내용');
  });

  it.each([true, false])('검토 실패 여부 %s와 무관하게 저장과 발행을 계속한다', async failed => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.click(screen.getByRole('button', { name: '저장본 AI 검토' }));
    const request = await fixture.take('ReviewMagazineOnAdminEditor');
    await flush(() =>
      failed ? request.fail() : request.resolve({ reviewMagazine: { stale: false, suggestions: [] } })
    );
    expect(screen.getByText(failed ? /검토를 완료하지 못했습니다/ : '제안이 없습니다.')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), { target: { value: '직접 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    expect(save.variables.input).toMatchObject({ content: '직접 수정', expectedRevision: 0 });
    await flush(() => save.resolve({ editMagazine: { magazine: { ...draft, revision: 1, content: '직접 수정' } } }));
    confirmPublish();
    expect((await fixture.take('PublishMagazineOnAdminEditor')).variables.input).toEqual({
      slug: draft.slug,
      expectedRevision: 1,
    });
  });

  it.each([null, '', '<p></p><p><br></p>'])('본문이 비어 있으면(%j) 발행하지 않고 이유를 알린다', async content => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, content } }));
    const publish = () => screen.getByRole<HTMLButtonElement>('button', { name: '발행' });
    expect(publish().disabled).toBe(true);
    expect(screen.getByText(/본문이 비어 있어 발행할 수 없습니다/)).toBeTruthy();

    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), { target: { value: '<p>쓴 글</p>' } });
    expect(screen.queryByText(/본문이 비어 있어 발행할 수 없습니다/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    await flush(() => save.resolve({ editMagazine: { magazine: { ...draft, revision: 1, content: '<p>쓴 글</p>' } } }));
    expect(publish().disabled).toBe(false);
  });

  it.each([
    [{ summary: '', backgroundImageUrl: '' }, '한 줄 요약, 배경 이미지'],
    [{ summary: ' ' }, '한 줄 요약'],
    [{ backgroundImageUrl: '' }, '배경 이미지'],
  ])('발행 확인 창에서 빠진 항목(%j)을 알리고 확인하면 발행한다', async (missing, label) => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, ...missing } }));
    fireEvent.click(screen.getByRole('button', { name: '발행' }));
    expect(within(screen.getByRole('dialog')).getByText(`비어 있는 항목: ${label}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '매거진 발행' }));
    await fixture.take('PublishMagazineOnAdminEditor');
  });

  it('모두 채운 글의 발행 확인 창에는 빠진 항목을 보이지 않고 발행한 글의 본문은 비워 저장할 수 있다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.click(screen.getByRole('button', { name: '발행' }));
    expect(screen.queryByText(/비어 있는 항목/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '매거진 발행' }));
    const publish = await fixture.take('PublishMagazineOnAdminEditor');
    await flush(() =>
      publish.resolve({ publishMagazine: { magazine: { ...draft, revision: 1, publishedAt: '2026-12-30T00:00:00Z' } } })
    );
    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), { target: { value: '' } });
    expect(screen.queryByText(/본문이 비어 있어 발행할 수 없습니다/)).toBeNull();
    expect(screen.getByRole('button', { name: '저장' })).toHaveProperty('disabled', false);
  });

  it('발행 글의 변경 이유를 본문과 함께 한 번만 전송한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    const article = { ...draft, publishedAt: '2026-01-01T00:00:00Z', revision: 1 };
    await flush(() => query.resolve({ tempMagazineBySlug: article }));
    const reason = screen.getByLabelText<HTMLInputElement>(/공개할 변경 이유/);
    const content = screen.getByRole('textbox', { name: '본문' });
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.change(reason, { target: { value: ' 요금제 변경 ' } });
    fireEvent.change(content, { target: { value: '수정' } });
    fireEvent.click(save);
    const edit = await fixture.take('EditMagazineOnAdminEditor');
    expect(edit.variables.input).toMatchObject({ expectedRevision: 1, content: '수정', changeReason: '요금제 변경' });
    await flush(() => edit.resolve({ editMagazine: { magazine: { ...article, revision: 2, content: '수정' } } }));
    expect(reason.value).toBe('');
    fireEvent.change(content, { target: { value: '수정.' } });
    fireEvent.click(save);
    expect((await fixture.take('EditMagazineOnAdminEditor')).variables.input).not.toHaveProperty('changeReason');
  });

  it('발행 글은 변경 이유만 적어도 저장하고, 저장하기 전에는 떠나기 전에 묻는다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    const article = { ...draft, publishedAt: '2026-01-01T00:00:00Z', revision: 1 };
    await flush(() => query.resolve({ tempMagazineBySlug: article }));
    const reason = screen.getByLabelText<HTMLInputElement>(/공개할 변경 이유/);
    const save = screen.getByRole<HTMLButtonElement>('button', { name: '저장' });
    const list = screen.getByRole('link', { name: '목록' });
    const followed = vi.fn();
    list.addEventListener('click', event => {
      if (!event.defaultPrevented) followed();
      event.preventDefault();
    });

    fireEvent.change(reason, { target: { value: '   ' } });
    expect(save.disabled).toBe(true);
    expect(blocksLeaving()).toBe(false);

    fireEvent.change(reason, { target: { value: ' 요금제 변경 ' } });
    expect(save.disabled).toBe(false);
    expect(blocksLeaving()).toBe(true);
    fireEvent.click(list);
    const dialog = screen.getByRole('dialog', { name: '저장하지 않고 나갈까요?' });
    expect(followed).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '계속 수정' }));
    expect(reason.value).toBe(' 요금제 변경 ');

    fireEvent.click(save);
    const edit = await fixture.take('EditMagazineOnAdminEditor');
    expect(edit.variables.input).toEqual({ expectedRevision: 1, changeReason: '요금제 변경' });
    await flush(() => edit.resolve({ editMagazine: { magazine: { ...article, revision: 2 } } }));
    expect(reason.value).toBe('');
    expect(save.disabled).toBe(true);
    expect(blocksLeaving()).toBe(false);
    fireEvent.click(list);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(followed).toHaveBeenCalledOnce();
  });

  it('참고문헌을 별도로 저장하고 삭제할 때 빈 목록을 전송한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.click(screen.getByText('참고문헌 추가'));
    const save = screen.getByText('저장').closest('button')!;
    fireEvent.change(screen.getByLabelText('자료 제목'), { target: { value: ' 보고서 ' } });
    const address = screen.getByLabelText('원문 주소');
    expect(address.hasAttribute('maxlength')).toBe(false);
    fireEvent.change(address, { target: { value: 'https://example.org/?q='.padEnd(2048, 'a') + '&document=42' } });
    fireEvent.click(save);
    expect(screen.getByText(/2,048자/)).toBeTruthy();
    expect(fixture.requests).toEqual([]);
    fireEvent.change(address, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(save);
    expect(fixture.requests).toEqual([]);
    const url = 'https://example.org/report?q=A';
    fireEvent.change(address, { target: { value: url } });
    fireEvent.click(save);
    const request = await fixture.take('EditMagazineOnAdminEditor');
    expect(request.variables.input).toEqual({ expectedRevision: 0, citations: [{ title: '보고서', url }] });
    await flush(() => request.resolve({ editMagazine: { magazine: { ...draft, revision: 1 } } }));
    fireEvent.click(screen.getByLabelText('보고서 참고문헌 삭제'));
    fireEvent.click(save);
    expect((await fixture.take('EditMagazineOnAdminEditor')).variables.input).toEqual({
      expectedRevision: 1,
      citations: [],
    });
  });
  it('배경지식의 개념과 150자 슬러그를 저장한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const save = screen.getByText('저장').closest('button')!;
    fireEvent.click(screen.getByText('보충 글 추가'));
    fireEvent.change(screen.getByLabelText('개념'), { target: { value: ' 설계 ' } });
    const input = screen.getByLabelText('보충 글 주소');
    const slug = 'a'.repeat(149) + '🙂';
    fireEvent.change(input, { target: { value: slug + 'b' } });
    fireEvent.click(save);
    expect(fixture.requests).toEqual([]);
    expect(screen.getByText(/보충 글 주소를 150자/)).toBeTruthy();
    fireEvent.change(input, { target: { value: slug } });
    fireEvent.click(save);
    const request = await fixture.take('EditMagazineLinksOnAdminEditor');
    expect(request.variables.input).toEqual({ expectedRevision: 0, prerequisites: [{ concept: '설계', slug }] });
    await flush(() =>
      request.resolve({
        editMagazine: {
          magazine: { ...draft, revision: 1, prerequisites: [{ articleId: 'one', concept: '설계', slug }] },
        },
      })
    );
    expect(screen.getByLabelText('설계 연결 해제')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('개념'), { target: { value: '설계 원리' } });
    fireEvent.click(save);
    expect((await fixture.take('EditMagazineLinksOnAdminEditor')).variables.input).toEqual({
      expectedRevision: 1,
      prerequisites: [{ articleId: 'one', concept: '설계 원리', slug }],
    });
  });

  it('보충 글 주소는 앞뒤 공백을 빼고 검사하고 저장한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.click(screen.getByText('보충 글 추가'));
    fireEvent.change(screen.getByLabelText('개념'), { target: { value: '토큰' } });
    const input = screen.getByLabelText('보충 글 주소');
    fireEvent.change(input, { target: { value: ` ${draft.slug} ` } });
    fireEvent.click(save);
    expect(fixture.requests).toEqual([]);
    expect(screen.getByRole('alert').textContent).toMatch(/다른 공개 글의 주소/);
    const slug = 'a'.repeat(150);
    fireEvent.change(input, { target: { value: ` ${slug} ` } });
    fireEvent.click(save);
    const request = await fixture.take('EditMagazineLinksOnAdminEditor');
    expect(request.variables.input).toEqual({ expectedRevision: 0, prerequisites: [{ concept: '토큰', slug }] });
  });

  it('저장된 마지막 배경지식 연결을 해제하면 빈 목록을 전송한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() =>
      query.resolve({
        tempMagazineBySlug: {
          ...draft,
          revision: 1,
          prerequisites: [{ articleId: 'one', concept: '설계', slug: 'design' }],
        },
      })
    );
    fireEvent.click(screen.getByLabelText('설계 연결 해제'));
    fireEvent.click(screen.getByText('저장').closest('button')!);
    expect((await fixture.take('EditMagazineLinksOnAdminEditor')).variables.input).toEqual({
      expectedRevision: 1,
      prerequisites: [],
    });
  });
  it('저장 충돌 후 읽을 수 없는 배경지식과 빈 목록을 구분한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() =>
      query.resolve({
        tempMagazineBySlug: { ...draft, prerequisites: [{ articleId: 'one', concept: '설계', slug: 'design' }] },
      })
    );
    fireEvent.click(screen.getByLabelText('설계 연결 해제'));
    fireEvent.click(screen.getByText('저장').closest('button')!);
    const edit = await fixture.take('EditMagazineLinksOnAdminEditor');
    await flush(() => edit.conflict());
    const reload = async (prerequisites: null | []) => {
      fireEvent.click(screen.getByText('최신 저장본 확인'));
      const read = await fixture.take('MagazineOnAdminEditor');
      await flush(() => read.resolve({ tempMagazineBySlug: { ...draft, revision: 1, prerequisites } }));
    };
    await reload(null);
    expect(screen.getByText(/최신 배경지식 목록을 불러오지 못했습니다/)).toBeTruthy();
    expect(screen.queryByText(/목록은 없음/)).toBeNull();
    await reload([]);
    expect(screen.getByText(/목록은 없음/)).toBeTruthy();
  });
  it('연재 이름과 순서를 함께 저장하고 두 칸을 비우면 연결을 해제한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const name = screen.getByLabelText<HTMLInputElement>('연재 이름');
    const position = screen.getByLabelText<HTMLInputElement>('회차 순서');
    const save = screen.getByRole('button', { name: '저장' });

    fireEvent.change(name, { target: { value: ' 도구 읽기 ' } });
    fireEvent.click(save);
    expect(position.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.requests).toEqual([]);

    fireEvent.change(position, { target: { value: '20' } });
    fireEvent.click(save);
    const edit = await fixture.take('EditMagazineOnAdminEditor');
    expect(edit.variables).toEqual({
      slug: draft.slug,
      input: { expectedRevision: 0, series: { name: '도구 읽기', position: 20 } },
    });
    await flush(() =>
      edit.resolve({
        editMagazine: {
          magazine: { ...draft, revision: 1 },
        },
      })
    );
    expect(name.value).toBe('도구 읽기');
    expect(position.value).toBe('20');

    fireEvent.change(name, { target: { value: '' } });
    fireEvent.change(position, { target: { value: '' } });
    fireEvent.click(save);
    const detach = await fixture.take('EditMagazineOnAdminEditor');
    expect(detach.variables).toEqual({ slug: draft.slug, input: { expectedRevision: 1, series: null } });
    await flush(() => detach.resolve({ editMagazine: { magazine: { ...draft, revision: 2 } } }));
    expect(name.value).toBe('');
    expect(position.value).toBe('');
  });

  it('한도를 넘은 제목과 요약은 입력란에서 안내하고 고친 값만 기존 주소에 저장한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const title = screen.getByLabelText<HTMLInputElement>('글 제목');
    const summary = screen.getByLabelText<HTMLInputElement>('한 줄 요약');
    const save = screen.getByRole('button', { name: '저장' });
    expect(blocksLeaving()).toBe(false);
    const max = '🙂'.repeat(255);
    fireEvent.change(title, { target: { value: max + '가' } });
    expect(blocksLeaving()).toBe(true);
    fireEvent.change(summary, { target: { value: max + ' ' } });
    fireEvent.click(save);
    for (const field of [title, summary]) {
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toContain('255');
    }
    expect(summary.value).toBe(max + ' ');
    expect(fixture.requests).toHaveLength(0);
    fireEvent.change(title, { target: { value: ' ' + max } });
    fireEvent.change(summary, { target: { value: max } });
    fireEvent.click(save);
    const valid = await fixture.take('EditMagazineOnAdminEditor');
    expect(valid.variables).toEqual({
      slug: draft.slug,
      input: { expectedRevision: 0, title: max, summary: max, content: draft.content },
    });
    await flush(() =>
      valid.resolve({ editMagazine: { magazine: { ...draft, title: max, summary: max, revision: 1 } } })
    );
    expect(screen.getByText('매거진을 저장했습니다.')).toBeDefined();
    expect(blocksLeaving()).toBe(false);
    fireEvent.change(summary, { target: { value: max + '나' } });
    fireEvent.click(save);
    expect(summary.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText('매거진을 저장했습니다.')).toBeNull();
    expect(fixture.requests).toHaveLength(0);
  });

  describe('저장이 막힌 이유와 고칠 칸', () => {
    async function openEditor(magazine: Record<string, unknown> = draft) {
      const fixture = setup();
      const query = await fixture.take('MagazineOnAdminEditor');
      await flush(() => query.resolve({ tempMagazineBySlug: magazine }));
      const save = screen.getByRole<HTMLButtonElement>('button', { name: '저장' });
      return { fixture, save, actions: save.parentElement!.parentElement! };
    }
    const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
    function expectBlocked(actions: HTMLElement, reason: string | RegExp, field: HTMLElement) {
      expect(within(actions).getByRole('alert').textContent).toMatch(reason);
      expect(document.activeElement).toBe(field);
      expect(scrolledIntoView.at(-1)).toBe(field);
    }

    it.each([
      ['글 제목', ' ', '글 제목을 입력해주세요.'],
      ['글 제목', '가'.repeat(256), '글 제목은 255자 이내로 입력해 주세요.'],
      ['한 줄 요약', '가'.repeat(256), '한 줄 요약은 255자 이내로 입력해 주세요.'],
      ['연재 이름', '가'.repeat(121), '연재 이름을 120자 이내로 입력해주세요.'],
      ['회차 순서', '0', '1 이상의 회차 순서를 숫자로 입력해주세요.'],
      ['플랜', 'Pro', '확인한 작업'],
    ])('%s 오류를 저장 버튼 위에 알리고 고칠 칸으로 옮긴다', async (label, value, reason) => {
      const { fixture, save, actions } = await openEditor({
        ...draft,
        seriesSettings: { name: '도구 읽기', position: 1 },
      });
      const field = screen.getByLabelText(label);
      type(field, value);
      save.focus();
      fireEvent.click(save);
      expectBlocked(actions, reason, label === '플랜' ? screen.getByLabelText('확인한 작업') : field);
      expect(fixture.requests).toEqual([]);
    });

    it('오류가 여럿이면 화면에서 가장 위에 있는 칸부터 차례로 옮긴다', async () => {
      const { fixture, save, actions } = await openEditor();
      type(screen.getByLabelText('회차 순서'), '2');
      fireEvent.click(screen.getByText('참고문헌 추가'));
      type(screen.getByLabelText('글 제목'), '');

      fireEvent.click(save);
      expectBlocked(actions, '글 제목을 입력해주세요.', screen.getByLabelText('글 제목'));
      type(screen.getByLabelText('글 제목'), '새 제목');
      fireEvent.click(save);
      expectBlocked(actions, /자료 제목은 255자/, screen.getByLabelText('자료 제목'));
      type(screen.getByLabelText('자료 제목'), '보고서');
      fireEvent.click(save);
      expectBlocked(actions, /자료 제목은 255자/, screen.getByLabelText('원문 주소'));
      type(screen.getByLabelText('원문 주소'), 'https://example.org/report');
      fireEvent.click(save);
      expectBlocked(actions, /연재 이름을 120자/, screen.getByLabelText('연재 이름'));
      type(screen.getByLabelText('연재 이름'), '도구 읽기');
      fireEvent.click(save);
      expect(within(actions).queryByRole('alert')).toBeNull();
      expect((await fixture.take('EditMagazineOnAdminEditor')).variables.input).toMatchObject({
        title: '새 제목',
        series: { name: '도구 읽기', position: 2 },
      });
    });

    it('같은 원문을 두 번 적으면 나중에 적은 주소 칸으로 옮긴다', async () => {
      const { save, actions } = await openEditor();
      for (const index of [0, 1]) {
        fireEvent.click(screen.getByText('참고문헌 추가'));
        type(screen.getAllByLabelText('자료 제목')[index]!, `자료 ${index}`);
        type(screen.getAllByLabelText('원문 주소')[index]!, 'https://example.org/report');
      }
      fireEvent.click(save);
      expectBlocked(actions, /중복 없이/, screen.getAllByLabelText('원문 주소')[1]!);
    });

    it('배경지식은 문제가 있는 행의 칸으로 옮긴다', async () => {
      const { save, actions } = await openEditor();
      const add = (concept: string, slug: string) => {
        fireEvent.click(screen.getByText('보충 글 추가'));
        type(screen.getAllByLabelText('개념').at(-1)!, concept);
        type(screen.getAllByLabelText('보충 글 주소').at(-1)!, slug);
      };
      add('설계', 'design');
      add('설계', 'other');
      fireEvent.click(save);
      expectBlocked(actions, /개념을 중복 없이/, screen.getAllByLabelText('개념')[1]!);
      type(screen.getAllByLabelText('개념')[1]!, '구현');
      type(screen.getAllByLabelText('보충 글 주소')[1]!, draft.slug);
      fireEvent.click(save);
      expectBlocked(actions, /다른 공개 글의 주소/, screen.getAllByLabelText('보충 글 주소')[1]!);
      type(screen.getAllByLabelText('보충 글 주소')[1]!, 'a'.repeat(151));
      fireEvent.click(save);
      expectBlocked(actions, /150자/, screen.getAllByLabelText('보충 글 주소')[1]!);
    });

    it('너무 큰 표는 본문 영역으로 옮긴다', async () => {
      const { save, actions } = await openEditor();
      type(
        screen.getByLabelText('본문', { selector: 'textarea' }),
        `<table>${'<tr><td>칸</td></tr>'.repeat(1001)}</table>`
      );
      fireEvent.click(save);
      expectBlocked(actions, /표/, screen.getByRole('region', { name: '본문' }));
    });

    it('서버가 저장을 거절한 이유도 저장 버튼 위에 남긴다', async () => {
      const { fixture, save, actions } = await openEditor();
      type(screen.getByLabelText('글 제목'), '새 제목');
      fireEvent.click(save);
      const edit = await fixture.take('EditMagazineOnAdminEditor');
      await flush(() => edit.fail());
      expect(within(actions).getByRole('alert').textContent).toContain('입력한 내용은 유지됩니다');
    });
  });

  it('검색에서 고른 서비스의 순서만 저장하고 오류가 나도 선택을 유지한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const picker = within(screen.getByRole('region', { name: '이 글에서 소개하는 서비스' }));
    const input = picker.getByLabelText('공개 서비스 검색');
    const searchStatus = picker.getByRole('status', { name: '서비스 검색 상태' });
    expect(searchStatus.textContent).toBe('');
    fireEvent.change(input, { target: { value: '없는 서비스' } });
    expect(searchStatus.textContent).toBe('서비스를 검색하고 있습니다.');
    const emptySearch = await fixture.take('MagazineProductOptions');
    await flush(() => emptySearch.resolve({ searchProducts: [] }));
    expect(picker.getByRole('status', { name: '서비스 검색 상태' })).toBe(searchStatus);
    expect(searchStatus.textContent).toBe('검색 결과가 없습니다.');

    fireEvent.change(input, { target: { value: '도구' } });
    const search = await fixture.take('MagazineProductOptions');
    expect(search.variables).toEqual({ query: '도구' });
    await flush(() =>
      search.resolve({
        searchProducts: [
          { id: 'a', name: '같은 이름', slug: 'alpha' },
          { id: 'b', name: '같은 이름', slug: 'beta' },
        ],
      })
    );
    fireEvent.click(picker.getByRole('button', { name: '같은 이름 (alpha) 추가' }));
    expect(picker.getByRole<HTMLButtonElement>('button', { name: '같은 이름 (alpha) 선택됨' }).disabled).toBe(true);
    fireEvent.click(picker.getByRole('button', { name: '같은 이름 (beta) 추가' }));
    fireEvent.click(picker.getByRole('button', { name: '2번째 서비스 같은 이름 위로 이동' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const failed = await fixture.take('EditMagazineOnAdminEditor');
    expect(failed.variables).toEqual({ slug: 'draft-a', input: { expectedRevision: 0, productIds: ['b', 'a'] } });
    await flush(failed.fail);
    expect(screen.getByRole('alert').textContent).toContain('입력한 내용은 유지됩니다');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const retry = await fixture.take('EditMagazineOnAdminEditor');
    expect(retry.variables).toEqual(failed.variables);
    const { adminProductReferences: _references, ...savedFields } = draft;
    await flush(() =>
      retry.resolve({
        editMagazine: {
          magazine: { ...savedFields, revision: 1 },
        },
      })
    );
    expect(screen.getByText('매거진을 저장했습니다.')).toBeDefined();
    expect(picker.getAllByRole('button', { name: /서비스 같은 이름 제거/ })).toHaveLength(2);
    fireEvent.click(picker.getByRole('button', { name: '2번째 서비스 같은 이름 제거' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect((await fixture.take('EditMagazineOnAdminEditor')).variables).toEqual({
      slug: 'draft-a',
      input: { expectedRevision: 1, productIds: ['b'] },
    });
  });

  it('같은 검색어로 다시 검색할 때 현재 공개 서비스로 결과를 바꾼다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const picker = within(screen.getByRole('region', { name: '이 글에서 소개하는 서비스' }));
    const input = picker.getByRole('searchbox', { name: '공개 서비스 검색' });
    fireEvent.change(input, { target: { value: '문서' } });
    const first = await fixture.take('MagazineProductOptions');
    await flush(() => first.resolve({ searchProducts: [{ id: 'old', name: '이전 서비스', slug: 'old' }] }));
    expect(picker.getByRole('button', { name: '이전 서비스 (old) 추가' })).toBeDefined();

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: '문서' } });
    const second = await fixture.take('MagazineProductOptions');
    expect(second.variables).toEqual(first.variables);
    await flush(() => second.resolve({ searchProducts: [{ id: 'new', name: '현재 서비스', slug: 'new' }] }));
    expect(picker.getByRole('button', { name: '현재 서비스 (new) 추가' })).toBeDefined();
    expect(picker.queryByRole('button', { name: '이전 서비스 (old) 추가' })).toBeNull();
  });

  it('소개 서비스 목록을 읽지 못해도 본문을 편집하고 성공한 저장의 버전을 사용한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, adminProductReferences: null } }));
    expect(screen.queryByRole('region', { name: '이 글에서 소개하는 서비스' })).toBeNull();
    const title = screen.getByLabelText('글 제목');
    const save = screen.getByRole('button', { name: '저장' });
    fireEvent.change(title, { target: { value: '소개 서비스 조회 없이 저장' } });
    fireEvent.click(save);
    const first = await fixture.take('EditMagazineOnAdminEditor');
    expect(first.variables.input).toMatchObject({ title: '소개 서비스 조회 없이 저장', expectedRevision: 0 });
    expect(first.variables.input).not.toHaveProperty('productIds');
    const { adminProductReferences: _references, ...savedFields } = draft;
    await flush(() =>
      first.resolve({
        editMagazine: { magazine: { ...savedFields, title: '소개 서비스 조회 없이 저장', revision: 1 } },
      })
    );
    expect(screen.getByText('매거진을 저장했습니다.')).toBeDefined();
    fireEvent.change(title, { target: { value: '같은 편집기로 이어서 저장' } });
    fireEvent.click(save);
    const second = await fixture.take('EditMagazineOnAdminEditor');
    expect(second.variables.input).toMatchObject({ title: '같은 편집기로 이어서 저장', expectedRevision: 1 });
    expect(second.variables.input).not.toHaveProperty('productIds');
  });

  it('미발행 글의 편집값을 미리 본 뒤 저장 요청 없이 초안을 유지한다', async () => {
    const restoreDialog = installPreviewDialog();
    try {
      const fixture = setup();
      const query = await fixture.take('MagazineOnAdminEditor');
      await flush(() => query.resolve({ tempMagazineBySlug: draft }));
      const title = screen.getByLabelText<HTMLInputElement>('글 제목');
      const summary = screen.getByLabelText<HTMLInputElement>('한 줄 요약');
      const editor = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' });
      const content = '<h2>새 본문</h2><table><tbody><tr><th>기능</th><td>검색</td></tr></tbody></table>';
      fireEvent.change(title, { target: { value: '저장 전 제목' } });
      fireEvent.change(summary, { target: { value: '저장 전 요약' } });
      fireEvent.change(editor, { target: { value: content } });

      const { iframe, body } = openDraftPreview();
      expect(iframe.width).toBe('390');
      expect(body.getByRole('heading', { level: 1, name: '저장 전 제목' })).toBeDefined();
      expect(body.getByText('저장 전 요약')).toBeDefined();
      expect(body.getByRole('heading', { level: 2, name: '새 본문' })).toBeDefined();
      expect(body.getByRole('cell', { name: '검색' })).toBeDefined();
      expect(body.queryByRole('time')).toBeNull();
      expect(body.queryByRole('link')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '1280px' }));
      expect(iframe.width).toBe('1280');
      fireEvent.click(screen.getByRole('button', { name: '미리보기 닫기' }));

      expect(screen.queryByTitle('공개 화면')).toBeNull();
      expect(screen.queryByRole('link', { name: '공개 글 보기' })).toBeNull();
      expect(title.value).toBe('저장 전 제목');
      expect(summary.value).toBe('저장 전 요약');
      expect(editor.value).toBe(content);
      expect(screen.getByText(/저장하지 않은 변경사항/)).toBeDefined();
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '발행' }).disabled).toBe(true);
      expect(fixture.requests).toEqual([]);
    } finally {
      restoreDialog();
    }
  });

  it.each([null, '2026-10-25T10:00:00Z'])(
    '배경만 교체하고 다시 열어도 저장한 배경을 표시한다 (발행일 %s)',
    async publishedAt => {
      const original = { ...draft, publishedAt };
      const fixture = setup();
      const query = await fixture.take('MagazineOnAdminEditor');
      await flush(() => query.resolve({ tempMagazineBySlug: original }));
      const uploadStatus = screen.getByRole('status', { name: '배경 이미지 업로드' });
      expect(uploadStatus.textContent).toBe('');
      expect(screen.getByRole('img', { name: '매거진 배경 이미지' }).getAttribute('src')).toBe(
        draft.backgroundImageUrl
      );

      const file = new File(['replacement'], 'replacement.png', {
        type: 'image/png',
      });
      const replacement = 'https://fixture.invalid/replacement.png';
      let finish!: (url: string) => void;
      upload.mockImplementationOnce(
        () =>
          new Promise<string>(resolve => {
            finish = resolve;
          })
      );
      fireEvent.change(screen.getByLabelText('배경 이미지 파일'), {
        target: { files: [file] },
      });
      expect(uploadStatus.textContent).toContain('배경 이미지를 업로드하고 있습니다.');
      expect(upload).toHaveBeenCalledWith('images/magazines', file, file.name);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);
      if (!publishedAt) expect(screen.getByRole<HTMLButtonElement>('button', { name: '발행' }).disabled).toBe(true);
      fireEvent.submit(screen.getByLabelText('글 제목').closest('form')!);
      expect(fixture.requests).toHaveLength(0);
      await flush(() => finish(replacement));
      expect(uploadStatus.textContent).toBe('');
      expect(screen.getByRole('img', { name: '매거진 배경 이미지' }).getAttribute('src')).toBe(replacement);
      if (!publishedAt) expect(screen.getByRole<HTMLButtonElement>('button', { name: '발행' }).disabled).toBe(true);

      fireEvent.click(screen.getByRole('button', { name: '저장' }));
      const save = await fixture.take('EditMagazineOnAdminEditor');
      expect(save.variables.input).toEqual({
        expectedRevision: 0,
        backgroundImageUrl: replacement,
      });
      const saved = {
        ...original,
        revision: 1,
        backgroundImageUrl: replacement,
      };
      await flush(() => save.resolve({ editMagazine: { magazine: saved } }));
      fixture.rerender(
        <ApolloProvider client={fixture.client}>
          <MagazineEditSection key="reopened" slug="draft-a" />
        </ApolloProvider>
      );
      const reopen = await fixture.take('MagazineOnAdminEditor');
      await flush(() => reopen.resolve({ tempMagazineBySlug: saved }));
      expect(screen.getByRole('img', { name: '매거진 배경 이미지' }).getAttribute('src')).toBe(replacement);
      expect(screen.getByText(publishedAt ? '발행됨' : '초안(미발행)')).toBeTruthy();
    }
  );

  it('교체 실패 후 배경과 본문 초안을 유지하고 명시적 제거만 빈 배경을 보낸다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const content = '<p>보존할 새 본문</p>';
    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), {
      target: { value: content },
    });
    upload.mockResolvedValueOnce(undefined);
    fireEvent.change(screen.getByLabelText('배경 이미지 파일'), {
      target: {
        files: [new File(['failed'], 'failed.png', { type: 'image/png' })],
      },
    });
    expect((await screen.findByRole('alert')).textContent).toContain('배경 이미지를 업로드하지 못했습니다');
    expect(screen.getByRole('img', { name: '매거진 배경 이미지' }).getAttribute('src')).toBe(draft.backgroundImageUrl);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' }).value).toBe(content);
    expect(fixture.requests).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '배경 이미지 제거' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    expect(save.variables.input).toMatchObject({
      backgroundImageUrl: '',
      content,
    });
    await flush(() =>
      save.resolve({
        editMagazine: {
          magazine: { ...draft, revision: 1, backgroundImageUrl: '', content },
        },
      })
    );
    expect(screen.queryByRole('img', { name: '매거진 배경 이미지' })).toBeNull();
  });

  it('배경만 바꾼 초안을 최신 버전으로 저장해도 다른 곳에서 바꾼 제목과 본문을 덮어쓰지 않는다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.click(screen.getByRole('button', { name: '배경 이미지 제거' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const firstSave = await fixture.take('EditMagazineOnAdminEditor');
    await flush(() => firstSave.conflict());
    fireEvent.click(screen.getByRole('button', { name: '최신 저장본 확인' }));
    const read = await fixture.take('MagazineOnAdminEditor');
    const latest = {
      ...draft,
      revision: 3,
      title: '다른 곳에서 바꾼 제목',
      content: '<p>최신 본문</p>',
    };
    await flush(() => read.resolve({ tempMagazineBySlug: latest }));
    fireEvent.click(screen.getByRole('button', { name: '최신 버전을 기준으로 내 초안 유지' }));
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').value).toBe(latest.title);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const retry = await fixture.take('EditMagazineOnAdminEditor');
    expect(retry.variables.input).toEqual({
      expectedRevision: 3,
      backgroundImageUrl: '',
    });
  });

  it('같은 배경 제거가 이미 저장됐으면 충돌을 해결한 뒤 다시 쓰지 않는다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: { ...draft, summary: null } }));
    fireEvent.click(screen.getByRole('button', { name: '배경 이미지 제거' }));
    const saveButton = screen.getByRole<HTMLButtonElement>('button', { name: '저장' });
    fireEvent.click(saveButton);
    const firstSave = await fixture.take('EditMagazineOnAdminEditor');
    await flush(() => firstSave.conflict());
    fireEvent.click(screen.getByRole('button', { name: '최신 저장본 확인' }));
    const read = await fixture.take('MagazineOnAdminEditor');
    await flush(() =>
      read.resolve({ tempMagazineBySlug: { ...draft, revision: 1, backgroundImageUrl: '', summary: null } })
    );
    fireEvent.click(screen.getByRole('button', { name: '최신 버전을 기준으로 내 초안 유지' }));
    expect(saveButton.disabled).toBe(true);
    fireEvent.submit(saveButton.closest('form')!);
    expect(fixture.requests).toHaveLength(0);
  });

  it('배경 업로드 완료와 제목 입력이 겹치면 두 변경을 함께 저장한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    let finish!: (url: string) => void;
    upload.mockImplementationOnce(
      () =>
        new Promise<string>(resolve => {
          finish = resolve;
        })
    );
    fireEvent.change(screen.getByLabelText('배경 이미지 파일'), {
      target: { files: [new File(['replacement'], 'replacement.png', { type: 'image/png' })] },
    });
    const replacement = 'https://fixture.invalid/replacement.png';
    await act(async () => {
      finish(replacement);
      await new Promise<void>(resolve =>
        queueMicrotask(() => {
          fireEvent.change(screen.getByLabelText('글 제목'), { target: { value: '업로드 중 바꾼 제목' } });
          resolve();
        })
      );
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    expect(save.variables.input).toMatchObject({ title: '업로드 중 바꾼 제목', backgroundImageUrl: replacement });
  });

  it('큰 표의 저장을 거절한 뒤 원문을 유지하고 정상 본문으로 복구한다', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    const html = '<table><tr><td colspan="600">A</td><td colspan="401">B</td></tr></table>';
    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), {
      target: { value: html },
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect((await screen.findByRole('alert')).textContent).toContain('표');
    expect(fixture.requests).toHaveLength(0);
    expect((screen.getByRole('textbox', { name: '본문' }) as HTMLTextAreaElement).value).toBe(html);

    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), {
      target: { value: '<p>복구한 초안</p>' },
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    expect(save.variables.input).toMatchObject({
      content: '<p>복구한 초안</p>',
    });
    await flush(() =>
      save.resolve({
        editMagazine: { magazine: { ...draft, content: '<p>복구한 초안</p>' } },
      })
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('saves the complete draft, reads it after reopening, and publishes only on explicit action', async () => {
    const fixture = setup();
    await flush(() => {});
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.change(screen.getByLabelText('글 제목'), {
      target: { value: '새 제목' },
    });
    fireEvent.change(screen.getByLabelText('한 줄 요약'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: '본문' }), {
      target: { value: '<h2>새 본문</h2><p>내용</p>' },
    });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '발행' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    expect(save.variables).toEqual({
      slug: 'draft-a',
      input: {
        expectedRevision: 0,
        title: '새 제목',
        summary: '',
        content: '<h2>새 본문</h2><p>내용</p>',
      },
    });
    const saved = {
      ...draft,
      ...(save.variables.input as object),
      revision: 1,
    };
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').disabled).toBe(true);
    await flush(() => save.resolve({ editMagazine: { magazine: saved } }));
    expect(screen.getByRole('status', { name: '' }).textContent).toContain('저장했습니다');
    expect(screen.getByText('초안(미발행)')).toBeTruthy();
    expect(fixture.requests.some(r => r.name === 'PublishMagazineOnAdminEditor')).toBe(false);
    fixture.rerender(
      <ApolloProvider client={fixture.client}>
        <MagazineEditSection key="reopened" slug="draft-a" />
      </ApolloProvider>
    );
    const reopen = await fixture.take('MagazineOnAdminEditor');
    await flush(() => reopen.resolve({ tempMagazineBySlug: saved }));
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').value).toBe('새 제목');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' }).value).toBe(
      '<h2>새 본문</h2><p>내용</p>'
    );
    confirmPublish();
    const publish = await fixture.take('PublishMagazineOnAdminEditor');
    expect(publish.variables).toEqual({
      input: { slug: 'draft-a', expectedRevision: 1 },
    });
    await flush(() =>
      publish.resolve({
        publishMagazine: {
          magazine: { ...saved, revision: 2, publishedAt: '2026-10-25T10:00:00Z' },
        },
      })
    );
    expect(screen.getByText('발행됨')).toBeTruthy();
    expect(screen.getByRole('link', { name: '공개 글 보기' }).getAttribute('href')).toBe(
      'https://darun.io/ko/magazines/draft-a'
    );
    expect(screen.queryByRole('button', { name: '발행' })).toBeNull();
    fireEvent.change(screen.getByLabelText('글 제목'), { target: { value: '발행 후 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const editPublished = await fixture.take('EditMagazineOnAdminEditor');
    expect(editPublished.variables.input).toMatchObject({ expectedRevision: 2, title: '발행 후 수정' });
  });

  it('preserves edits on save failure, blocks duplicate writes, and retries without publishing', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.change(screen.getByLabelText('글 제목'), {
      target: { value: '보존할 제목' },
    });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const save = await fixture.take('EditMagazineOnAdminEditor');
    fireEvent.submit(screen.getByLabelText('글 제목').closest('form')!);
    expect(fixture.requests).toHaveLength(0);
    await flush(() => save.fail());
    expect(screen.getByRole('alert').textContent).toContain('입력한 내용은 유지');
    expect(screen.queryByRole('status', { name: '' })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').value).toBe('보존할 제목');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const retry = await fixture.take('EditMagazineOnAdminEditor');
    expect(retry.variables).toEqual(save.variables);
    await flush(() =>
      retry.resolve({
        editMagazine: { magazine: { ...draft, title: '보존할 제목' } },
      })
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('초안(미발행)')).toBeTruthy();
  });

  it('does not publish when the confirmation is cancelled', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    fireEvent.click(screen.getByRole('button', { name: '발행' }));
    const dialog = screen.getByRole('dialog', { name: /매거진을 발행할까요/ });
    expect(dialog.textContent).toContain('발행을 취소할 수 없습니다');
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog', { name: /매거진을 발행할까요/ })).toBeNull();
    expect(fixture.requests.some(r => r.name === 'PublishMagazineOnAdminEditor')).toBe(false);
    expect(screen.getByText('초안(미발행)')).toBeTruthy();
  });

  it('keeps a failed publication as a draft and can retry it', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    confirmPublish();
    const publish = await fixture.take('PublishMagazineOnAdminEditor');
    await flush(() => publish.fail());
    expect(screen.getByRole('alert').textContent).toContain('저장된 초안은 유지');
    expect(screen.getByText('초안(미발행)')).toBeTruthy();
    expect(screen.queryByRole('link', { name: '공개 글 보기' })).toBeNull();
    confirmPublish();
    const retry = await fixture.take('PublishMagazineOnAdminEditor');
    await flush(() =>
      retry.resolve({
        publishMagazine: {
          magazine: { ...draft, publishedAt: '2026-10-25T10:00:00Z' },
        },
      })
    );
    expect(screen.getByText('발행됨')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps query errors distinct from a missing magazine and retries loading before allowing writes', async () => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.fail());
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    const retry = await fixture.take('MagazineOnAdminEditor');
    await flush(() => retry.resolve({ tempMagazineBySlug: null }));
    expect(screen.getByText('매거진을 찾을 수 없습니다.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

it.each(['save', 'publish'] as const)(
  '오래된 %s의 입력을 유지하고 최신본 확인 후 명시적으로 복구한다',
  async action => {
    const fixture = setup();
    const query = await fixture.take('MagazineOnAdminEditor');
    await flush(() => query.resolve({ tempMagazineBySlug: draft }));
    if (action === 'save')
      fireEvent.change(screen.getByLabelText('글 제목'), {
        target: { value: 'B의 초안' },
      });
    if (action === 'save') fireEvent.click(screen.getByRole('button', { name: '저장' }));
    else confirmPublish();
    const attempt = await fixture.take(
      action === 'save' ? 'EditMagazineOnAdminEditor' : 'PublishMagazineOnAdminEditor'
    );
    expect(attempt.variables.input).toMatchObject({ expectedRevision: 0 });
    await flush(() => attempt.conflict());
    expect(screen.getByRole('alert').textContent).toContain('최신 저장본');
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').value).toBe(action === 'save' ? 'B의 초안' : '기존 제목');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '발행' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '최신 저장본 확인' }));
    const readFailure = await fixture.take('MagazineOnAdminEditor');
    await flush(() => readFailure.fail());
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').value).toBe(action === 'save' ? 'B의 초안' : '기존 제목');
    fireEvent.click(screen.getByRole('button', { name: '최신 저장본 확인' }));
    const read = await fixture.take('MagazineOnAdminEditor');
    const latest = {
      ...draft,
      title: 'A의 최신 제목',
      content: '<p>A의 최신 본문</p>',
      backgroundImageUrl: 'https://fixture.invalid/latest.png',
      revision: 4,
    };
    await flush(() => read.resolve({ tempMagazineBySlug: latest }));
    expect(screen.getByText('제목: A의 최신 제목')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);
    fireEvent.click(
      screen.getByRole('button', {
        name: action === 'save' ? '최신 버전을 기준으로 내 초안 유지' : '내 입력을 최신 저장본으로 바꾸기',
      })
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('img', { name: '매거진 배경 이미지' }).getAttribute('src')).toBe(latest.backgroundImageUrl);
    expect(screen.getByLabelText<HTMLInputElement>('글 제목').value).toBe(
      action === 'save' ? 'B의 초안' : 'A의 최신 제목'
    );
    if (action === 'save') fireEvent.click(screen.getByRole('button', { name: '저장' }));
    else confirmPublish();
    const retry = await fixture.take(action === 'save' ? 'EditMagazineOnAdminEditor' : 'PublishMagazineOnAdminEditor');
    expect(retry.variables.input).toMatchObject({ expectedRevision: 4 });
    if (action === 'save')
      expect(retry.variables.input).toMatchObject({
        title: 'B의 초안',
        content: draft.content,
      });
    else
      expect(retry.variables.input).toEqual({
        slug: 'draft-a',
        expectedRevision: 4,
      });
  }
);

it('저장한 뒤 다시 고치면 저장했다는 안내를 거둔다', async () => {
  const fixture = setup();
  const query = await fixture.take('MagazineOnAdminEditor');
  await flush(() => query.resolve({ tempMagazineBySlug: draft }));
  const title = screen.getByLabelText('글 제목');
  fireEvent.change(title, { target: { value: '새 제목' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  const save = await fixture.take('EditMagazineOnAdminEditor');
  await flush(() => save.resolve({ editMagazine: { magazine: { ...draft, revision: 1, title: '새 제목' } } }));
  expect(screen.getByText('매거진을 저장했습니다.')).toBeTruthy();

  fireEvent.change(title, { target: { value: '더 고친 제목' } });
  expect(screen.getByText(/저장하지 않은 변경사항이 있습니다/)).toBeTruthy();
  expect(screen.queryByText('매거진을 저장했습니다.')).toBeNull();
});

it('다른 탭에서 발행한 상태를 확인하고 내 본문을 명시적으로 다시 저장한다', async () => {
  const fixture = setup();
  const query = await fixture.take('MagazineOnAdminEditor');
  await flush(() => query.resolve({ tempMagazineBySlug: draft }));
  const body = screen.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' });
  fireEvent.change(body, { target: { value: '<p>내 초안</p>' } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  const staleSave = await fixture.take('EditMagazineOnAdminEditor');
  expect(staleSave.variables.input).toMatchObject({ expectedRevision: 0 });
  await flush(staleSave.conflict);
  expect(body.value).toBe('<p>내 초안</p>');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: '최신 저장본 확인' }));
  const read = await fixture.take('MagazineOnAdminEditor');
  const published = { ...draft, revision: 1, publishedAt: '2026-10-25T10:00:00Z' };
  await flush(() => read.resolve({ tempMagazineBySlug: published }));
  const latest = within(screen.getByRole('region', { name: '최신 저장본' }));
  expect(latest.getByText('발행 상태: 발행됨')).toBeTruthy();
  expect(latest.getByRole<HTMLTextAreaElement>('textbox', { name: '본문' }).value).toBe(draft.content);
  expect(body.value).toBe('<p>내 초안</p>');
  fireEvent.click(latest.getByRole('button', { name: '최신 버전을 기준으로 내 초안 유지' }));
  expect(fixture.requests).toHaveLength(0);
  expect(screen.getByText('발행됨')).toBeTruthy();
  expect(screen.getByText('편집 기준을 최신 저장본으로 바꿨습니다.')).toBeTruthy();
  expect(body.value).toBe('<p>내 초안</p>');
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  const save = await fixture.take('EditMagazineOnAdminEditor');
  expect(save.variables.input).toMatchObject({ content: '<p>내 초안</p>', expectedRevision: 1 });
  await flush(() =>
    save.resolve({ editMagazine: { magazine: { ...published, revision: 2, content: '<p>내 초안</p>' } } })
  );
  expect(screen.getByText('매거진을 저장했습니다.')).toBeTruthy();
});

describe('독자 질문 검토', () => {
  const question = {
    __typename: 'AdminMagazineQuestion',
    id: 'question-2',
    question: '비공개 원문',
    publicQuestion: null as string | null,
    answerSlug: null as string | null,
    revision: 0,
  };
  const inbox = (hasMore: boolean, ...items: (typeof question)[]) => ({
    adminMagazineQuestions: { __typename: 'AdminMagazineQuestionPage', items, hasMore },
  });
  const publicQuestion = () => screen.getByLabelText<HTMLTextAreaElement>('공개할 질문');

  async function openInbox() {
    const fixture = setup();
    const magazine = await fixture.take('MagazineOnAdminEditor');
    await flush(() =>
      magazine.resolve({ tempMagazineBySlug: { ...draft, publishedAt: '2026-01-01T00:00:00Z', revision: 1 } })
    );
    fireEvent.click(screen.getByRole('button', { name: '독자 질문 검토하기' }));
    return fixture;
  }

  it('작성하던 질문이 있을 때만 다른 질문 목록으로 바꾸거나 화면을 떠나기 전에 묻는다', async () => {
    const prompt = '저장하지 않은 입력을 버릴까요?';
    const fixture = await openInbox();
    const first = await fixture.take('MagazineQuestionInbox');
    await flush(() => first.resolve(inbox(true, question)));
    expect(blocksLeaving()).toBe(false);

    fireEvent.change(publicQuestion(), { target: { value: '다듬던 질문' } });
    expect(blocksLeaving()).toBe(true);
    const link = document.body.appendChild(document.createElement('a'));
    link.href = '/products';
    fireEvent.click(link);
    link.remove();
    answerDiscard('계속 수정', '저장하지 않고 나갈까요?');

    for (const name of ['다음 질문', '독자 질문 닫기']) {
      fireEvent.click(screen.getByRole('button', { name }));
      answerDiscard('계속 수정', prompt);
      expect(publicQuestion().value).toBe('다듬던 질문');
    }

    fireEvent.change(screen.getByLabelText('발행한 답변 글의 주소'), { target: { value: 'answer' } });
    fireEvent.click(screen.getByRole('button', { name: '답변 글 연결' }));
    const review = await fixture.take('ReviewReaderQuestion');
    await flush(() => review.resolve({ reviewMagazineQuestion: true }));
    const reloaded = await fixture.take('MagazineQuestionInbox');
    await flush(() =>
      reloaded.resolve(inbox(true, { ...question, publicQuestion: '다듬던 질문', answerSlug: 'answer', revision: 1 }))
    );
    await screen.findByText('연결됨 · answer');
    expect(blocksLeaving()).toBe(false);

    fireEvent.change(publicQuestion(), { target: { value: '버릴 질문' } });
    fireEvent.click(screen.getByRole('button', { name: '다음 질문' }));
    answerDiscard('변경 내용 버리기', prompt);
    const next = await fixture.take('MagazineQuestionInbox');
    expect(next.variables).toMatchObject({ before: 'question-2' });
    await flush(() => next.resolve(inbox(false, { ...question, id: 'question-1' })));
    expect(publicQuestion().value).toBe('');
    expect(blocksLeaving()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '독자 질문 닫기' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByLabelText('공개할 질문')).toBeNull();
  });

  describe('질문 두 개를 함께 편집할 때', () => {
    const second = { ...question, id: 'question-1', question: '두 번째 원문' };
    const form = (original: string) => within(screen.getByText(original).closest('form')!);
    const field = (original: string, label: string) => form(original).getByLabelText<HTMLInputElement>(label);
    const fill = (original: string, publicQuestion: string, answerSlug: string) => {
      fireEvent.change(field(original, '공개할 질문'), { target: { value: publicQuestion } });
      fireEvent.change(field(original, '발행한 답변 글의 주소'), { target: { value: answerSlug } });
    };
    const submit = (original: string) =>
      form(original).getByRole<HTMLButtonElement>('button', { name: /^(답변 글 연결|연결 수정)$/ });
    const reload = () => fireEvent.click(screen.getByRole('button', { name: '최신 목록 불러오기' }));

    async function saveFirst() {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, question, second)));
      fill('비공개 원문', ' 첫 질문 ', 'first-answer');
      fill('두 번째 원문', '두 번째 질문', 'second-answer');
      fireEvent.click(submit('비공개 원문'));
      const review = await fixture.take('ReviewReaderQuestion');
      await flush(() => review.resolve({ reviewMagazineQuestion: true }));
      return { fixture, reloaded: await fixture.take('MagazineQuestionInbox') };
    }
    const savedFirst = { ...question, publicQuestion: '첫 질문', answerSlug: 'first-answer', revision: 1 };

    it('하나를 저장한 뒤 목록을 못 불러와도 나머지 입력을 남기고 저장한 질문만 다음 버전으로 고친다', async () => {
      const { fixture, reloaded } = await saveFirst();
      await flush(reloaded.fail);

      expect((await screen.findByRole('alert')).textContent).toContain('최신 목록을 불러오지 못했습니다.');
      expect(form('비공개 원문').getByText('연결됨 · first-answer')).toBeTruthy();
      expect(form('비공개 원문').getByText('저장했습니다.')).toBeTruthy();
      expect(field('두 번째 원문', '공개할 질문').value).toBe('두 번째 질문');
      expect(field('두 번째 원문', '발행한 답변 글의 주소').value).toBe('second-answer');
      expect(blocksLeaving()).toBe(true);

      fireEvent.click(submit('두 번째 원문'));
      const secondReview = await fixture.take('ReviewReaderQuestion');
      expect(secondReview.variables.input).toMatchObject({ id: 'question-1', expectedRevision: 0 });
      await flush(() => secondReview.resolve({ reviewMagazineQuestion: true }));
      await flush((await fixture.take('MagazineQuestionInbox')).fail);
      expect(blocksLeaving()).toBe(false);

      fill('비공개 원문', '다시 고친 첫 질문', 'first-answer');
      fireEvent.click(submit('비공개 원문'));
      expect((await fixture.take('ReviewReaderQuestion')).variables.input).toEqual({
        id: 'question-2',
        expectedRevision: 1,
        publicQuestion: '다시 고친 첫 질문',
        answerSlug: 'first-answer',
      });
    });

    it('다른 관리자가 바꾼 질문은 두 내용을 보여 주고, 고르기 전에는 저장하지 않는다', async () => {
      const { fixture, reloaded } = await saveFirst();
      const changed = { ...second, publicQuestion: '먼저 저장된 질문', answerSlug: 'other-answer', revision: 4 };
      await flush(() => reloaded.resolve(inbox(false, savedFirst, changed)));

      const choice = (label: string) => within(form('두 번째 원문').getByRole('group', { name: `${label} 충돌` }));
      expect(choice('공개할 질문').getByText('먼저 저장된 질문')).toBeTruthy();
      expect(choice('공개할 질문').getByText('두 번째 질문')).toBeTruthy();
      expect(submit('두 번째 원문').disabled).toBe(true);
      expect(form('두 번째 원문').getByRole<HTMLButtonElement>('button', { name: '연결 해제' }).disabled).toBe(true);
      expect(form('비공개 원문').queryByRole('group')).toBeNull();
      fireEvent.submit(submit('두 번째 원문').closest('form')!);
      expect(fixture.requests).toHaveLength(0);

      fireEvent.click(choice('공개할 질문').getByRole('button', { name: '내 입력 유지' }));
      expect(submit('두 번째 원문').disabled).toBe(true);
      fireEvent.click(choice('발행한 답변 글의 주소').getByRole('button', { name: '최신 값 사용' }));
      fireEvent.click(submit('두 번째 원문'));
      expect((await fixture.take('ReviewReaderQuestion')).variables.input).toEqual({
        id: 'question-1',
        expectedRevision: 4,
        publicQuestion: '두 번째 질문',
        answerSlug: 'other-answer',
      });
    });

    it('답변 글의 주소만 바뀌었으면 고치던 문구를 남기고 새 주소로 저장한다', async () => {
      const fixture = await openInbox();
      const linked = { ...question, publicQuestion: '공개 질문', answerSlug: 'old-answer', revision: 3 };
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, linked, second)));
      fireEvent.change(field('비공개 원문', '공개할 질문'), { target: { value: '고친 공개 질문' } });
      fill('두 번째 원문', '두 번째 질문', 'second-answer');
      fireEvent.click(submit('두 번째 원문'));
      const review = await fixture.take('ReviewReaderQuestion');
      await flush(() => review.resolve({ reviewMagazineQuestion: true }));
      const reloaded = await fixture.take('MagazineQuestionInbox');
      const savedSecond = { ...second, publicQuestion: '두 번째 질문', answerSlug: 'second-answer', revision: 1 };
      await flush(() => reloaded.resolve(inbox(false, { ...linked, answerSlug: 'new-answer' }, savedSecond)));

      await form('비공개 원문').findByText('연결됨 · new-answer');
      expect(form('비공개 원문').queryByRole('status')).toBeNull();
      expect(form('두 번째 원문').getByText('저장했습니다.')).toBeTruthy();
      fireEvent.click(submit('비공개 원문'));
      expect((await fixture.take('ReviewReaderQuestion')).variables.input).toEqual({
        id: 'question-2',
        expectedRevision: 3,
        publicQuestion: '고친 공개 질문',
        answerSlug: 'new-answer',
      });
    });

    it('바로 저장하다 충돌하면 두 내용을 비교해 최신 버전으로 저장하고, 다른 질문의 입력은 그대로 둔다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, question, second)));
      fill('비공개 원문', '첫 질문', 'first-answer');
      fill('두 번째 원문', '두 번째 질문', 'second-answer');
      fireEvent.click(submit('비공개 원문'));
      const review = await fixture.take('ReviewReaderQuestion');
      await flush(review.conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      expect(field('비공개 원문', '공개할 질문').disabled).toBe(true);
      const changed = { ...question, publicQuestion: '먼저 저장된 질문', answerSlug: 'first-answer', revision: 2 };
      await flush(() => latest.resolve(inbox(false, changed, second)));

      const choice = within(await form('비공개 원문').findByRole('group', { name: '공개할 질문 충돌' }));
      expect(choice.getByText('먼저 저장된 질문')).toBeTruthy();
      expect(choice.getByText('첫 질문')).toBeTruthy();
      expect(form('비공개 원문').getByRole('status').textContent).toContain('저장하지 않았습니다.');
      expect(form('비공개 원문').queryByRole('alert')).toBeNull();
      expect(submit('비공개 원문').disabled).toBe(true);
      expect(field('두 번째 원문', '공개할 질문').value).toBe('두 번째 질문');
      expect(field('두 번째 원문', '발행한 답변 글의 주소').value).toBe('second-answer');
      expect(submit('두 번째 원문').disabled).toBe(false);

      fireEvent.click(choice.getByRole('button', { name: '내 입력 유지' }));
      fireEvent.click(submit('비공개 원문'));
      expect((await fixture.take('ReviewReaderQuestion')).variables.input).toEqual({
        id: 'question-2',
        expectedRevision: 2,
        publicQuestion: '첫 질문',
        answerSlug: 'first-answer',
      });
    });

    it('목록을 다시 읽는 중에 다른 질문이 충돌하면 그 뒤에 새로 읽은 내용과 비교한다', async () => {
      const { fixture, reloaded } = await saveFirst();
      fireEvent.click(submit('두 번째 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => reloaded.resolve(inbox(false, savedFirst, second)));
      expect(form('두 번째 원문').queryByRole('alert')).toBeNull();
      const changed = { ...second, publicQuestion: '먼저 저장된 질문', answerSlug: 'second-answer', revision: 2 };
      await flush(() => latest.resolve(inbox(false, savedFirst, changed)));

      const choice = within(await form('두 번째 원문').findByRole('group', { name: '공개할 질문 충돌' }));
      expect(choice.getByText('먼저 저장된 질문')).toBeTruthy();
      expect(form('두 번째 원문').getByRole('status').textContent).toContain('저장하지 않았습니다.');
      expect(form('두 번째 원문').queryByRole('alert')).toBeNull();
    });

    it('고치지 않은 질문의 연결 해제가 충돌하면 최신 내용으로 바꾸고 해제하지 않았다고 알린다', async () => {
      const fixture = await openInbox();
      const linked = { ...question, publicQuestion: '공개 질문', answerSlug: 'old-answer', revision: 1 };
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, linked)));
      fireEvent.click(screen.getByRole('button', { name: '연결 해제' }));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(false, { ...linked, answerSlug: 'new-answer', revision: 2 })));

      await form('비공개 원문').findByText('연결됨 · new-answer');
      expect(form('비공개 원문').getByRole('status').textContent).toContain('저장하지 않았습니다.');
      expect(blocksLeaving()).toBe(false);
    });

    const third = { ...question, id: 'question-0', question: '세 번째 원문' };
    const newer = { ...question, id: 'question-9', question: '새 원문' };

    it('충돌한 질문이 새 질문에 밀려 있으면 뒤쪽 목록에서 찾아 비교하고 최신 버전으로 저장한다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(true, question, second)));
      fill('두 번째 원문', '두 번째 질문', 'second-answer');
      fireEvent.click(submit('두 번째 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(true, newer, question)));
      const older = await fixture.take('MagazineQuestionInbox');
      expect(older.variables).toMatchObject({ before: 'question-2' });
      const changed = { ...second, publicQuestion: '먼저 저장된 질문', answerSlug: 'second-answer', revision: 2 };
      await flush(() => older.resolve(inbox(false, changed, third)));

      const choice = within(await form('두 번째 원문').findByRole('group', { name: '공개할 질문 충돌' }));
      expect(choice.getByText('먼저 저장된 질문')).toBeTruthy();
      expect(form('두 번째 원문').getByRole('status').textContent).toContain('저장하지 않았습니다.');
      expect(screen.queryByText('세 번째 원문')).toBeNull();
      expect(fixture.requests).toHaveLength(0);
      fireEvent.click(choice.getByRole('button', { name: '내 입력 유지' }));
      fireEvent.click(submit('두 번째 원문'));
      expect((await fixture.take('ReviewReaderQuestion')).variables.input).toEqual({
        id: 'question-1',
        expectedRevision: 2,
        publicQuestion: '두 번째 질문',
        answerSlug: 'second-answer',
      });
    });

    it('고치지 않은 질문의 연결 해제가 충돌하고 그 질문이 밀려나도 최신 내용과 해제하지 않은 사실을 보여 준다', async () => {
      const fixture = await openInbox();
      const linked = { ...second, publicQuestion: '공개 질문', answerSlug: 'old-answer', revision: 1 };
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(true, question, linked)));
      fireEvent.click(screen.getByRole('button', { name: '연결 해제' }));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(true, newer, question)));
      expect(screen.getByText('두 번째 원문')).toBeTruthy();
      const older = await fixture.take('MagazineQuestionInbox');
      await flush(() => older.resolve(inbox(false, { ...linked, answerSlug: 'new-answer', revision: 2 })));

      await form('두 번째 원문').findByText('연결됨 · new-answer');
      expect(form('두 번째 원문').getByRole('status').textContent).toContain('저장하지 않았습니다.');
      expect(blocksLeaving()).toBe(false);

      reload();
      const reloaded = await fixture.take('MagazineQuestionInbox');
      await flush(() => reloaded.resolve(inbox(true, { ...newer, id: 'question-10' }, newer)));
      expect(form('두 번째 원문').getByRole('status').textContent).toContain('저장하지 않았습니다.');
    });

    it('충돌한 질문을 정해진 횟수 안에 찾지 못하면 찾지 못했다고 알리고 입력을 남긴다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(true, question)));
      fill('비공개 원문', '첫 질문', 'first-answer');
      fireEvent.click(submit('비공개 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      let reads = 0;
      while (!form('비공개 원문').queryByRole('alert')) {
        const page = await fixture.take('MagazineQuestionInbox');
        reads += 1;
        expect(reads).toBeLessThan(20);
        await flush(() => page.resolve(inbox(true, { ...newer, id: `question-9${reads}` })));
      }

      expect(reads).toBeGreaterThan(1);
      expect(form('비공개 원문').getByRole('alert').textContent).toContain('이 질문을 찾지 못했습니다.');
      expect(field('비공개 원문', '공개할 질문').value).toBe('첫 질문');
      expect(field('비공개 원문', '공개할 질문').disabled).toBe(false);
      expect(fixture.requests).toHaveLength(0);
    });

    it.each([
      { action: '저장', button: '연결 수정', answerSlug: 'new-answer' },
      { action: '연결 해제', button: '연결 해제', answerSlug: null },
    ])(
      '응답을 받지 못한 $action을 다시 눌러도 이미 반영돼 있으면 저장했다고 알린다',
      async ({ button, answerSlug }) => {
        const fixture = await openInbox();
        const linked = { ...question, publicQuestion: '공개 질문', answerSlug: 'old-answer', revision: 1 };
        const list = await fixture.take('MagazineQuestionInbox');
        await flush(() => list.resolve(inbox(false, linked)));
        fill('비공개 원문', ' 고친 질문 ', answerSlug ?? 'old-answer');
        const press = () => fireEvent.click(form('비공개 원문').getByRole('button', { name: button }));
        press();
        await flush((await fixture.take('ReviewReaderQuestion')).fail);
        press();
        await flush((await fixture.take('ReviewReaderQuestion')).conflict);
        const latest = await fixture.take('MagazineQuestionInbox');
        await flush(() =>
          latest.resolve(inbox(false, { ...linked, publicQuestion: '고친 질문', answerSlug, revision: 2 }))
        );

        await form('비공개 원문').findByText('저장했습니다.');
        expect(form('비공개 원문').queryByRole('group')).toBeNull();
        expect(form('비공개 원문').queryByRole('alert')).toBeNull();
        expect(field('비공개 원문', '공개할 질문').value).toBe('고친 질문');
        expect(blocksLeaving()).toBe(false);
      }
    );

    it('앞뒤 공백만 다른 입력은 최신 내용과 충돌한 것으로 보지 않는다', async () => {
      const { fixture, reloaded } = await saveFirst();
      await flush(() => reloaded.resolve(inbox(false, savedFirst, second)));
      fill('두 번째 원문', ' 두 번째 질문 ', 'second-answer');
      reload();
      const latest = await fixture.take('MagazineQuestionInbox');
      const changed = { ...second, publicQuestion: '두 번째 질문', answerSlug: 'second-answer', revision: 1 };
      await flush(() => latest.resolve(inbox(false, savedFirst, changed)));

      await form('두 번째 원문').findByText('연결됨 · second-answer');
      expect(form('두 번째 원문').queryByRole('group')).toBeNull();
      expect(form('두 번째 원문').queryByRole('status')).toBeNull();
      expect(blocksLeaving()).toBe(false);
    });

    it('둘째 페이지를 다시 읽지 못하면 입력을 남긴 채 같은 페이지를 다시 시도한다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(true, question)));
      expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '다음 질문' }));
      const next = await fixture.take('MagazineQuestionInbox');
      await flush(() => next.resolve(inbox(false, second, third)));
      fill('두 번째 원문', '두 번째 질문', 'second-answer');
      fill('세 번째 원문', '세 번째 질문', 'third-answer');
      fireEvent.click(submit('두 번째 원문'));
      const review = await fixture.take('ReviewReaderQuestion');
      await flush(() => review.resolve({ reviewMagazineQuestion: true }));
      await flush((await fixture.take('MagazineQuestionInbox')).fail);

      fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      const retried = await fixture.take('MagazineQuestionInbox');
      expect(retried.variables).toMatchObject({ before: 'question-2' });
      const savedSecond = { ...second, publicQuestion: '두 번째 질문', answerSlug: 'second-answer', revision: 1 };
      await flush(() => retried.resolve(inbox(false, savedSecond, third)));
      await waitFor(() => expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull());
      expect(field('세 번째 원문', '공개할 질문').value).toBe('세 번째 질문');
      expect(field('세 번째 원문', '발행한 답변 글의 주소').value).toBe('third-answer');
    });

    it('둘째 페이지에서 저장 요청이 실패하면 입력을 버리게 되는 첫 목록 대신 같은 버튼으로 확인하게 한다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(true, question)));
      fireEvent.click(screen.getByRole('button', { name: '다음 질문' }));
      const next = await fixture.take('MagazineQuestionInbox');
      await flush(() => next.resolve(inbox(false, second)));
      fill('두 번째 원문', '두 번째 질문', 'second-answer');
      fireEvent.click(submit('두 번째 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).fail);

      const alert = form('두 번째 원문').getByRole('alert');
      expect(alert.textContent).toContain('연결 상태를 확인하지 못했습니다.');
      expect(alert.textContent).toContain('같은 버튼을 다시 누르면');
      expect(alert.textContent).not.toContain('최신 목록을 불러와');

      fireEvent.click(submit('두 번째 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      expect(latest.variables).toMatchObject({ before: 'question-2' });
      const saved = { ...second, publicQuestion: '두 번째 질문', answerSlug: 'second-answer', revision: 1 };
      await flush(() => latest.resolve(inbox(false, saved)));
      await form('두 번째 원문').findByText('저장했습니다.');
    });

    it('답변 주소로 같은 글을 넣어 거절되면 다른 관리자가 바꿨다고 하지 않고 주소를 확인하게 한다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, question)));
      fill('비공개 원문', '첫 질문', 'same-magazine');
      fireEvent.click(submit('비공개 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(false, question)));

      const alert = await form('비공개 원문').findByRole('alert');
      expect(alert.textContent).toContain('다른 발행 글의 주소인지 확인하고');
      expect(form('비공개 원문').queryByRole('status')).toBeNull();
      expect(field('비공개 원문', '발행한 답변 글의 주소').value).toBe('same-magazine');
      expect(submit('비공개 원문').disabled).toBe(false);
    });

    it('충돌 뒤 목록도 못 불러오면 두 오류를 알리고 작성하던 입력을 남긴다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, question)));
      fill('비공개 원문', '첫 질문', 'first-answer');
      fireEvent.click(submit('비공개 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      await flush((await fixture.take('MagazineQuestionInbox')).fail);

      await form('비공개 원문').findByRole('alert');
      expect(screen.getAllByRole('alert')).toHaveLength(2);
      expect(field('비공개 원문', '공개할 질문').value).toBe('첫 질문');
      expect(field('비공개 원문', '공개할 질문').disabled).toBe(false);
    });

    it.each([
      { result: '이 질문이 먼저 바뀌었으면 해제하지 않았다고', answerSlug: 'new-answer', text: '저장하지 않았습니다.' },
      { result: '이미 해제돼 있으면 저장했다고', answerSlug: null, text: '저장했습니다.' },
    ])('연결 해제가 충돌한 뒤 못 읽은 목록을 다시 불러와 $result 알린다', async ({ answerSlug, text }) => {
      const fixture = await openInbox();
      const linked = { ...question, publicQuestion: '공개 질문', answerSlug: 'old-answer', revision: 1 };
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, linked)));
      fireEvent.click(screen.getByRole('button', { name: '연결 해제' }));
      await flush((await fixture.take('ReviewReaderQuestion')).conflict);
      await flush((await fixture.take('MagazineQuestionInbox')).fail);
      expect((await form('비공개 원문').findByRole('alert')).textContent).toContain('저장하지 않았습니다.');

      reload();
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(false, { ...linked, answerSlug, revision: 2 })));

      await form('비공개 원문').findByText(answerSlug ? '연결됨 · new-answer' : '검토 대기');
      expect(form('비공개 원문').getByRole('status').textContent).toContain(text);
    });

    it('응답을 받지 못한 저장이 반영돼 있으면 다시 불러와도 다른 관리자가 바꿨다고 알리지 않는다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(false, question)));
      fill('비공개 원문', '첫 질문', 'first-answer');
      fireEvent.click(submit('비공개 원문'));
      await flush((await fixture.take('ReviewReaderQuestion')).fail);
      expect(fixture.requests).toHaveLength(0);
      reload();
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(false, savedFirst)));

      await form('비공개 원문').findByText('연결됨 · first-answer');
      expect(form('비공개 원문').queryByRole('status')).toBeNull();
      expect(form('비공개 원문').queryByRole('alert')).toBeNull();
      expect(blocksLeaving()).toBe(false);
    });

    it('저장 뒤 못 불러온 목록을 다시 불러오면 묻지 않고, 그사이 바뀐 질문을 작성하던 입력과 비교한다', async () => {
      const { fixture, reloaded } = await saveFirst();
      await flush(reloaded.fail);
      await screen.findByRole('alert');
      reload();
      expect(screen.queryByRole('dialog')).toBeNull();
      const latest = await fixture.take('MagazineQuestionInbox');
      const changed = { ...second, publicQuestion: '먼저 저장된 질문', revision: 3 };
      await flush(() => latest.resolve(inbox(false, savedFirst, changed)));

      const choice = within(await form('두 번째 원문').findByRole('group', { name: '공개할 질문 충돌' }));
      expect(choice.getByText('먼저 저장된 질문')).toBeTruthy();
      expect(choice.getByText('두 번째 질문')).toBeTruthy();
      expect(field('두 번째 원문', '발행한 답변 글의 주소').value).toBe('second-answer');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(blocksLeaving()).toBe(true);
    });

    it('다시 읽은 목록에서 밀려난 질문도 작성하던 입력을 남기고, 질문함을 닫을 때만 버릴지 묻는다', async () => {
      const { fixture, reloaded } = await saveFirst();
      await flush(() => reloaded.resolve(inbox(true, savedFirst)));
      expect(field('두 번째 원문', '공개할 질문').value).toBe('두 번째 질문');

      reload();
      expect(screen.queryByRole('dialog')).toBeNull();
      const latest = await fixture.take('MagazineQuestionInbox');
      await flush(() => latest.resolve(inbox(true, savedFirst)));
      expect(field('두 번째 원문', '공개할 질문').value).toBe('두 번째 질문');

      fireEvent.click(screen.getByRole('button', { name: '독자 질문 닫기' }));
      answerDiscard('변경 내용 버리기', '저장하지 않은 입력을 버릴까요?');
      expect(blocksLeaving()).toBe(false);
    });

    it('초안을 버리고 옮긴 페이지를 못 불러온 뒤에는 작성하던 내용이 남아 있다고 알리지 않는다', async () => {
      const fixture = await openInbox();
      const list = await fixture.take('MagazineQuestionInbox');
      await flush(() => list.resolve(inbox(true, question, second)));
      fill('비공개 원문', '버릴 질문', 'first-answer');
      fireEvent.click(screen.getByRole('button', { name: '다음 질문' }));
      answerDiscard('변경 내용 버리기', '저장하지 않은 입력을 버릴까요?');
      await flush((await fixture.take('MagazineQuestionInbox')).fail);
      expect((await screen.findByRole('alert')).textContent).toBe('질문을 불러오지 못했습니다.');

      fireEvent.click(screen.getByRole('button', { name: '이전 질문' }));
      await flush((await fixture.take('MagazineQuestionInbox')).fail);
      expect((await screen.findByRole('alert')).textContent).toBe('질문을 불러오지 못했습니다.');
      expect(screen.queryByDisplayValue('버릴 질문')).toBeNull();
    });
  });

  it('연결을 해제해도 다듬은 질문을 남겨 다른 답변 글에 바로 연결한다', async () => {
    const fixture = await openInbox();
    const linked = { ...question, publicQuestion: '다듬은 질문', answerSlug: 'wrong-answer', revision: 1 };
    const list = await fixture.take('MagazineQuestionInbox');
    await flush(() => list.resolve(inbox(false, linked)));
    const unlink = () => fireEvent.click(screen.getByRole('button', { name: '연결 해제' }));

    unlink();
    const rejected = await fixture.take('ReviewReaderQuestion');
    await flush(rejected.fail);
    expect(screen.getByRole('alert').textContent).toContain('연결 상태를 확인하지 못했습니다.');
    expect(publicQuestion().value).toBe('다듬은 질문');
    expect(screen.getByText('연결됨 · wrong-answer')).toBeTruthy();
    expect(fixture.requests).toHaveLength(0);

    fireEvent.change(publicQuestion(), { target: { value: ' 한 번 더 다듬은 질문 ' } });
    unlink();
    const review = await fixture.take('ReviewReaderQuestion');
    expect(review.variables.input).toEqual({
      id: 'question-2',
      expectedRevision: 1,
      publicQuestion: '한 번 더 다듬은 질문',
      answerSlug: null,
    });
    await flush(() => review.resolve({ reviewMagazineQuestion: true }));
    const reloaded = await fixture.take('MagazineQuestionInbox');
    await flush(() =>
      reloaded.resolve(
        inbox(false, { ...question, publicQuestion: '한 번 더 다듬은 질문', answerSlug: null, revision: 2 })
      )
    );
    await screen.findByText('검토 대기');
    expect(publicQuestion().value).toBe('한 번 더 다듬은 질문');
    expect(screen.queryByRole('button', { name: '연결 해제' })).toBeNull();

    fireEvent.change(screen.getByLabelText('발행한 답변 글의 주소'), { target: { value: 'right-answer' } });
    fireEvent.click(screen.getByRole('button', { name: '답변 글 연결' }));
    expect((await fixture.take('ReviewReaderQuestion')).variables.input).toEqual({
      id: 'question-2',
      expectedRevision: 2,
      publicQuestion: '한 번 더 다듬은 질문',
      answerSlug: 'right-answer',
    });
  });

  it('질문을 받은 글을 답변으로 고르면 다른 글을 고르라고 알리고 입력을 남긴다', async () => {
    const message = '질문을 받은 글은 답변으로 연결할 수 없습니다. 다른 발행 글의 주소를 입력해 주세요.';
    const fixture = await openInbox();
    const list = await fixture.take('MagazineQuestionInbox');
    await flush(() => list.resolve(inbox(false, question)));
    fireEvent.change(publicQuestion(), { target: { value: '다듬던 질문' } });
    const answer = screen.getByLabelText<HTMLInputElement>('발행한 답변 글의 주소');
    fireEvent.change(answer, { target: { value: 'sample-magazine' } });
    fireEvent.click(screen.getByRole('button', { name: '답변 글 연결' }));
    const review = await fixture.take('ReviewReaderQuestion');
    await flush(() => review.reject(message));

    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(publicQuestion().value).toBe('다듬던 질문');
    expect(answer.value).toBe('sample-magazine');

    fireEvent.click(screen.getByRole('button', { name: '최신 목록 불러오기' }));
    const pushedOff = await fixture.take('MagazineQuestionInbox');
    await flush(() => pushedOff.resolve(inbox(false)));
    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(answer.value).toBe('sample-magazine');
  });
});
