// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { waitForEditorTeardown } from '@darun/utils-vitest-config/testing';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Editor as CoreEditor } from '@tiptap/core';
import React from 'react';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { MagazineEditSection } from '../features/magazines/MagazineEditSection/MagazineEditSection';

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('@darun/utils-image-upload', () => ({
  useImageUpload: () => ({ upload }),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
  useRouter: () => ({ refresh: vi.fn() }),
}));
const clients: ApolloClient[] = [];
afterAll(waitForEditorTeardown);
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
  vi.clearAllMocks();
});

it.each(['success', 'reject', 'empty'] as const)(
  'waits for actual image upload %s before allowing save',
  async outcome => {
    let finish!: (url: string) => void;
    let reject!: (error: Error) => void;
    upload.mockImplementation(
      () =>
        new Promise<string>((resolve, fail) => {
          finish = resolve;
          reject = fail;
        })
    );
    const writes: Record<string, unknown>[] = [];
    const magazine = {
      __typename: 'Magazine',
      seriesSettings: { name: null, position: null },
      adminProductReferences: [],
      id: 'image-draft',
      revision: 0,
      slug: 'image-draft',
      title: '이미지 초안',
      summary: '',
      content: '<p>이미지를 포함할 본문</p>',
      backgroundImageUrl: '',
      publishedAt: null,
    };
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: new ApolloLink(
        operation =>
          new Observable(observer => {
            if (operation.operationName === 'MagazineOnAdminEditor')
              observer.next({ data: { tempMagazineBySlug: magazine } });
            else {
              writes.push(operation.variables);
              observer.next({
                data: {
                  editMagazine: {
                    magazine: { ...magazine, ...operation.variables.input },
                  },
                },
              });
            }
            observer.complete();
          })
      ),
    });
    clients.push(client);
    const view = render(
      <ApolloProvider client={client}>
        <MagazineEditSection slug="image-draft" />
      </ApolloProvider>
    );
    await screen.findByDisplayValue('이미지 초안');
    await waitFor(() => expect(view.container.querySelector('.ProseMirror')).toBeTruthy());
    fireEvent.change(screen.getByRole('region', { name: '본문' }).querySelector('input[type=file]')!, {
      target: {
        files: [new File(['synthetic'], 'figure.png', { type: 'image/png' })],
      },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '장식용 이미지' }));
    fireEvent.click(screen.getByRole('button', { name: '이미지 삽입' }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('한 줄 요약'), { target: { value: '업로드 중 작성한 요약' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '발행' }).disabled).toBe(true);
    fireEvent.submit(screen.getByLabelText('글 제목').closest('form')!);
    expect(writes).toHaveLength(0);
    await act(async () => {
      if (outcome === 'reject') reject(new Error('synthetic upload failure'));
      else finish(outcome === 'success' ? 'https://fixture.invalid/figure.png' : '');
    });
    if (outcome === 'success')
      await waitFor(() =>
        expect(view.container.querySelector('.ProseMirror img')?.getAttribute('src')).toBe(
          'https://fixture.invalid/figure.png'
        )
      );
    else {
      expect(view.container.querySelector('.ProseMirror img')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '이미지 편집 취소' }));
    }
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      slug: 'image-draft',
      input: {
        expectedRevision: 0,
        title: '이미지 초안',
        summary: '업로드 중 작성한 요약',
        content:
          outcome === 'success'
            ? expect.stringContaining('<img src="https://fixture.invalid/figure.png" alt="">')
            : '<p>이미지를 포함할 본문</p>',
      },
    });
  }
);

function publishedEditor(content: string, ids: string[] = []) {
  let magazine = {
    __typename: 'Magazine',
    seriesSettings: { name: null, position: null },
    adminProductReferences: ids.map(productId => ({ productId, name: '동명', isPublished: true })),
    id: 'published-sections',
    revision: 3,
    slug: 'published-sections',
    title: '발행 기사',
    summary: '',
    content,
    backgroundImageUrl: '',
    publishedAt: '2026-10-20T12:00:00.000Z',
  };
  const writes: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'MagazineOnAdminEditor') {
            observer.next({ data: { tempMagazineBySlug: magazine } });
          } else {
            const input = operation.variables.input as { expectedRevision: number; content: string };
            expect(input.expectedRevision).toBe(magazine.revision);
            writes.push(input.content);
            magazine = { ...magazine, revision: magazine.revision + 1, content: input.content };
            observer.next({ data: { editMagazine: { magazine } } });
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);

  const show = () =>
    render(
      <ApolloProvider client={client}>
        <MagazineEditSection slug="published-sections" />
      </ApolloProvider>
    );
  return { show, writes };
}

