import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { waitForEditorTeardown } from '@darun/utils-vitest-config/testing';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { ProductContentDraftEditor } from '../ProductContentDraft';
import { descriptionWithImageAndLink, fillPendingFields, pendingFields } from './fixtures/pendingFields';

vi.mock('@darun/utils-image-upload', () => ({ useImageUpload: () => ({ upload: vi.fn() }) }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

type DraftState = ComponentProps<typeof ProductContentDraftEditor>['state'];

const content = {
  name: '메모 앱',
  summary: '',
  description: descriptionWithImageAndLink,
  usageConditionsHtml: '',
};
const state: DraftState = {
  productId: 'product',
  enabled: true,
  revision: '1',
  current: content,
  draft: {
    ...content,
    draftVersion: '1',
    baseRevision: '1',
    usageConditionsChanged: false,
  },
};

const clients: ApolloClient[] = [];
afterAll(waitForEditorTeardown);
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

async function openDraft() {
  const saved: { description: string }[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          const { name, summary, description } = operation.variables.input;
          saved.push({ description });
          observer.next({
            data: { saveAdminProductContentDraft: { ...state.draft, draftVersion: '2', name, summary, description } },
          });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <ApolloProvider client={client}>
      <ProductContentDraftEditor
        state={state}
        slug="memo"
        onDraft={vi.fn()}
        onReload={vi.fn()}
        onBusy={vi.fn()}
        onPublished={vi.fn()}
      />
    </ApolloProvider>
  );
  await screen.findByRole('toolbar', { name: '서식 도구 모음' });
  return saved;
}

const review = () => screen.getByRole<HTMLButtonElement>('button', { name: '공개할 변경 검토' });
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: '수정본 저장' });

it.each(pendingFields)('$label 입력을 적용하기 전에는 저장하거나 검토하지 않고 입력을 지킨다', async field => {
  const saved = await openDraft();
  fillPendingFields(field);

  expect(review().disabled).toBe(true);
  expect(save().disabled).toBe(true);
  fireEvent.submit(save().closest('form')!);
  expect(saved).toEqual([]);
  expect(screen.getByLabelText(field.label)).toHaveProperty('value', field.value);
  expect(screen.getByText(/적용하거나 취소/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: field.cancel }));
  expect(screen.queryByText(/적용하거나 취소/)).toBeNull();
  fireEvent.click(review());
  expect(screen.getByRole('heading', { name: '공개할 수정본' })).toBeTruthy();
});

it.each(pendingFields)('$label 입력을 적용하면 수정본을 다시 저장한 뒤 검토한다', async field => {
  const saved = await openDraft();
  fillPendingFields(field);
  fireEvent.click(screen.getByRole('button', { name: field.apply }));

  expect(review().disabled).toBe(true);
  fireEvent.click(save());
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0]?.description).toContain(field.value);
  await waitFor(() => expect(review().disabled).toBe(false));
  fireEvent.click(review());
  expect(screen.getByRole('heading', { name: '공개할 수정본' })).toBeTruthy();
});
