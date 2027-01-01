// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useLinkDestination } from './use-link-destination';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

afterEach(() => vi.unstubAllGlobals());

function Destination({ page }: { page: object }) {
  return <output>{useLinkDestination(page)?.pathname ?? '없음'}</output>;
}

it('누른 화면이 열리면 이동이 끝나고, 곧바로 이전 화면으로 돌아와도 다시 이동 중이 되지 않는다', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const show = (page: object) => act(async () => root.render(<Destination page={page} />));
  const link = document.createElement('a');
  link.href = '/new';
  link.addEventListener('click', event => event.preventDefault());
  document.body.append(link);
  const previous = {};

  await show(previous);
  await act(async () => link.click());
  expect(container.textContent).toBe('/new');
  await show({});
  expect(container.textContent).toBe('없음');
  await show(previous);
  expect(container.textContent).toBe('없음');

  await act(async () => root.unmount());
  container.remove();
  link.remove();
});
