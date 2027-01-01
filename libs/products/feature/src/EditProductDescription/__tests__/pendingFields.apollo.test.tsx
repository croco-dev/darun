import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { waitForEditorTeardown } from '@darun/utils-vitest-config/testing';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { descriptionWithImageAndLink, fillPendingFields, pendingFields } from '../../__tests__/fixtures/pendingFields';
import { EditProductDescription } from '../EditProductDescription';

vi.stubGlobal('crypto', webcrypto);
vi.mock('@darun/utils-image-upload', () => ({ useImageUpload: () => ({ upload: vi.fn() }) }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const clients: ApolloClient[] = [];
afterAll(waitForEditorTeardown);
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

async function openDescription() {
  const saved: string[] = [];
  const product = {
    __typename: 'Product',
    id: 'memo',
    description: descriptionWithImageAndLink,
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
  render(
    <ApolloProvider client={client}>
      <EditProductDescription slug="memo" onCancel={vi.fn()} />
    </ApolloProvider>
  );
  await screen.findByRole('toolbar', { name: '서식 도구 모음' });
  return saved;
}

const save = () => screen.getByRole<HTMLButtonElement>('button', { name: '저장' });

it.each(pendingFields)('$label 입력을 적용하거나 취소하기 전에는 소개를 저장하지 않는다', async field => {
  const saved = await openDescription();
  fillPendingFields(field);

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
  const saved = await openDescription();
  fillPendingFields(field);
  fireEvent.click(screen.getByRole('button', { name: field.apply }));
  fireEvent.click(save());
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0]).toContain(field.value);
});
