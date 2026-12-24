// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { notifications } from '@mantine/notifications';
import { act, cleanup, renderHook } from '@testing-library/react';
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useWriteMagazine } from '../../../libs/magazines/feature/src/WriteMagazine/useWriteMagazine';

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('@darun/utils-router', () => ({ useNavigate: () => navigate }));
vi.mock('@darun/utils-image-upload', () => ({
  useImageUpload: () => ({ upload: vi.fn() }),
}));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each(['returned-draft', 'create', '.', '..'])('opens saved draft %s without claiming publication', async slug => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          observer.next({
            data: {
              createMagazine: {
                magazine: {
                  __typename: 'Magazine',
                  id: 'draft-1',
                  slug,
                },
              },
            },
          });
          observer.complete();
        })
    ),
  });
  const { result } = renderHook(() => useWriteMagazine(), {
    wrapper: ({ children }) => <ApolloProvider client={client}>{children}</ApolloProvider>,
  });
  expect(result.current.isSaved).toBe(false);
  await act(async () => {
    await result.current.handleSubmit({
      title: '새 글',
      slug: '',
      summary: '',
    });
  });
  expect(navigate).toHaveBeenCalledWith(`/magazines/edit?slug=${slug}`);
  // The leave confirmation stays off while the saved draft's page is loading.
  expect(result.current.isSaved).toBe(true);
  expect(notifications.show).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringContaining('초안') })
  );
  client.stop();
});

it('preserves a failed creation for retry and prevents another write after success', async () => {
  let calls = 0;
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      () =>
        new Observable(observer => {
          calls += 1;
          if (calls === 1) observer.error(new Error('synthetic creation failure'));
          else {
            observer.next({
              data: { createMagazine: { magazine: { __typename: 'Magazine', id: 'new-id', slug: 'saved-slug' } } },
            });
            observer.complete();
          }
        })
    ),
  });
  const { result } = renderHook(() => useWriteMagazine(), {
    wrapper: ({ children }) => <ApolloProvider client={client}>{children}</ApolloProvider>,
  });
  await act(async () => {
    result.current.form.setFieldValue('title', '보존할 초안');
  });
  await act(async () => {
    await result.current.handleSubmit(result.current.form.values);
  });
  expect(navigate).not.toHaveBeenCalled();
  expect(result.current.form.values.title).toBe('보존할 초안');
  expect(result.current.submitError).toBe('매거진을 추가하지 못했습니다. 입력을 확인하고 「추가」를 다시 눌러 주세요.');
  await act(async () => {
    await result.current.handleSubmit(result.current.form.values);
  });
  expect(result.current.submitError).toBeNull();
  expect(navigate).toHaveBeenCalledWith('/magazines/edit?slug=saved-slug');
  await act(async () => {
    await result.current.handleSubmit(result.current.form.values);
  });
  expect(calls).toBe(2);
  client.stop();
});

it('같은 주소의 매거진이 있으면 주소 칸에 알린다', async () => {
  const conflict = { message: 'conflict', extensions: { code: 'magazine/slug-already-exists' } };
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(() => new Observable(observer => observer.next({ data: null, errors: [conflict] }))),
  });
  const { result } = renderHook(() => useWriteMagazine(), {
    wrapper: ({ children }) => <ApolloProvider client={client}>{children}</ApolloProvider>,
  });
  await act(async () => result.current.form.setFieldValue('title', '이미 있는 제목'));

  await act(async () => result.current.handleSubmit(result.current.form.values));

  expect(result.current.form.errors.slug).toBe('이미 사용 중인 주소입니다. 다른 주소를 입력해 주세요.');
  expect(result.current.submitError).toBeNull();
  expect(navigate).not.toHaveBeenCalled();
  client.stop();
});

it.each([
  { title: 'İ'.repeat(76), slug: '' },
  { title: '유효한 제목', slug: '🙂'.repeat(151) },
  { title: '유효한 제목', slug: '.' },
  { title: '유효한 제목', slug: ' .. ' },
  { title: '.', slug: '' },
  { title: '..', slug: ' ' },
])('rejects an unreachable final slug before either submission path: %j', async values => {
  const request = vi.fn();
  const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(request) });
  const { result } = renderHook(() => useWriteMagazine(), {
    wrapper: ({ children }) => <ApolloProvider client={client}>{children}</ApolloProvider>,
  });
  await act(async () => {
    result.current.form.setValues({ ...values, summary: '보존할 요약' });
  });
  await act(async () => {
    result.current.form.onSubmit(result.current.handleSubmit)();
  });
  expect(result.current.form.errors.slug).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  await act(async () => {
    await result.current.handleSubmit({ ...values, summary: '보존할 요약' });
  });
  expect(request).not.toHaveBeenCalled();
  expect(result.current.form.values).toMatchObject({ ...values, summary: '보존할 요약' });
  expect(navigate).not.toHaveBeenCalled();
  client.stop();
});

it('정규화한 제목·요약의 한도를 안내하고 짧은 주소로 초안을 저장한다', async () => {
  const request = vi.fn<ApolloLink.RequestHandler>(
    () =>
      new Observable(observer => {
        observer.next({ data: { createMagazine: { magazine: { __typename: 'Magazine', id: 'm', slug: 'short' } } } });
        observer.complete();
      })
  );
  const client = new ApolloClient({ cache: new InMemoryCache(), link: new ApolloLink(request) });
  const { result } = renderHook(() => useWriteMagazine(), {
    wrapper: ({ children }) => <ApolloProvider client={client}>{children}</ApolloProvider>,
  });
  const title = '🙂'.repeat(255);
  const summary = '한'.repeat(255);
  await act(async () => {
    result.current.form.setValues({ title: title + '끝', summary: summary + '끝', slug: '' });
  });
  await act(async () => {
    await result.current.handleSubmit(result.current.form.values);
  });
  expect(result.current.form.errors).toMatchObject({
    title: expect.any(String),
    summary: expect.any(String),
    slug: expect.any(String),
  });
  expect(request).not.toHaveBeenCalled();
  await act(async () => {
    result.current.form.setValues({ title: ' ' + title + ' ', summary: summary + ' ', slug: ' short ' });
  });
  await act(async () => {
    await result.current.handleSubmit(result.current.form.values);
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith('/magazines/edit?slug=short');
  client.stop();
});
