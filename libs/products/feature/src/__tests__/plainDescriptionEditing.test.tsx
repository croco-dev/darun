import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { waitForEditorTeardown } from '@darun/utils-vitest-config/testing';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { EditProductDescription } from '../EditProductDescription';
import { ProductContentDraftEditor } from '../ProductContentDraft';

vi.stubGlobal('crypto', webcrypto);
vi.mock('@darun/utils-image-upload', () => ({ useImageUpload: () => ({ upload: vi.fn() }) }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const plain = '토스는 금융 앱입니다.\n\n[자산]\n+ 계좌를 모아 보는 분\n- 현금만 쓰는 분';
const opened = '<p>토스는 금융 앱입니다.</p><p>[자산]<br>+ 계좌를 모아 보는 분<br>- 현금만 쓰는 분</p>';
const html = '<h2>주요 기능</h2><p>첫 줄 둘째 줄</p><ul><li><p>항목</p></li></ul>';

const clients: ApolloClient[] = [];
afterAll(waitForEditorTeardown);
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

function renderWithApi(children: ReactNode, description: string) {
  const saved: string[] = [];
  let current = description;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const { input } = operation.variables;
          if (input) {
            current = input.description;
            saved.push(current);
          }
          const product = { __typename: 'Product', id: 'product', description: current };
          observer.next({
            data: !input
              ? { tempProductBySlug: product }
              : operation.operationName === 'SaveProductContentDraft'
                ? { saveAdminProductContentDraft: draftOf(current) }
                : { editProduct: { __typename: 'EditProductPayload', product } },
          });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  const view = render(<ApolloProvider client={client}>{children}</ApolloProvider>);
  return { saved, view };
}

const contentOf = (description: string) => ({ name: '토스', summary: '', description, usageConditionsHtml: '' });
const draftOf = (description: string) => ({
  ...contentOf(description),
  draftVersion: '1',
  baseRevision: '1',
  usageConditionsChanged: false,
});

const forms = {
  '바로 수정': { save: '저장', element: () => <EditProductDescription slug="toss" /> },
  '수정본 편집': {
    save: '수정본 저장',
    element: (description: string) => (
      <ProductContentDraftEditor
        state={{
          productId: 'product',
          enabled: true,
          revision: '1',
          current: contentOf(description),
          draft: draftOf(description),
        }}
        slug="toss"
        onDraft={vi.fn()}
        onReload={vi.fn()}
        onBusy={vi.fn()}
        onPublished={vi.fn()}
      />
    ),
  },
};

it.each([
  ['바로 수정', plain, opened],
  ['바로 수정', html, html],
  ['수정본 편집', plain, opened],
  ['수정본 편집', html, html],
] as const)('%s에서 연 소개는 한 글자를 고쳐 저장해도 나머지 줄 구분을 지킨다 (%j)', async (name, stored, expected) => {
  const { save, element } = forms[name];
  const { saved, view } = renderWithApi(element(stored), stored);
  await screen.findByRole('toolbar', { name: '서식 도구 모음' });
  const { editor } = view.container.querySelector<
    HTMLElement & {
      editor: { getHTML: () => string; commands: { insertContentAt: (at: number, text: string) => void } };
    }
  >('.ProseMirror')!;
  expect(editor.getHTML()).toBe(expected);

  act(() => editor.commands.insertContentAt(1, '!'));
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: save })));
  await waitFor(() => expect(saved).toEqual([expected.replace(/^<(\w+)>/, '<$1>!')]));
});

it('줄바꿈으로 쓴 소개를 열기만 하면 고친 것으로 보지 않는다', async () => {
  const { element } = forms['수정본 편집'];
  renderWithApi(element(plain), plain);
  await screen.findByRole('toolbar', { name: '서식 도구 모음' });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: '공개할 변경 검토' }).disabled).toBe(false);
});