it.each(['링크', '캡션'] as const)(
  '본문의 %s 입력을 적용하거나 취소하기 전에는 매거진을 저장하지 않는다',
  async kind => {
    const { show, writes } = publishedEditor(
      '<img src="/screen.png"><p>먼저 <a href="https://example.com/old">안내</a>를 읽으세요.</p>'
    );
    const view = show();
    const { editor } = await waitFor(() => {
      const node = view.container.querySelector<HTMLDivElement & { editor: CoreEditor }>('.ProseMirror');
      if (!node) throw new Error('Editor did not mount');
      return node;
    });
    fireEvent.change(screen.getByLabelText('한 줄 요약'), { target: { value: '새 요약' } });
    act(() => {
      if (kind === '링크') editor.commands.setTextSelection(6);
      else editor.commands.setNodeSelection(0);
    });
    const fields =
      kind === '링크'
        ? { open: '본문 링크 편집', label: '표시 문구', apply: '링크 적용' }
        : { open: '이미지 캡션·출처 편집', label: '캡션', apply: '캡션·출처 적용' };
    fireEvent.click(screen.getByRole('button', { name: fields.open }));
    fireEvent.change(screen.getByLabelText(fields.label), { target: { value: '새로 쓴 문구' } });

    expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);
    fireEvent.submit(screen.getByLabelText('글 제목').closest('form')!);
    await act(async () => {});
    expect(writes).toEqual([]);
    expect(screen.getByLabelText(fields.label)).toHaveProperty('value', '새로 쓴 문구');
    expect(screen.getByText(/적용하거나 취소/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: fields.apply }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('매거진을 저장했습니다.');
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain('새로 쓴 문구');
  }
);

it('saves and reopens distinct service links alongside an external link and table', async () => {
  const marker = (id: string) =>
    '#darun-product-' +
    createHash('sha256')
      .update(JSON.stringify(['published-sections', id]))
      .digest('hex');
  const { show, writes } = publishedEditor(
    '<p>동명과 동명 <a href="https://example.org/">출처</a></p><p><a href="#darun-product-setup">이동</a></p><h2 id="darun-product-setup">설정</h2><table><tbody><tr><td><p>표</p></td></tr></tbody></table>',
    ['a', 'b']
  );
  const view = show();
  const editor = await waitFor(() => {
    const node = view.container.querySelector<HTMLDivElement & { editor: CoreEditor }>('.ProseMirror');
    if (!node) throw new Error('Editor did not mount');
    return node.editor;
  });
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });
  for (const [from, id] of [
    [1, 'b'],
    [5, 'a'],
  ] as const) {
    act(() => void editor.commands.setTextSelection({ from, to: from + 2 }));
    fireEvent.click(screen.getByRole('button', { name: '본문 링크 편집' }));
    fireEvent.change(screen.getByRole('combobox', { name: /연결 대상/ }), {
      target: { value: marker(id) },
    });
    fireEvent.click(screen.getByRole('button', { name: '링크 적용' }));
  }
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('매거진을 저장했습니다.');
  view.unmount();
  const reopened = show();
  for (const root of [
    new DOMParser().parseFromString(writes[0], 'text/html'),
    await waitFor(() => {
      const body = reopened.container.querySelector('.ProseMirror');
      if (!body) throw new Error('Editor did not reopen');
      return body;
    }),
  ]) {
    expect([...root.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')])).toEqual([
      ['동명', marker('b')],
      ['동명', marker('a')],
      ['출처', 'https://example.org/'],
      ['이동', '#darun-product-setup'],
    ]);
    expect(root.querySelector('h2#darun-product-setup')?.textContent).toBe('설정');
    expect(root.querySelector('td')?.textContent).toBe('표');
  }
});

