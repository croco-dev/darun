import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { NewProductForm } from '../NewProductForm/NewProductForm';

vi.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({}),
  useMutation: () => [vi.fn(), { loading: false }],
}));
vi.mock('@darun/utils-image-upload', () => ({ useImageUpload: () => ({ upload: vi.fn() }) }));
vi.mock('@darun/utils-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../ExistingProductCandidates', () => ({ useExistingProductCandidates: () => ({ status: 'idle' }) }));

afterEach(cleanup);

it('moves to the first field that stops the registration, in the order the form shows them', async () => {
  const { container } = render(
    <NewProductForm>
      {({ form }) => (
        <>
          <input name="name" {...form.getInputProps('name')} />
          <input name="slug" {...form.getInputProps('slug')} />
          <textarea name="summary" {...form.getInputProps('summary')} />
          <button type="submit">추가</button>
        </>
      )}
    </NewProductForm>
  );
  const field = (name: string) => container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  const submit = () => fireEvent.submit(container.querySelector('form')!);

  submit();
  await waitFor(() => expect(document.activeElement).toBe(field('name')));

  fireEvent.change(field('name'), { target: { value: '서비스' } });
  fireEvent.change(field('slug'), { target: { value: 'service' } });
  submit();
  await waitFor(() => expect(document.activeElement).toBe(field('summary')));
});
