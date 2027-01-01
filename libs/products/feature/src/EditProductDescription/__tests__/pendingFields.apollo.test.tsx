import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { EditProductDescription } from '../EditProductDescription';

vi.stubGlobal('crypto', webcrypto);
vi.mock('@darun/utils-image-upload', () => ({ useImageUpload: () => ({ upload: vi.fn() }) }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

async function openDescription() {
  const saved: string[] = [];
  const product = {
    __typename: 'Product',
    id: 'memo',
    description: '<img src="/screen.png"><p>먼저 <a href="https://example.com/old">안내</a>를 읽으세요.</p>',
  };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'EditProductOnEditProductDescription') {
            product.description = operation.variables.input.description;
            saved.push(product.description);
            observer.next({
              data: { editProduct: { __typename: 'EditProductPayload', product: { ...product } } },
            });
          } else {
            observer.next({ data: { tempProductBySlug: { ...product } } });
          }
          observer.complete();
        })
    ),
  });
  clients.push(client);
  const view = render(
    <ApolloProvider client={client}>
      <EditProductDescription slug="memo" onCancel={vi.fn()} />
    </ApolloProvider>
  );
  await screen.findByRole('toolbar', { name: '서식 도구 모음' });
  const { editor } = view.container.querySelector<
    HTMLElement & {
      editor: { commands: { setTextSelection: (at: number) => void; setNodeSelection: (at: number) => void } };
    }
  >('.ProseMirror')!;
  return {
    saved,
    openFields: (field: PendingField) => {
      act(() => {
        if (field.target === 'link') editor.commands.setTextSelection(6);
        else editor.commands.setNodeSelection(0);
      });
      fireEvent.click(screen.getByRole('button', { name: field.open }));
      fireEvent.change(screen.getByLabelText(field.label), { target: { value: field.value } });
    },
  };
}

const save = () => screen.getByRole<HTMLButtonElement>('button', { name: '저장' });

const pendingFields = [
  {
    target: 'link',
    open: '본문 링크 편집',
    label: '링크 주소',
    value: 'https://example.com/new',
    apply: '링크 적용',
    cancel: '링크 편집 취소',
  },
  {
    target: 'image',
    open: '이미지 캡션·출처 편집',
    label: '캡션',
    value: '첫 화면',
    apply: '캡션·출처 적용',
    cancel: '캡션·출처 편집 취소',
  },
  {
    target: 'image',
    open: '이미지 대체 텍스트 수정',
    label: '대체 텍스트',
    value: '첫 화면',
    apply: '대체 텍스트 적용',
    cancel: '이미지 편집 취소',
  },
] as const;
type PendingField = (typeof pendingFields)[number];

it.each(pendingFields)('$label 입력을 적용하거나 취소하기 전에는 소개를 저장하지 않는다', async field => {
  const { saved, openFields } = await openDescription();
  openFields(field);

  expect(save().disabled).toBe(true);
  fireEvent.submit(save().closest('form')!);
  await act(async () => {});
  expect(saved).toEqual([]);
  expect(screen.getByLabelText(field.label)).toHaveProperty('value', field.value);
  expect(screen.getByText(/적용하거나 취소/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: field.cancel }));
  expect(screen.queryByText(/적용하거나 취소/)).toBeNull();
  expect(save().disabled).toBe(false);
});

it.each(pendingFields)('$label 입력을 적용하면 그 내용까지 소개에 저장한다', async field => {
  const { saved, openFields } = await openDescription();
  openFields(field);
  fireEvent.click(screen.getByRole('button', { name: field.apply }));
  fireEvent.click(save());
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0]).toContain(field.value);
});