it('keeps an existing mention when editing its text after the service was removed', async () => {
  const href = '#darun-product-' + 'a'.repeat(64);
  const { show, writes } = publishedEditor(`<p><a href="${href}">이전 이름</a></p>`);
  const view = show();
  const link = await screen.findByText('이전 이름');
  const editor = (link.closest('.ProseMirror') as HTMLElement & { editor: CoreEditor }).editor;
  vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });
  act(() => void editor.commands.setTextSelection(2));
  fireEvent.click(screen.getByRole('button', { name: '본문 링크 편집' }));
  expect(screen.queryByLabelText('링크 주소')).toBeNull();
  fireEvent.change(screen.getByLabelText('표시 문구'), { target: { value: '새 문구' } });
  fireEvent.click(screen.getByRole('button', { name: '링크 적용' }));
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('매거진을 저장했습니다.');
  const saved = new DOMParser().parseFromString(writes[0], 'text/html').querySelector('a');
  expect(saved?.textContent).toBe('새 문구');
  expect(saved?.getAttribute('href')).toBe(href);
  view.unmount();
});

it('keeps published section IDs after inserting a pasted heading and deleting the original', async () => {
  const { show, writes } = publishedEditor(
    '<p>도입</p><svg><foreignObject><h2>공개 본문에서 제외되는 제목</h2></foreignObject></svg>' +
      '<h2>반복 제목</h2><p>첫 절</p><h2>반복 제목</h2><p>둘째 절</p>'
  );
  let view = show();
  const headingIds = (root: ParentNode) =>
    [...root.querySelectorAll('h2')].map(heading => heading.getAttribute('data-section-id'));
  const editorOf = (container: HTMLElement) => {
    const editor = container.querySelector<HTMLDivElement & { editor: CoreEditor }>('.ProseMirror');
    if (!editor) throw new Error('Editor did not mount');
    return editor;
  };
  await waitFor(() =>
    expect(headingIds(editorOf(view.container))).toEqual([
      expect.stringMatching(/^legacy-[a-f0-9]{16}-1$/),
      expect.stringMatching(/^legacy-[a-f0-9]{16}-2$/),
    ])
  );
  const [firstId, secondId] = headingIds(editorOf(view.container));
  expect(view.container.textContent).not.toContain('공개 본문에서 제외되는 제목');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '저장' }).disabled).toBe(true);
  const editor = editorOf(view.container);
  const core = editor.editor;
  vi.spyOn(core.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });
  act(() => void core.commands.setTextSelection(core.state.doc.child(0).nodeSize + 1));
  fireEvent.paste(editor, {
    clipboardData: {
      getData: (type: string) =>
        type === 'text/html' ? `<h2 data-section-id="${secondId}">새 절</h2><p>새 본문</p>` : '',
    },
  });
  const [newId] = headingIds(editor);
  expect(newId).toMatch(/^[a-f0-9-]{36}$/);
  expect(headingIds(editor)).toEqual([newId, firstId, secondId]);

  const startOfHeading = (id: string | null) => {
    let position = 0;
    core.state.doc.forEach((node, pos) => {
      if (node.attrs.sectionId === id) position = pos + 1;
    });
    expect(position).toBeGreaterThan(0);
    return position;
  };
  const from = startOfHeading(firstId);
  const to = startOfHeading(secondId);
  const at = startOfHeading(newId);
  act(() => void core.commands.setTextSelection({ from, to }));
  const positions = vi
    .spyOn(core.view, 'posAtCoords')
    .mockReturnValueOnce({ pos: from, inside: from - 1 })
    .mockReturnValue({ pos: at, inside: at - 1 });
  const dragData = new Map<string, string>();
  const dataTransfer = {
    files: [],
    clearData: () => dragData.clear(),
    getData: (type: string) => dragData.get(type) ?? '',
    setData: (type: string, value: string) => dragData.set(type, value),
  };
  fireEvent.dragStart(editor, { dataTransfer });
  fireEvent.drop(editor, { dataTransfer });
  positions.mockRestore();
  expect(headingIds(editor)).toEqual([firstId, newId, secondId]);

  act(() => {
    core.state.doc.forEach((node, pos) => {
      if (node.attrs.sectionId === firstId) {
        core.commands.deleteRange({ from: pos, to: pos + node.nodeSize });
      }
    });
  });
  expect(headingIds(editor)).toEqual([newId, secondId]);

  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await screen.findByText('매거진을 저장했습니다.');
  const saved = new DOMParser().parseFromString(writes[0], 'text/html');
  expect(headingIds(saved)).toEqual(headingIds(editor));
  view.unmount();
  view = show();
  await waitFor(() => expect(headingIds(editorOf(view.container))).toEqual(headingIds(saved)));
});
